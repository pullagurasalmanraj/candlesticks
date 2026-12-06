// src/pages/Dashboard.jsx
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import DashboardWorkspace from "../components/DashboardWorkspace";
import { usePublishSidebarWorkspace } from "../context/SidebarWorkspaceContext";
import "react-datepicker/dist/react-datepicker.css";

import { INDEX_DEFAULTS, INDEX_NAME_TO_SYMBOL } from "../context/indexes";
import { normalizeKey } from "../utils/instrumentUtils";
import { getLtpForInstrument } from "../utils/priceUtils";
import { formatYMD } from "../utils/dateUtils";
import {
    WATCHLIST_CAP_KEYS,
    WATCHLIST_LEGACY_KEY,
    WATCHLIST_STORAGE_KEY,
    ensureWatchlistsShape,
    findWatchlistCapBySymbol,
    flattenWatchlistsByCap,
    getWatchlistCapLabel,
    normalizeSymbol,
    readPreferredWatchlistCap,
    readStoredWatchlistsByCap,
    savePreferredWatchlistCap,
} from "../utils/watchlistUtils";

import SearchBar from "../components/SearchBar";
import DataToolsDrawer from "../components/DataToolsDrawer";
import ProfileDrawer from "../components/ProfileDrawer";

import useInstrumentSearch from "../hooks/useInstrumentSearch";
import useWebSocketPrices from "../hooks/useWebSocketPrices.js";
import { fetchTimeframes } from "../services/timeframeService";
import { fetchHistoricalCandlesAPI } from "../services/candleService";
import {
    subscribeSymbol,
    subscribeInstruments,
    unsubscribeAllInstruments,
    unsubscribeInstrument
} from "../services/subscriptionService";
import { generateIndicators } from "../services/indicatorService";
import { downloadExcelAPI } from "../services/exportService";

function normalizeIndexSnapshot(row) {
    const ltp = Number(row?.ltp);
    const change = Number(row?.change);
    const percent = Number(row?.percent);

    return {
        ltp: Number.isFinite(ltp) ? ltp : "--",
        change: Number.isFinite(change) ? change : 0,
        percent: Number.isFinite(percent) ? percent : 0,
    };
}

function readStoredArray(key) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function readStoredObject(key) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

