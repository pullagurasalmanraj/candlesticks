# services/indicator_service.py
# ================================================================
#  Centralized, high-performance Technical Indicators engine.
#  Uses 100% C-vectorized NumPy and Pandas computations to guarantee
#  consistent calculations across REST API, WebSockets, and ML models.
# ================================================================
import numpy as np
import pandas as pd
from functools import wraps
from inspect import signature


def _validated(fn):
    """Reject unknown observations; never smooth through missing input silently."""
    sig = signature(fn)
    @wraps(fn)
    def run(*args, **kwargs):
        bound = sig.bind(*args, **kwargs)
        bound.apply_defaults()
        arrays = {}
        for key in ("arr", "h", "l", "c", "v"):
            if key in bound.arguments:
                a = np.asarray(bound.arguments[key], dtype=float)
                if a.ndim != 1 or not np.isfinite(a).all():
                    raise ValueError(f"{key} must be a finite one-dimensional array")
                arrays[key] = a
                bound.arguments[key] = a
        if len({len(a) for a in arrays.values()}) > 1:
            raise ValueError("Indicator arrays must have equal lengths")
        for key in ("period", "fast", "slow", "signal"):
            if key in bound.arguments:
                n = bound.arguments[key]
                if not isinstance(n, (int, np.integer)) or isinstance(n, bool) or n < 1:
                    raise ValueError(f"{key} must be a positive integer")
        for key in ("mult", "num_std"):
            if key in bound.arguments and (not np.isfinite(bound.arguments[key]) or bound.arguments[key] < 0):
                raise ValueError(f"{key} must be finite and nonnegative")
        if "v" in arrays and (arrays["v"] < 0).any():
            raise ValueError("Volume must be nonnegative")
        if "h" in arrays and ((arrays["h"] < arrays["l"]) | (arrays["c"] > arrays["h"]) | (arrays["c"] < arrays["l"])).any():
            raise ValueError("Invalid OHLC envelope")
        try:
            with np.errstate(over="raise", invalid="raise", divide="raise"):
                result = fn(*bound.args, **bound.kwargs)
        except FloatingPointError as exc:
            raise ValueError("Indicator arithmetic overflow or invalid operation") from exc
        outputs = result if isinstance(result, tuple) else (result,)
        if any(np.isinf(a).any() for a in outputs):
            raise ValueError("Indicator arithmetic overflow")
        return result
    return run


def validate_ohlcv(df):
    values = df[["open", "high", "low", "close", "volume"]].to_numpy(dtype=float)
    if not np.isfinite(values).all():
        raise ValueError("OHLCV contains missing or non-finite observations")
    o, h, l, c, v = values.T
    if ((h < l) | (o > h) | (o < l) | (c > h) | (c < l) | (v < 0)).any():
        raise ValueError("OHLCV has an invalid envelope or negative volume")



@_validated
def calculate_ema(arr: np.ndarray | pd.Series, period: int) -> np.ndarray:
    """Calculates Exponential Moving Average."""
    values = np.asarray(arr, dtype=np.float64)
    return pd.Series(values).ewm(span=period, adjust=False).mean().to_numpy()


@_validated
def calculate_sma(arr: np.ndarray | pd.Series, period: int) -> np.ndarray:
    """Calculates Simple Moving Average."""
    values = np.asarray(arr, dtype=np.float64)
    return pd.Series(values).rolling(period).mean().to_numpy()


@_validated
def calculate_rsi(arr: np.ndarray | pd.Series, period: int = 14) -> np.ndarray:
    """
    RSI using Wilder's smoothing (EWM with com=period-1).
    Uses total gain/loss relative smoothing to prevent 0/100 lockup on flat prices.
    """
    values = np.asarray(arr, dtype=np.float64)
    if len(values) == 0:
        return np.array([], dtype=np.float64)
        
    delta = np.diff(values, prepend=values[0])
    gain = np.where(delta > 0, delta, 0.0)
    loss = np.where(delta < 0, -delta, 0.0)
    
    avg_g = pd.Series(gain).ewm(com=period - 1, adjust=False).mean().to_numpy()
    avg_l = pd.Series(loss).ewm(com=period - 1, adjust=False).mean().to_numpy()
    
    total = avg_g + avg_l
    rsi = np.full(len(values), 50.0, dtype=np.float64)
    
    nonzero_mask = total > 1e-12
    rsi[nonzero_mask] = 100.0 * (avg_g[nonzero_mask] / total[nonzero_mask])
    return rsi


