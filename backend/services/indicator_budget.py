"""Cooperative request budget and bounded, atomic indicator writes."""
import os
import time
from contextlib import contextmanager

from psycopg2.extras import execute_values


class IndicatorTimeout(TimeoutError):
    pass


class IndicatorBudget:
    def __init__(self):
        worker_seconds = int(os.getenv("GUNICORN_TIMEOUT", "120"))
        requested_seconds = int(os.getenv("INDICATOR_REQUEST_TIMEOUT_SECONDS", "110"))
        self.seconds = min(requested_seconds, worker_seconds - 10)
        self.statement_ms = int(os.getenv("INDICATOR_STATEMENT_TIMEOUT_MS", "20000"))
        self.lock_ms = int(os.getenv("INDICATOR_LOCK_TIMEOUT_MS", "5000"))
        if min(self.seconds, self.statement_ms, self.lock_ms) <= 0:
            raise ValueError("Indicator budgets must be positive; GUNICORN_TIMEOUT must exceed 10")
        self.started = time.perf_counter()

    def remaining_ms(self):
        remaining = int((self.seconds - (time.perf_counter() - self.started)) * 1000)
        if remaining <= 0:
            raise IndicatorTimeout("Indicator request budget exceeded")
        return remaining

    def statement_limit_ms(self):
        return min(self.statement_ms, self.remaining_ms())

    @contextmanager
    def connection(self, connect):
        limit = self.statement_limit_ms()
        conn = connect(
            connect_timeout=max(1, min(5, limit // 1000)),
            options=f"-c statement_timeout={limit} -c lock_timeout={min(self.lock_ms, limit)}",
        )
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def configure_statement(self, cursor):
        limit = self.statement_limit_ms()
        cursor.execute(
            "SELECT set_config('statement_timeout', %s, true), "
            "set_config('lock_timeout', %s, true)",
            (str(limit), str(min(self.lock_ms, limit))),
        )

    def write(self, conn, query, rows, symbol, exchange, timeframe, cutoff_ts):
        """All batches and stale-row cleanup commit together or roll back together."""
        with conn.cursor() as cur:
            self.configure_statement(cur)
            cur.execute(
                "DELETE FROM indicators WHERE symbol=%s AND exchange=%s "
                "AND timeframe=%s AND ts < %s",
                (symbol, exchange, timeframe, cutoff_ts),
            )
            for offset in range(0, len(rows), 500):
                self.configure_statement(cur)
                batch = rows[offset:offset + 500]
                execute_values(cur, query, batch, page_size=len(batch))
            self.configure_statement(cur)
            conn.commit()
