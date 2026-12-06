import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Dashboard from "../src/pages/Dashboard";
import { SidebarWorkspaceProvider } from "../src/context/SidebarWorkspaceContext";
import { subscribeInstruments, subscribeSymbol, unsubscribeAllInstruments, unsubscribeInstrument } from "../src/services/subscriptionService";
import { generateIndicators } from "../src/services/indicatorService";
import { fetchHistoricalCandlesAPI } from "../src/services/candleService";
import { stocks, watchlists } from "./fixtures";

vi.mock("../src/hooks/useWebSocketPrices.js", () => ({ default: () => ({ prices: {}, isConnected: false, connectWebSocket: vi.fn() }) }));
vi.mock("../src/services/subscriptionService", () => ({ subscribeInstruments: vi.fn(), subscribeSymbol: vi.fn(), unsubscribeAllInstruments: vi.fn(), unsubscribeInstrument: vi.fn() }));
vi.mock("../src/services/timeframeService", () => ({ fetchTimeframes: () => Promise.resolve(["1", "1440"]) }));
vi.mock("../src/services/indicatorService", () => ({ generateIndicators: vi.fn() }));
vi.mock("../src/services/candleService", () => ({ fetchHistoricalCandlesAPI: vi.fn() }));
vi.mock("../src/services/exportService", () => ({ downloadExcelAPI: vi.fn() }));
vi.mock("../src/components/StockLogo", () => ({ default: () => null }));
vi.mock("../src/components/IndexStrip", () => ({ default: () => null }));
vi.mock("../src/components/ScreenerMetricsCard", () => ({ default: ({ onDataLoaded }) => <button onClick={() => onDataLoaded({ currentPrice: 3500 })}>Load fundamentals</button> }));
vi.mock("../src/components/IntradayMarginCalculator", () => ({ default: () => null }));
vi.mock("../src/components/ProfileDrawer", () => ({ default: ({ open, onClose }) => open ? <button onClick={onClose}>Close profile</button> : null }));
vi.mock("../src/components/DataToolsDrawer", () => ({ default: p => p.isOpen ? <div aria-label="Data workbench">
    <button onClick={() => { p.setTimeframe("1440"); p.setHistStart(new Date(2026, 10, 1)); p.setHistEnd(new Date(2026, 10, 2)); p.setYears(1 / 12); }}>Choose range</button>
    <button onClick={p.applyIndicators}>Generate indicators</button><button onClick={p.fetchHistoricalCandles}>Fetch candles</button>
    <button onClick={p.runBulkFetch}>Bulk candles</button><button onClick={() => p.setForce(!p.force)}>Toggle force</button>
    <button onClick={p.onClose}>Close workbench</button>
</div> : null }));

beforeEach(() => {
    vi.clearAllMocks();
    [subscribeSymbol, subscribeInstruments, unsubscribeInstrument, unsubscribeAllInstruments].forEach(fn => fn.mockResolvedValue({}));
    vi.stubGlobal("fetch", vi.fn(async url => ({ ok: true, json: async () => String(url).includes("instruments?")
        ? { instruments: stocks } : String(url).includes("candles/check") ? { exists: true, count: 20 }
        : { indices: { "Nifty 50": { ltp: 24000, percent: 1, change: 200 }, UNKNOWN: {} }, marketSummary: { title: "Market overview" } } })));
});

const mount = () => render(<SidebarWorkspaceProvider><Dashboard /></SidebarWorkspaceProvider>);
const saved = key => JSON.parse(localStorage.getItem(key));
const seed = () => {
    localStorage.setItem("watchlistsByCap", JSON.stringify(watchlists));
    localStorage.setItem("selectedInstruments", JSON.stringify(stocks));
};
const focus = () => screen.getByRole("region", { name: "Selected stock details" });