@_validated
def calculate_macd(
    arr: np.ndarray | pd.Series,
    fast: int = 12,
    slow: int = 26,
    signal: int = 9
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    MACD (Fast EMA - Slow EMA), Signal (EMA of MACD), Histogram (MACD - Signal).
    """
    values = np.asarray(arr, dtype=np.float64)
    if len(values) == 0:
        empty = np.array([], dtype=np.float64)
        return empty, empty, empty

    fast_ema = calculate_ema(values, fast)
    slow_ema = calculate_ema(values, slow)
    macd_line = fast_ema - slow_ema
    signal_line = calculate_ema(macd_line, signal)
    histogram = macd_line - signal_line
    return macd_line, signal_line, histogram


@_validated
def calculate_true_range(h: np.ndarray, l: np.ndarray, c: np.ndarray) -> np.ndarray:
    n = len(c)
    if n == 0:
        return np.array([], dtype=np.float64)
    prev_c = np.roll(c, 1)
    prev_c[0] = c[0]
    tr1 = h - l
    tr2 = np.abs(h - prev_c)
    tr3 = np.abs(l - prev_c)
    return np.maximum(tr1, np.maximum(tr2, tr3))


@_validated
def calculate_atr(h: np.ndarray, l: np.ndarray, c: np.ndarray, period: int = 14) -> np.ndarray:
    tr = calculate_true_range(h, l, c)
    if len(tr) == 0:
        return np.array([], dtype=np.float64)
    return pd.Series(tr).ewm(com=period - 1, adjust=False).mean().to_numpy()


@_validated
def calculate_bollinger(arr: np.ndarray | pd.Series, period: int = 20, num_std: float = 2.0):
    values = np.asarray(arr, dtype=np.float64)
    if len(values) == 0:
        empty = np.array([], dtype=np.float64)
        return empty, empty, empty

    s = pd.Series(values)
    mid = s.rolling(period).mean()
    std = s.rolling(period).std(ddof=0)
    upper = mid + num_std * std
    lower = mid - num_std * std
    return mid.to_numpy(), upper.to_numpy(), lower.to_numpy()


@_validated
def calculate_obv(c: np.ndarray, v: np.ndarray) -> np.ndarray:
    n = len(c)
    if n == 0:
        return np.array([], dtype=np.float64)
    direction = np.sign(np.diff(c, prepend=c[0]))
    return np.cumsum(direction * v)


@_validated
def calculate_supertrend(
    h: np.ndarray,
    l: np.ndarray,
    c: np.ndarray,
    period: int = 10,
    mult: float = 3.0
) -> tuple[np.ndarray, np.ndarray]:
    """
    Supertrend indicator.
    Returns: (st_values, st_signal) where 1 = bullish, -1 = bearish
    Fixes Bug 3: Pre-seeds initial bars before seed_idx to valid signal 1.
    """
    n = len(c)
    if n == 0:
        return np.array([], dtype=np.float64), np.array([], dtype=np.int8)

    atr = calculate_atr(h, l, c, period)
    hl2 = (h + l) * 0.5
    ub = hl2 + mult * atr
    lb = hl2 - mult * atr

    final_ub = np.empty(n, dtype=np.float64)
    final_lb = np.empty(n, dtype=np.float64)
    final_ub[0] = ub[0]
    final_lb[0] = lb[0]

    for i in range(1, n):
        final_ub[i] = ub[i] if (ub[i] < final_ub[i-1] or c[i-1] > final_ub[i-1]) else final_ub[i-1]
        final_lb[i] = lb[i] if (lb[i] > final_lb[i-1] or c[i-1] < final_lb[i-1]) else final_lb[i-1]

    st_val = np.full(n, np.nan, dtype=np.float64)
    st_sig = np.ones(n, dtype=np.int8)  # Initialize with 1 (Bullish) instead of 0

    seed_idx = min(period - 1, n - 1)
    st_val[0:seed_idx+1] = final_lb[0:seed_idx+1]
    st_sig[0:seed_idx+1] = 1

    for i in range(seed_idx + 1, n):
        if st_sig[i-1] == 1:
            st_sig[i] = -1 if c[i] < final_lb[i] else 1
        else:
            st_sig[i] = 1 if c[i] > final_ub[i] else -1

        st_val[i] = final_lb[i] if st_sig[i] == 1 else final_ub[i]

    return st_val, st_sig


def calculate_signals(
    c: np.ndarray,
    ema9: np.ndarray,
    ema21: np.ndarray,
    rsi: np.ndarray,
    macd_h: np.ndarray,
    st_sig: np.ndarray | list
) -> tuple[list[str], np.ndarray]:
    """
    Computes technical indicator consensus signal ('BUY', 'SELL', 'NEUTRAL')
    and signal_strength float (0.00 to 1.00) using 100% vectorized NumPy operations.
    """
    c_arr = np.asarray(c, dtype=np.float64)
    n = len(c_arr)
    if n == 0:
        return [], np.array([], dtype=np.float64)

    e9_arr = np.where(np.isnan(ema9), c_arr, ema9) if len(ema9) == n else c_arr
    e21_arr = np.where(np.isnan(ema21), c_arr, ema21) if len(ema21) == n else c_arr
    rsi_arr = np.where(np.isnan(rsi), 50.0, rsi) if len(rsi) == n else np.full(n, 50.0)
    mh_arr = np.where(np.isnan(macd_h), 0.0, macd_h) if len(macd_h) == n else np.zeros(n)

    score = np.zeros(n, dtype=np.float64)

    # 1. Supertrend Trend Alignment (+0.35 / -0.35)
    if st_sig is not None:
        st_arr = np.asarray(st_sig)
        if len(st_arr) == n:
            score += np.where((st_arr == 1) | (st_arr == "1") | (st_arr == "UP") | (st_arr == "BUY"), 0.35, 0.0)
            score -= np.where((st_arr == -1) | (st_arr == "-1") | (st_arr == "DOWN") | (st_arr == "SELL"), 0.35, 0.0)

    # 2. Moving Average Alignment (+0.30 / -0.30)
    score += np.where(e9_arr > e21_arr, 0.30, 0.0)
    score -= np.where(e9_arr < e21_arr, 0.30, 0.0)

    # 3. MACD Momentum (+0.20 / -0.20)
    score += np.where(mh_arr > 0, 0.20, 0.0)
    score -= np.where(mh_arr < 0, 0.20, 0.0)

    # 4. RSI Momentum & Overbought/Oversold (+0.15 / -0.15)
    score += np.where((rsi_arr >= 50.0) & (rsi_arr < 70.0), 0.15, 0.0)
    score -= np.where((rsi_arr > 30.0) & (rsi_arr < 50.0), 0.15, 0.0)

    strengths = np.clip(np.round(np.abs(score), 2), 0.0, 1.0)
    signals = np.where(score >= 0.40, "BUY", np.where(score <= -0.40, "SELL", "NEUTRAL")).tolist()
    valid = np.isfinite(c_arr)
    for a in (ema9, ema21, rsi, macd_h):
        valid &= np.isfinite(a) if len(a) == n else False
    valid &= np.isin(st_sig, [1, -1, "1", "-1", "UP", "DOWN", "BUY", "SELL"]) if st_sig is not None and len(st_sig) == n else False
    strengths[~valid] = np.nan
    signals = [value if valid[i] else None for i, value in enumerate(signals)]
    return signals, strengths


def compute_all_indicators(df: pd.DataFrame, force_recompute: bool = False) -> pd.DataFrame:
    """Recompute from validated OHLCV; preserve the legacy force argument.

    Cached columns cannot establish freshness after historical candle corrections.
    EMA20 is retained as a distinct compatibility feature alongside canonical EMA21.
    """
    if df.empty:
        return df
    validate_ohlcv(df)
    c, h, l, v = (df[key].to_numpy(dtype=float) for key in ("close", "high", "low", "volume"))
    for period in (9, 20, 21, 50, 200):
        df[f"ema_{period}"] = calculate_ema(c, period)
    df["rsi_14"] = calculate_rsi(c, 14)
    df["macd"], df["macd_signal"], df["macd_hist"] = calculate_macd(c)
    df["bb_mid"], df["bb_upper"], df["bb_lower"] = calculate_bollinger(c)
    df["atr_14"] = calculate_atr(h, l, c, 14)
    df["obv"] = calculate_obv(c, v)
    df["supertrend"], df["supertrend_signal"] = calculate_supertrend(h, l, c)
    return df