export default function Dashboard() {

    // ── Primary State ────────────────────────────────────────────
    const [selectedInstruments, setSelectedInstruments] = useState(() => readStoredArray("selectedInstruments"));
    const [isApplyingIndicators, setIsApplyingIndicators] = useState(false);
    const [watchlistsByCap, setWatchlistsByCap] = useState(() => readStoredWatchlistsByCap());
    const [activeWatchlistCap, setActiveWatchlistCap] = useState(() => readPreferredWatchlistCap());
    const [selectedSymbol, setSelectedSymbol] = useState(() => readStoredObject("dashboardSelectedInstrument").symbol || "");
    const [selectedInstrument, setSelectedInstrument] = useState(() => {
        const saved = readStoredObject("dashboardSelectedInstrument");
        return saved.instrument_key && saved.symbol ? saved : null;
    });
    const [pendingSubscription, setPendingSubscription] = useState("");
    const subscriptionLock = useRef(false);
    const [activeSubscriptions, setActiveSubscriptions] = useState(() => Object.fromEntries(
        Object.entries(readStoredObject("activeSubscriptions")).filter(([, active]) => active).map(([key]) => [normalizeKey(key), true])
    ));

    // ── View & Layout State ──────────────────────────────────────
    const [isToolsOpen, setIsToolsOpen] = useState(false);
    const [fetchedLtpMap, setFetchedLtpMap] = useState({});

    const handleFundamentalsLoaded = useCallback((data) => {
        if (data && typeof data.currentPrice === "number" && selectedSymbol) {
            setFetchedLtpMap(prev => ({ ...prev, [selectedSymbol]: data.currentPrice }));
        }
    }, [selectedSymbol]);

    // ── Data Tools State ─────────────────────────────────────────
    const [startDate, setStartDate] = useState(null);
    const [endDate, setEndDate] = useState(null);
    const [timeframes, setTimeframes] = useState([]);
    const [timeframe, setTimeframe] = useState("");
    const [histStart, setHistStart] = useState(null);
    const [histEnd, setHistEnd] = useState(null);
    const [isFetchingHistory, setIsFetchingHistory] = useState(false);
    const [isDownloadingExcel, setIsDownloadingExcel] = useState(false);
    const [years, setYears] = useState("");
    const [force, setForce] = useState(false);

    // ── Summary & Modal State ────────────────────────────────────
    const [indexData, setIndexData] = useState({});
    const [marketSummary, setMarketSummary] = useState(null);
    const [toast, setToastState] = useState(null);
    const [profileOpen, setProfileOpen] = useState(false);
    const [operationResult, setOperationResult] = useState(null);

    const setToast = useCallback((val) => {
        if (!val) {
            setToastState(null);
            return;
        }
        let message = "";
        let type = "info";
        if (typeof val === "object") {
            message = val.message || "";
            type = val.type || "info";
        } else {
            message = String(val);
            const lower = message.toLowerCase();
            if (lower.includes("success") || lower.includes("done") || lower.includes("saved") || lower.includes("stored") || lower.includes("subscribed") || lower.includes("downloaded") || lower.includes("complete")) {
                type = "success";
            } else if (lower.includes("error") || lower.includes("failed") || lower.includes("missing") || lower.includes("select a") || lower.includes("invalid") || lower.includes("require")) {
                type = "error";
            } else if (lower.includes("generating") || lower.includes("fetching") || lower.includes("loading") || lower.includes("applying")) {
                type = "loading";
            }
        }
        setToastState({ message, type, id: Date.now() });
    }, []);

    const {
        search, setSearch, debouncedSearch,
        instruments, showResults, setShowResults
    } = useInstrumentSearch();
    const watchlist = useMemo(() => flattenWatchlistsByCap(watchlistsByCap), [watchlistsByCap]);
    const activeWatchlistLabel = useMemo(
        () => getWatchlistCapLabel(activeWatchlistCap),
        [activeWatchlistCap]
    );
    // ── Init ─────────────────────────────────────────────────────
    useEffect(() => { setIndexData(INDEX_DEFAULTS); }, []);
    useEffect(() => {
        if (!toast) return;
        if (toast.type === "loading") return;
        const t = setTimeout(() => setToastState(null), 3000);
        return () => clearTimeout(t);
    }, [toast]);
    useEffect(() => {
        const keys = Object.keys(activeSubscriptions);
        if (keys.length > 0) {
            (async () => {
                try {
                    await subscribeInstruments(keys);
                } catch {
                    // keep UI usable even if subscription endpoint is temporarily unavailable
                }
            })();
        }
    }, []);
    useEffect(() => {
        let cancelled = false;

        const loadIndexSummary = async () => {
            try {
                const res = await fetch("/api/index-summary");
                if (!res.ok) return;

                const payload = await res.json();
                if (cancelled) return;

                const nextIndexData = { ...INDEX_DEFAULTS };
                const payloadIndices = payload?.indices || {};

                Object.entries(payloadIndices).forEach(([name, row]) => {
                    const symbol = INDEX_NAME_TO_SYMBOL[name];
                    if (!symbol) return;
                    nextIndexData[symbol] = normalizeIndexSnapshot(row);
                });

                setIndexData((prev) => ({ ...prev, ...nextIndexData }));
                setMarketSummary(payload?.marketSummary || null);
            } catch {
                // websocket live ticks still drive the strip
            }
        };

        loadIndexSummary();
        const pollId = setInterval(loadIndexSummary, 30000);

        return () => {
            cancelled = true;
            clearInterval(pollId);
        };
    }, []);

    // ── Instrument maps ──────────────────────────────────────────
    const instrumentByKey = useMemo(() => {
        const map = {};
        instruments.forEach((inst) => {
            const key = inst.instrument_key?.trim().toUpperCase();
            if (key) map[key] = inst;
        });
        return map;
    }, [instruments]);

    const { prices, isConnected, connectWebSocket } = useWebSocketPrices(instrumentByKey);


    // ── Persist ──────────────────────────────────────────────────
    useEffect(() => {
        try { localStorage.setItem("selectedInstruments", JSON.stringify(selectedInstruments)); }
        catch { }
    }, [selectedInstruments]);
    useEffect(() => {
        try { localStorage.setItem("activeSubscriptions", JSON.stringify(activeSubscriptions)); }
        catch { }
    }, [activeSubscriptions]);
    useEffect(() => {
        savePreferredWatchlistCap(activeWatchlistCap);
    }, [activeWatchlistCap]);
    useEffect(() => {
        try {
            localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlistsByCap));
            localStorage.setItem(WATCHLIST_LEGACY_KEY, JSON.stringify(watchlist));
        }
        catch { }
    }, [watchlistsByCap, watchlist]);

    // ── Load timeframes ──────────────────────────────────────────
    useEffect(() => {
        let mounted = true;
        async function load() {
            try {
                const data = await fetchTimeframes();
                if (mounted) setTimeframes(data);
            } catch { if (mounted) setTimeframes([]); }
        }
        load();
        return () => { mounted = false; };
    }, []);

    // ── Handlers ────────────────────────────────────────────────
    const selectStock = useCallback((inst) => {
        setSelectedInstrument(inst);
        setSelectedSymbol(inst?.symbol || "");
    }, []);

    const sidebarWorkspace = useMemo(() => ({
        watchlist, selectedInstruments, activeSubscriptions, prices, isConnected,
        selectedKey: normalizeKey(selectedInstrument), onSelect: selectStock,
    }), [watchlist, selectedInstruments, activeSubscriptions, prices, isConnected, selectedInstrument, selectStock]);
    usePublishSidebarWorkspace(sidebarWorkspace);

    useEffect(() => {
        if (selectedInstrument) return;
        const candidates = [...selectedInstruments, ...watchlist];
        const first = candidates.find(inst => activeSubscriptions[normalizeKey(inst)]) || candidates[0];
        if (first) selectStock(first);
    }, [selectedInstrument, selectedInstruments, watchlist, activeSubscriptions, selectStock]);
    useEffect(() => {
        try { localStorage.setItem("dashboardSelectedInstrument", JSON.stringify(selectedInstrument || {})); } catch {}
    }, [selectedInstrument]);

    const saveSubscribedStocks = useCallback((items) => {
        setSelectedInstruments(prev => {
            const map = new Map(prev.map(item => [normalizeKey(item), item]));
            items.forEach(item => map.set(normalizeKey(item), item));
            return [...map.values()];
        });
        setWatchlistsByCap(prevRaw => {
            const next = ensureWatchlistsShape(prevRaw);
            items.forEach(item => {
                if (!findWatchlistCapBySymbol(next, item.symbol)) {
                    next[activeWatchlistCap].push({ ...item, symbol: normalizeSymbol(item.symbol), cap: activeWatchlistCap });
                }
            });
            return next;
        });
    }, [activeWatchlistCap]);

    const subscribeToStock = useCallback(async (inst) => {
        const key = normalizeKey(inst);
        if (!inst?.instrument_key || !key) return setToast({ type: "error", message: "Missing instrument key." });
        if (subscriptionLock.current) return;
        subscriptionLock.current = true;
        setPendingSubscription(key);
        try {
            if (!activeSubscriptions[key]) {
                await subscribeSymbol(key);
                setActiveSubscriptions((prev) => ({ ...prev, [key]: true }));
                saveSubscribedStocks([inst]);
                selectStock(inst);
                setToast({ type: "success", message: `Subscribed to ${inst.symbol} and saved to your watchlist.` });
            } else {
                await unsubscribeInstrument(key);
                setActiveSubscriptions((prev) => { const u = { ...prev }; delete u[key]; return u; });
                setToast({ type: "success", message: `Paused ${inst.symbol}.` });
            }
        } catch { setToast({ type: "error", message: "Could not update subscription. Please try again." }); }
        finally { subscriptionLock.current = false; setPendingSubscription(""); }
    }, [activeSubscriptions, saveSubscribedStocks, selectStock, setToast]);

    const subscribeList = useCallback(async (items) => {
        const valid = items.filter(item => item.instrument_key && !activeSubscriptions[normalizeKey(item)]);
        if (!valid.length || subscriptionLock.current) return;
        subscriptionLock.current = true;
        setPendingSubscription("batch");
        try {
            const keys = [...new Set(valid.map(normalizeKey))];
            await subscribeInstruments(keys);
            setActiveSubscriptions(prev => ({ ...prev, ...Object.fromEntries(keys.map(key => [key, true])) }));
            saveSubscribedStocks(valid);
            setToast({ type: "success", message: `Subscribed to ${keys.length} stocks and saved them to your watchlists.` });
        } catch { setToast({ type: "error", message: "Could not subscribe to this list. Please try again." }); }
        finally { subscriptionLock.current = false; setPendingSubscription(""); }
    }, [activeSubscriptions, saveSubscribedStocks, setToast]);

    const removeStock = useCallback(async (inst) => {
        const key = normalizeKey(inst);
        if (subscriptionLock.current) return;
        subscriptionLock.current = true;
        setPendingSubscription(key);
        try {
            if (activeSubscriptions[key]) await unsubscribeInstrument(key);
            setActiveSubscriptions(prev => { const next = { ...prev }; delete next[key]; return next; });
            setSelectedInstruments(prev => prev.filter(item => normalizeKey(item) !== key));
            setWatchlistsByCap(prevRaw => {
                const next = ensureWatchlistsShape(prevRaw);
                WATCHLIST_CAP_KEYS.forEach(cap => { next[cap] = next[cap].filter(item => normalizeKey(item) !== key); });
                return next;
            });
            if (normalizeKey(selectedInstrument) === key) selectStock(null);
            setToast({ type: "success", message: `Removed ${inst.symbol} from your workspace.` });
        } catch { setToast({ type: "error", message: "Could not remove stock. Please try again." }); }
        finally { subscriptionLock.current = false; setPendingSubscription(""); }
    }, [activeSubscriptions, selectedInstrument, selectStock, setToast]);

    const toggleWatchlist = useCallback((inst) => {
        const sym = normalizeSymbol(inst?.symbol);
        if (!sym) return;

        setWatchlistsByCap((prevRaw) => {
            const prev = ensureWatchlistsShape(prevRaw);
            const next = {};
            WATCHLIST_CAP_KEYS.forEach((cap) => {
                next[cap] = [...prev[cap]];
            });

            const existingCap = findWatchlistCapBySymbol(prev, sym);
            if (existingCap === activeWatchlistCap) {
                next[existingCap] = next[existingCap].filter((item) => item.symbol !== sym);
                return next;
            }

            if (existingCap) {
                next[existingCap] = next[existingCap].filter((item) => item.symbol !== sym);
            }

            next[activeWatchlistCap].push({
                ...inst,
                symbol: sym,
                cap: activeWatchlistCap,
            });
            return next;
        });
    }, [activeWatchlistCap]);

    const pauseAllStreams = useCallback(async () => {
        if (subscriptionLock.current) return;
        subscriptionLock.current = true;
        setPendingSubscription("batch");
        try {
            await unsubscribeAllInstruments();
            setActiveSubscriptions({});
            setToast({ type: "success", message: "All subscriptions paused." });
        } catch {
            setToast({ type: "error", message: "Could not pause subscriptions. Please try again." });
        }
        finally { subscriptionLock.current = false; setPendingSubscription(""); }
    }, [setToast]);

    const handleOpenToolsForSymbol = useCallback((sym) => {
        if (sym) {
            setSelectedSymbol(sym);
            const found = selectedInstruments.find(i => (i.symbol || "").toUpperCase() === sym) || watchlist.find(i => (i.symbol || "").toUpperCase() === sym);
            if (found) setSelectedInstrument(found);
        }
        setIsToolsOpen(true);
    }, [selectedInstruments, watchlist]);

    // ── Data Tools API Calls ─────────────────────────────────────
    const applyIndicators = async () => {
        if (!selectedSymbol || !timeframe) return setToast("Select a symbol and timeframe first.");
        setIsApplyingIndicators(true);
        try {
            setToast(force ? "Force recalculating indicators & signals..." : "Generating indicators...");
            const t0 = performance.now();
            const data = await generateIndicators(selectedSymbol, timeframe, force);
            const elapsedMs = data.execution_time_ms ? data.execution_time_ms : (performance.now() - t0).toFixed(1);
            const timeStr = elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(2)}s` : `${elapsedMs}ms`;
            const isCached = Boolean(data.db_validated);

            setToast(isCached ? `⚡ DB Cache (${timeStr}): Loaded ${data.rows || 0} rows` : `Saved ${data.count || data.rows || 0} rows for ${selectedSymbol} in ${timeStr}`);
            setOperationResult({
                title: isCached ? `Indicators Loaded from DB Cache (${timeStr})` : `Indicators Generated & Saved (${timeStr})`,
                type: "indicators",
                symbol: selectedSymbol,
                timeframe: timeframe === "1440" ? "1D" : timeframe,
                rows: data.count || data.rows || 0,
                fromDate: data.from_date || "N/A",
                toDate: data.to_date || "N/A",
                dbValidated: isCached,
                duration: timeStr,
                message: data.message
            });
        } catch (err) { setToast(err.message || "Error"); }
        finally { setIsApplyingIndicators(false); }
    };

    const fetchHistoricalCandles = async () => {
        if (!selectedSymbol || !timeframe || !histStart || !histEnd)
            return setToast("Select symbol, timeframe and date range.");
        if (!selectedInstrument) return setToast("Select from search list first.");

        setIsFetchingHistory(true);
        setOperationResult(null);
        setToast({
            type: "loading",
            message: `Checking and downloading ${selectedSymbol} candles (${formatYMD(histStart)} to ${formatYMD(histEnd)})...`,
        });
        const t0 = performance.now();
        try {
            if (!force) {
                const checkRes = await fetch("/api/candles/check", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        symbol: selectedSymbol,
                        instrument_key: selectedInstrument.instrument_key,
                        timeframe,
                        start_date: formatYMD(histStart),
                        end_date: formatYMD(histEnd),
                    })
                });
                const check = await checkRes.json().catch(() => ({}));
                if (!checkRes.ok) {
                    throw new Error(check.error || "Unable to check existing candle data");
                }
                if (check.exists) {
                    const elapsedMs = (performance.now() - t0).toFixed(1);
                    const timeStr = elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(2)}s` : `${elapsedMs}ms`;
                    setToast({ type: "success", message: `DB cache (${timeStr}): Candles already present` });
                    setOperationResult({
                        title: `Candles Already Present (${timeStr})`,
                        type: "candles",
                        symbol: selectedSymbol,
                        timeframe: timeframe === "1440" ? "1D" : timeframe,
                        rows: check.count,
                        fromDate: formatYMD(histStart),
                        toDate: formatYMD(histEnd),
                        already_exists: true,
                        duration: timeStr
                    });
                    return;
                }
            }

            setToast({
                type: "loading",
                message: `Downloading ${selectedSymbol} candles from the market data provider...`,
            });
            const r = await fetchHistoricalCandlesAPI({
                symbol: selectedSymbol, instrument_key: selectedInstrument.instrument_key,
                timeframe, histStart, histEnd, force
            });
            const elapsedMs = (performance.now() - t0).toFixed(1);
            const timeStr = elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(2)}s` : `${elapsedMs}ms`;
            if (r.already_exists) {
                setToast({ type: "success", message: `DB cache (${timeStr}): Candles already present` });
            } else {
                setToast({ type: "success", message: `Stored ${r.inserted || 0} candles in ${timeStr}` });
            }
            setOperationResult({
                title: r.already_exists ? `Candles Already Present (${timeStr})` : `Candles Fetched & Stored (${timeStr})`,
                type: "candles",
                symbol: selectedSymbol,
                timeframe: timeframe === "1440" ? "1D" : timeframe,
                rows: r.already_exists ? r.total : r.inserted,
                fromDate: r.from_date || formatYMD(histStart),
                toDate: r.to_date || formatYMD(histEnd),
                already_exists: !!r.already_exists,
                duration: timeStr
            });
        } catch (err) {
            setToast({ type: "error", message: err.message || "Candle download failed" });
        }
        finally { setIsFetchingHistory(false); }
    };

    const runBulkFetch = async () => {
        if (!selectedInstrument) return setToast("Select stock first.");
        if (!years) return setToast("Select a year range.");
        const sym = selectedSymbol.toUpperCase();
        const key = selectedInstrument.instrument_key;
        const months = years * 12;
        const bulkToday = new Date();
        const bulkEndDate = formatYMD(bulkToday);
        const bulkStartDate = formatYMD(new Date(bulkToday.getFullYear(), bulkToday.getMonth() - (months - 1), 1));

        setIsFetchingHistory(true);
        setOperationResult(null);
        setToast({
            type: "loading",
            message: `Preparing ${years} year(s) of ${sym} candle history...`,
        });
        const t0 = performance.now();
        try {
            if (!force) {
                const checkRes = await fetch("/api/candles/check", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        symbol: sym,
                        instrument_key: key,
                        timeframe,
                        start_date: bulkStartDate,
                        end_date: bulkEndDate,
                    })
                });
                const check = await checkRes.json().catch(() => ({}));
                if (!checkRes.ok) {
                    throw new Error(check.error || "Unable to check existing candle data");
                }
                if (check.exists) {
                    const elapsedMs = (performance.now() - t0).toFixed(1);
                    const timeStr = elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(2)}s` : `${elapsedMs}ms`;
                    setToast({ type: "success", message: `DB cache (${timeStr}): All data already present.` });
                    setOperationResult({
                        title: `Bulk Fetch Bypassed (${timeStr})`,
                        type: "candles",
                        symbol: sym,
                        timeframe: timeframe === "1440" ? "1D" : timeframe,
                        rows: check.count,
                        fromDate: bulkStartDate,
                        toDate: bulkEndDate,
                        duration: `${years} Year(s) (${timeStr})`,
                        already_exists: true,
                        skippedChunks: months,
                        totalChunks: months
                    });
                    return;
                }
            }

            let today = new Date(), year = today.getFullYear(), month = today.getMonth();
            setToast({ type: "loading", message: `Downloading ${years} year(s) of candles...` });
            let totalInserted = 0;
            let totalSkippedMonths = 0;
            let totalExisting = 0;
            let finalEndDate = bulkEndDate;
            let finalStartDate = "";
            for (let i = 0; i < months; i++) {
                const start = new Date(year, month, 1);
                const end = i === 0 ? bulkToday : new Date(year, month + 1, 0);
                if (i === months - 1) {
                    finalStartDate = formatYMD(start);
                }
                const r = await fetchHistoricalCandlesAPI({ symbol: sym, instrument_key: key, timeframe, histStart: start, histEnd: end, force });
                if (r.already_exists) {
                    totalSkippedMonths++;
                    totalExisting += (r.total || 0);
                    setToast({
                        type: "loading",
                        message: `Candle download ${i + 1}/${months}: ${formatYMD(start)} to ${formatYMD(end)} already cached`,
                    });
                } else {
                    totalInserted += (r.inserted || 0);
                    setToast({
                        type: "loading",
                        message: `Candle download ${i + 1}/${months}: stored ${r.inserted || 0} rows for ${formatYMD(start)} to ${formatYMD(end)}`,
                    });
                }
                month--;
                if (month < 0) { month = 11; year--; }
                await new Promise(r => setTimeout(r, 300));
            }
            const elapsedMs = (performance.now() - t0).toFixed(1);
            const timeStr = elapsedMs >= 1000 ? `${(elapsedMs / 1000).toFixed(2)}s` : `${elapsedMs}ms`;
            const allSkipped = totalSkippedMonths === months;
            if (allSkipped) {
                setToast({ type: "success", message: `DB cache (${timeStr}): All data already present.` });
            } else {
                setToast({ type: "success", message: `Downloaded ${years} year(s) of candles in ${timeStr}.` });
            }
            setOperationResult({
                title: allSkipped ? `Bulk Fetch Bypassed (${timeStr})` : `Bulk Candle Fetch Completed (${timeStr})`,
                type: "candles",
                symbol: sym,
                timeframe: timeframe === "1440" ? "1D" : timeframe,
                rows: allSkipped ? totalExisting : totalInserted,
                fromDate: finalStartDate,
                toDate: finalEndDate,
                duration: `${years} Year(s) (${timeStr})`,
                already_exists: allSkipped,
                skippedChunks: totalSkippedMonths,
                totalChunks: months
            });
        } catch (err) {
            setToast({ type: "error", message: err.message || "Bulk candle download failed" });
        }
        finally { setIsFetchingHistory(false); }
    };

    const downloadExcel = async () => {
        if (!selectedSymbol || !startDate || !endDate) return setToast("Select symbol, start and end date.");
        if (!selectedInstrument) return setToast("Select stock from search list first.");
        const key = selectedInstrument.instrument_key;
        if (!key) return setToast("No instrument_key found.");
        setIsDownloadingExcel(true);
        setToast({ type: "loading", message: `Preparing ${selectedSymbol} candle Excel file...` });
        try {
            const blob = await downloadExcelAPI({ instrument_key: key, symbol: selectedSymbol.trim().toUpperCase(), startDate, endDate });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url; a.download = `${selectedSymbol}_data.xlsx`;
            document.body.appendChild(a); a.click(); a.remove();
            window.URL.revokeObjectURL(url);
            setToast({ type: "success", message: "Candle Excel file downloaded." });
        } catch (err) {
            setToast({ type: "error", message: err.message || "Failed to download candle Excel file." });
        } finally {
            setIsDownloadingExcel(false);
        }
    };

    const user = localStorage.getItem("user") || "Trader";
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

    return (
        <div style={{
            minHeight: "calc(100vh - var(--navbar-height))",
            background: "transparent",
            color: "var(--text-primary)",
        }}>
            {/* ── Success Popup Modal ────────────────────────────────────────── */}
            {operationResult && (
                <div style={{
                    position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
                    backgroundColor: "rgba(0, 0, 0, 0.65)",
                    backdropFilter: "blur(6px)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    zIndex: 11000,
                    animation: "fadeIn 0.2s ease"
                }}>
                    <div style={{
                        background: "var(--surface-glass-strong)",
                        backdropFilter: "blur(22px) saturate(140%)",
                        border: "1px solid var(--border-color)",
                        borderRadius: "var(--card-radius)",
                        padding: "24px",
                        width: "90%",
                        maxWidth: "420px",
                        boxShadow: "0 20px 25px -5px rgba(0,0,0,0.4), 0 10px 10px -5px rgba(0,0,0,0.4)",
                        color: "var(--text-primary)",
                        fontFamily: "var(--font-body)",
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "18px" }}>
                            <div style={{
                                width: "32px", height: "32px", borderRadius: "50%",
                                background: operationResult.already_exists
                                    ? "var(--accent-gradient)"
                                    : "var(--accent-up)",
                                display: "flex", alignItems: "center", justifyContent: "center",
                                color: operationResult.already_exists ? "var(--accent-contrast)" : "#fff", fontSize: "1rem", fontWeight: "bold"
                            }}>
                                {operationResult.already_exists ? "i" : "✓"}
                            </div>
                            <h3 style={{
                                margin: 0, fontSize: "1.15rem", fontWeight: "700",
                                fontFamily: "var(--font-display)", color: "var(--text-primary)"
                            }}>
                                {operationResult.title}
                            </h3>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed var(--border-color)", paddingBottom: "6px" }}>
                                <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>Symbol</span>
                                <span style={{ fontWeight: "600", fontSize: "0.8rem", color: "var(--accent-blue)" }}>{operationResult.symbol}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed var(--border-color)", paddingBottom: "6px" }}>
                                <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>Timeframe</span>
                                <span style={{ fontWeight: "600", fontSize: "0.8rem" }}>{operationResult.timeframe}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed var(--border-color)", paddingBottom: "6px" }}>
                                <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>Rows Processed</span>
                                <span style={{ fontWeight: "700", fontSize: "0.8rem", color: "var(--accent-up)" }}>{Number(operationResult.rows).toLocaleString()}</span>
                            </div>
                        </div>

                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                            <button
                                onClick={() => setOperationResult(null)}
                                style={{
                                    background: "var(--accent-gradient)",
                                    color: "var(--accent-contrast)", border: "none", borderRadius: "8px",
                                    padding: "8px 18px", fontSize: "0.8rem", fontWeight: "600",
                                    cursor: "pointer", boxShadow: "var(--shadow-glow-blue)"
                                }}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Toast Notification ─────────────────────────────────── */}
            {toast && (
                <div style={{
                    position: "fixed", bottom: 24, right: 24, zIndex: 12000,
                    background: "var(--surface-glass-strong)", backdropFilter: "blur(18px) saturate(140%)",
                    border: `1px solid ${toast.type === "error" ? "var(--accent-down)" : toast.type === "success" ? "var(--accent-up)" : "var(--accent-blue)"}`,
                    borderRadius: "10px",
                    padding: "12px 18px", color: "var(--text-primary)",
                    boxShadow: "0 10px 25px -5px rgba(0,0,0,0.5)",
                    display: "flex", alignItems: "center", gap: "12px",
                    minWidth: "280px", maxWidth: "360px"
                }} role="status" aria-live="polite" aria-busy={toast.type === "loading"}>
                    <div aria-hidden="true" style={{ fontSize: "1rem" }}>
                        {toast.type === "loading" ? "⏳" : toast.type === "success" ? "✓" : toast.type === "error" ? "!" : "i"}
                    </div>
                    <div style={{ flex: 1, fontSize: "0.8rem", fontWeight: "500" }}>{toast.message}</div>
                    <button onClick={() => setToastState(null)} style={{ background: "transparent", border: "none", color: "#888", cursor: "pointer" }}>✕</button>
                </div>
            )}

            {/* ── Floating Data Tools Drawer ───────────────────────────── */}
            <DataToolsDrawer
                isOpen={isToolsOpen}
                onClose={() => setIsToolsOpen(false)}
                selectedSymbol={selectedSymbol}
                setSelectedSymbol={setSelectedSymbol}
                selectedInstrument={selectedInstrument}
                startDate={startDate}
                endDate={endDate}
                setStartDate={setStartDate}
                setEndDate={setEndDate}
                histStart={histStart}
                histEnd={histEnd}
                setHistStart={setHistStart}
                setHistEnd={setHistEnd}
                timeframe={timeframe}
                setTimeframe={setTimeframe}
                timeframes={timeframes}
                years={years}
                setYears={setYears}
                isApplyingIndicators={isApplyingIndicators}
                isFetchingHistory={isFetchingHistory}
                isDownloadingExcel={isDownloadingExcel}
                runBulkFetch={runBulkFetch}
                applyIndicators={applyIndicators}
                fetchHistoricalCandles={fetchHistoricalCandles}
                downloadExcel={downloadExcel}
                force={force}
                setForce={setForce}
            />

            <DashboardWorkspace
                user={user} greeting={greeting} prices={prices} indexData={indexData}
                isConnected={isConnected} connectWebSocket={connectWebSocket}
                selectedInstruments={selectedInstruments} watchlistsByCap={watchlistsByCap}
                watchlist={watchlist} activeWatchlistCap={activeWatchlistCap}
                setActiveWatchlistCap={setActiveWatchlistCap} activeSubscriptions={activeSubscriptions}
                selectedInstrument={selectedInstrument} onSelect={selectStock}
                toggleWatchlist={toggleWatchlist} subscribeToStock={subscribeToStock}
                subscribeList={subscribeList} pauseAllStreams={pauseAllStreams}
                pendingSubscription={pendingSubscription} onRemove={removeStock}
                onOpenTools={handleOpenToolsForSymbol} onProfile={() => setProfileOpen(true)}
                onFundamentalsLoaded={handleFundamentalsLoaded} fetchedLtpMap={fetchedLtpMap}
                marketSummary={marketSummary}
                searchSlot={<SearchBar search={search} setSearch={setSearch} showResults={showResults}
                    setShowResults={setShowResults} debouncedSearch={debouncedSearch}
                    instruments={instruments} watchlist={watchlist}
                    activeWatchlistCapLabel={activeWatchlistLabel} toggleWatchlist={toggleWatchlist}
                    setSelectedSymbol={setSelectedSymbol} setSelectedInstrument={setSelectedInstrument}
                    setSelectedInstruments={setSelectedInstruments}
                    getLtpForInstrument={getLtpForInstrument} prices={prices} />}
            />

            {/* Profile Drawer */}
            <ProfileDrawer
                open={profileOpen}
                onClose={() => setProfileOpen(false)}
            />
        </div>
    );
}