describe("dashboard subscriptions and persistence", () => {
    it("finds, subscribes and saves a stock, then pauses it without deleting the watchlist", async () => {
        mount();
        expect(screen.getByText("Build your market view")).toBeTruthy();
        fireEvent.change(screen.getByRole("combobox", { name: "Search instruments" }), { target: { value: "TC" } });
        fireEvent.click(await screen.findByRole("option", { name: /TCS/ }));
        fireEvent.click(screen.getByRole("button", { name: "Subscribe to stock", exact: true }));
        await screen.findByRole("button", { name: "Pause subscription", exact: true });
        expect(subscribeSymbol).toHaveBeenCalledWith(stocks[0].instrument_key);
        expect(saved("watchlistsByCap").large[0].symbol).toBe("TCS");
        expect(saved("dashboardSelectedInstrument").symbol).toBe("TCS");
        fireEvent.click(screen.getByRole("button", { name: "Pause subscription", exact: true }));
        await screen.findByRole("button", { name: "Subscribe to stock", exact: true });
        expect(unsubscribeInstrument).toHaveBeenCalledWith(stocks[0].instrument_key);
        expect(saved("activeSubscriptions")).toEqual({});
        expect(saved("watchlistsByCap").large).toHaveLength(1);
    });

    it("restores subscriptions, prevents duplicates and moves stocks between watchlists", async () => {
        seed();
        localStorage.setItem("activeSubscriptions", JSON.stringify({ " nse_eq|tcs ": true, other: false }));
        mount();
        await screen.findByRole("button", { name: "Pause subscription", exact: true });
        expect(subscribeInstruments).toHaveBeenCalledWith([stocks[0].instrument_key]);
        fireEvent.change(screen.getByLabelText("Destination watchlist"), { target: { value: "mid" } });
        fireEvent.click(within(focus()).getByRole("button", { name: "Save to list" }));
        await waitFor(() => expect(saved("watchlistsByCap").mid[0].symbol).toBe("TCS"));
        expect(saved("watchlistsByCap").large.map(item => item.symbol)).toEqual(["INFY"]);
        fireEvent.click(within(focus()).getByRole("button", { name: "Saved", exact: true }));
        expect(saved("watchlistsByCap").mid).toHaveLength(0);
        fireEvent.click(screen.getByRole("button", { name: "Subscribe list" }));
        await waitFor(() => expect(saved("activeSubscriptions")[stocks[1].instrument_key]).toBe(true));
        expect(saved("selectedInstruments")).toHaveLength(2);
        fireEvent.click(screen.getByRole("button", { name: "Pause all" }));
        await waitFor(() => expect(saved("activeSubscriptions")).toEqual({}));
        expect(unsubscribeAllInstruments).toHaveBeenCalledOnce();
    });

    it("keeps current state after failed subscribe, batch and pause requests", async () => {
        seed();
        subscribeSymbol.mockRejectedValueOnce(new Error("offline"));
        mount();
        fireEvent.click(screen.getByRole("button", { name: "Subscribe to stock", exact: true }));
        await screen.findByText("Could not update subscription. Please try again.");
        expect(saved("activeSubscriptions")).toEqual({});
        subscribeInstruments.mockRejectedValueOnce(new Error("offline"));
        fireEvent.click(screen.getByRole("button", { name: "Subscribe list" }));
        await screen.findByText("Could not subscribe to this list. Please try again.");
        expect(saved("activeSubscriptions")).toEqual({});
        fireEvent.click(screen.getByRole("button", { name: "Subscribe to stock", exact: true }));
        await screen.findByRole("button", { name: "Pause subscription", exact: true });
        unsubscribeAllInstruments.mockRejectedValueOnce(new Error("offline"));
        fireEvent.click(screen.getByRole("button", { name: "Pause all" }));
        await screen.findByText("Could not pause subscriptions. Please try again.");
        expect(saved("activeSubscriptions")[stocks[0].instrument_key]).toBe(true);
    });

    it("unsubscribes before removing a stock and selects the next saved stock", async () => {
        seed();
        localStorage.setItem("activeSubscriptions", JSON.stringify({ [stocks[0].instrument_key]: true }));
        mount();
        await screen.findByRole("button", { name: "Pause subscription", exact: true });
        unsubscribeInstrument.mockRejectedValueOnce(new Error("offline"));
        fireEvent.click(screen.getByLabelText("Remove TCS from workspace"));
        await screen.findByText("Could not remove stock. Please try again.");
        expect(saved("selectedInstruments")).toHaveLength(2);
        fireEvent.click(screen.getByLabelText("Remove TCS from workspace"));
        await waitFor(() => expect(saved("selectedInstruments")).toHaveLength(1));
        expect(saved("watchlistsByCap").large.map(item => item.symbol)).toEqual(["INFY"]);
        expect(within(focus()).getByRole("heading", { name: "INFY", exact: true })).toBeTruthy();
        expect(saved("activeSubscriptions")).toEqual({});
    });

    it("ignores duplicate requests while an API operation is pending", async () => {
        seed();
        let resolve;
        subscribeSymbol.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
        mount();
        const button = screen.getByRole("button", { name: "Subscribe to stock", exact: true });
        fireEvent.click(button);
        fireEvent.click(button);
        expect(subscribeSymbol).toHaveBeenCalledOnce();
        expect(screen.getByRole("button", { name: "Updating…" }).disabled).toBe(true);
        resolve({});
        await screen.findByRole("button", { name: "Pause subscription", exact: true });
    });

    it("recovers from malformed saved state and opens profile and fundamentals", async () => {
        localStorage.setItem("selectedInstruments", "invalid json");
        localStorage.setItem("activeSubscriptions", "[]");
        localStorage.setItem("dashboardSelectedInstrument", "invalid json");
        const view = mount();
        expect(screen.getByText("Build your market view")).toBeTruthy();
        view.unmount();
        seed();
        mount();
        fireEvent.click(screen.getByRole("button", { name: "Trader" }));
        fireEvent.click(screen.getByRole("button", { name: "Close profile" }));
        fireEvent.click(screen.getByRole("button", { name: "Fundamentals", exact: true }));
        fireEvent.click(screen.getByRole("button", { name: "Load fundamentals" }));
        expect(document.querySelector(".dw-context-price").textContent).toContain("₹3,500.00");
    });

    it("retains the data workbench and uses cached candle data", async () => {
        seed();
        generateIndicators.mockResolvedValue({ rows: 5, db_validated: true });
        fetchHistoricalCandlesAPI.mockResolvedValue({ inserted: 12 });
        mount();
        fireEvent.click(screen.getByRole("button", { name: "Explore data tools" }));
        fireEvent.click(screen.getByRole("button", { name: "Generate indicators" }));
        expect(screen.getByText("Select a symbol and timeframe first.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Choose range" }));
        fireEvent.click(screen.getByRole("button", { name: "Generate indicators" }));
        await screen.findByText(/Indicators Loaded from DB Cache/);
        fireEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
        fireEvent.click(screen.getByRole("button", { name: "Fetch candles" }));
        await screen.findByText(/Candles Already Present/);
        expect(fetchHistoricalCandlesAPI).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
        fireEvent.click(screen.getByRole("button", { name: "Toggle force" }));
        fireEvent.click(screen.getByRole("button", { name: "Fetch candles" }));
        await screen.findByText(/Candles Fetched & Stored/);
        expect(fetchHistoricalCandlesAPI).toHaveBeenCalledWith(expect.objectContaining({ symbol: "TCS", force: true }));
    });
});
