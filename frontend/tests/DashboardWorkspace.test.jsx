import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardWorkspace from "../src/components/DashboardWorkspace";
import { stocks, watchlists } from "./fixtures";

vi.mock("../src/components/StockLogo", () => ({ default: () => null }));
vi.mock("../src/components/IndexStrip", () => ({ default: () => <div>Market indexes</div> }));
vi.mock("../src/components/ScreenerMetricsCard", () => ({ default: ({ symbol, onDataLoaded }) => <button onClick={() => onDataLoaded({ currentPrice: 3500 })}>Load {symbol} fundamentals</button> }));
vi.mock("../src/components/IntradayMarginCalculator", () => ({ default: ({ symbol }) => <div>{symbol} position sizing</div> }));
vi.mock("recharts", () => ({
    ResponsiveContainer: ({ children }) => children,
    AreaChart: ({ data }) => <div aria-label="Live chart">{data.length} prices</div>,
    Area: () => null, CartesianGrid: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}));

let props;
beforeEach(() => {
    props = {
        user: "Trader", greeting: "Hello", searchSlot: <input aria-label="Stock search" />,
        prices: { [stocks[0].instrument_key]: { ltp: 3500, percent: 2 }, INFY: { ltp: 1500, percent: -1 } },
        indexData: {}, isConnected: true, selectedInstruments: stocks,
        watchlistsByCap: watchlists, watchlist: stocks, activeWatchlistCap: "large",
        activeSubscriptions: { [stocks[0].instrument_key]: true }, selectedInstrument: stocks[0],
        fetchedLtpMap: {}, pendingSubscription: "", marketSummary: null,
        ...Object.fromEntries(["connectWebSocket", "setActiveWatchlistCap", "onSelect", "toggleWatchlist", "subscribeToStock", "subscribeList", "pauseAllStreams", "onRemove", "onOpenTools", "onProfile", "onFundamentalsLoaded"].map(name => [name, vi.fn()])),
    };
});

describe("dashboard workspace", () => {
    it("filters, sorts and switches lists without losing stock selection", () => {
        render(<DashboardWorkspace {...props} />);
        const selection = screen.getByRole("complementary", { name: "Stock selection" });
        const buttons = () => [...selection.querySelectorAll(".dw-stock-select")];
        expect(buttons()).toHaveLength(2);
        fireEvent.change(screen.getByLabelText("Sort stocks"), { target: { value: "symbol" } });
        expect(buttons()[0].textContent).toContain("INFY");
        fireEvent.change(screen.getByLabelText("Sort stocks"), { target: { value: "gainers" } });
        expect(buttons()[0].textContent).toContain("TCS");
        fireEvent.change(screen.getByLabelText("Sort stocks"), { target: { value: "losers" } });
        expect(buttons()[0].textContent).toContain("INFY");
        fireEvent.change(screen.getByLabelText("Filter by performance"), { target: { value: "gainers" } });
        expect(buttons()).toHaveLength(1);
        fireEvent.change(screen.getByLabelText("Filter by performance"), { target: { value: "losers" } });
        expect(buttons()[0].textContent).toContain("INFY");
        fireEvent.change(screen.getByLabelText("Filter stocks in list"), { target: { value: "absent" } });
        expect(screen.getByText("No matching stocks")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
        fireEvent.click(within(selection).getByRole("button", { name: "Subscribed", exact: true }));
        expect(buttons()).toHaveLength(1);
        fireEvent.click(within(selection).getByRole("button", { name: "All stocks", exact: true }));
        expect(buttons()).toHaveLength(2);
        fireEvent.click(buttons()[1]);
        expect(props.onSelect).toHaveBeenCalledWith(stocks[0]);
        fireEvent.click(within(selection).getByRole("button", { name: "Watchlists", exact: true }));
        fireEvent.click(within(selection).getByRole("button", { name: /Mid Cap/ }));
        expect(props.setActiveWatchlistCap).toHaveBeenCalledWith("mid");
        expect(screen.getByText("Build your market view")).toBeTruthy();
        fireEvent.click(within(selection).getByRole("button", { name: /All 2/ }));
        fireEvent.click(screen.getByRole("button", { name: "Subscribe list" }));
        expect(props.subscribeList).toHaveBeenCalledWith(expect.arrayContaining(stocks));
    });

    it("provides stream, save, destination and contextual tool actions", () => {
        render(<DashboardWorkspace {...props} />);
        fireEvent.click(screen.getByRole("button", { name: "Pause subscription", exact: true }));
        expect(props.subscribeToStock).toHaveBeenCalledWith(stocks[0]);
        fireEvent.click(screen.getByLabelText("Subscribe to INFY"));
        expect(props.subscribeToStock).toHaveBeenCalledWith(stocks[1]);
        fireEvent.click(screen.getByRole("button", { name: "Saved", exact: true }));
        expect(props.toggleWatchlist).toHaveBeenCalledWith(stocks[0]);
        fireEvent.change(screen.getByLabelText("Destination watchlist"), { target: { value: "small" } });
        expect(props.setActiveWatchlistCap).toHaveBeenCalledWith("small");
        fireEvent.click(screen.getByLabelText("Remove TCS from workspace"));
        expect(props.onRemove).toHaveBeenCalledWith(stocks[0]);
        fireEvent.click(screen.getByRole("button", { name: "Pause all" }));
        expect(props.pauseAllStreams).toHaveBeenCalledOnce();
        fireEvent.click(screen.getByRole("button", { name: "Data tools" }));
        fireEvent.click(screen.getByRole("button", { name: "Explore data tools" }));
        expect(props.onOpenTools).toHaveBeenLastCalledWith("TCS");
        fireEvent.click(screen.getByRole("button", { name: "Trader" }));
        expect(props.onProfile).toHaveBeenCalledOnce();
        fireEvent.click(screen.getByRole("button", { name: "Fundamentals", exact: true }));
        fireEvent.click(screen.getByRole("button", { name: "Load TCS fundamentals" }));
        expect(props.onFundamentalsLoaded).toHaveBeenCalledWith({ currentPrice: 3500 });
    });

    it("uses summary and heatmap actions to inspect movers", () => {
        render(<DashboardWorkspace {...props} />);
        fireEvent.click(screen.getByRole("button", { name: /Advancing 01/ }));
        expect(document.querySelectorAll(".dw-stock-select")).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: /Declining 01/ }));
        expect(document.querySelector(".dw-stock-select").textContent).toContain("INFY");
        fireEvent.click(screen.getByRole("button", { name: /In your watchlists 02/ }));
        fireEvent.change(screen.getByLabelText("Filter by performance"), { target: { value: "all" } });
        fireEvent.click(screen.getByRole("button", { name: "Heatmap", exact: true }));
        expect(document.querySelectorAll(".dw-heat-tile")).toHaveLength(2);
        fireEvent.click(screen.getByRole("button", { name: /INFY -1.00%/ }));
        expect(props.onSelect).toHaveBeenCalledWith(stocks[1]);
        fireEvent.click(screen.getByRole("button", { name: /Subscribed stocks 01/ }));
        expect(document.querySelectorAll(".dw-stock-select")).toHaveLength(1);
    });

    it("keeps the offline and empty workspace actionable", () => {
        render(<DashboardWorkspace {...props} isConnected={false} selectedInstrument={null} watchlist={[]} selectedInstruments={[]} activeSubscriptions={{}} watchlistsByCap={{ large: [], mid: [], small: [] }} />);
        fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
        expect(props.connectWebSocket).toHaveBeenCalledOnce();
        fireEvent.click(screen.getByLabelText("Add a stock"));
        expect(document.activeElement).toBe(screen.getByLabelText("Stock search"));
        fireEvent.click(screen.getByRole("button", { name: "Choose your first stock" }));
        fireEvent.click(screen.getByRole("button", { name: "Heatmap", exact: true }));
        expect(screen.getByText("No stocks in this view")).toBeTruthy();
    });

    it("captures fresh ticks, ignores repeated or stale ticks and isolates stock history", () => {
        vi.useFakeTimers();
        const now = Date.now();
        const view = render(<DashboardWorkspace {...props} prices={{ [stocks[0].instrument_key]: { ltp: 3500, percent: 1, ts: now } }} />);
        expect(screen.getByText("1 ticks captured")).toBeTruthy();
        view.rerender(<DashboardWorkspace {...props} prices={{ [stocks[0].instrument_key]: { ltp: 3510, percent: 2, lastTickTs: now + 1 } }} />);
        expect(screen.getByLabelText("Live chart").textContent).toBe("2 prices");
        view.rerender(<DashboardWorkspace {...props} prices={{ [stocks[0].instrument_key]: { ltp: 3520, percent: 2, lastTickTs: now + 1 } }} />);
        expect(screen.getByText("2 ticks captured")).toBeTruthy();
        act(() => vi.advanceTimersByTime(75000));
        expect(document.querySelector(".dw-quote-note").textContent).toContain("Saved quote");
        view.rerender(<DashboardWorkspace {...props} selectedInstrument={stocks[1]} activeSubscriptions={{}} />);
        expect(screen.getByText("0 ticks captured")).toBeTruthy();
        expect(screen.getByText("Your next move starts here")).toBeTruthy();
    });

    it("shows pending state, restored subscriptions and fallback prices honestly", () => {
        render(<DashboardWorkspace {...props} prices={{}} fetchedLtpMap={{ TCS: 3450 }} pendingSubscription={stocks[0].instrument_key} activeSubscriptions={{ "NSE_EQ|UNKNOWN": true }} isConnected={false} />);
        expect(screen.getByText("₹3,450.00")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Updating…" }).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Subscribed", exact: true }));
        expect(screen.getByRole("button", { name: /NSE_EQ\|UNKNOWN Saved subscription/ })).toBeTruthy();
    });

    it("opens research and position sizing in separate full-width views", () => {
        render(<DashboardWorkspace {...props} />);
        expect(screen.queryByText("TCS position sizing")).toBeNull();
        expect(document.querySelector(".dw-watch-column").hidden).toBe(false);
        fireEvent.click(screen.getByRole("button", { name: "Position sizing", exact: true }));
        expect(document.querySelector(".dw-workspace").dataset.view).toBe("sizing");
        expect(document.querySelector(".dw-watch-column").hidden).toBe(true);
        expect(document.querySelector(".dw-focus").hidden).toBe(true);
        expect(screen.getByRole("region", { name: "Position sizing workspace" })).toBeTruthy();
        expect(screen.getByText("TCS position sizing")).toBeTruthy();
        fireEvent.change(screen.getByLabelText("Select stock for current view"), { target: { value: stocks[1].instrument_key } });
        expect(props.onSelect).toHaveBeenCalledWith(stocks[1]);
        fireEvent.click(screen.getByRole("button", { name: "Fundamentals", exact: true }));
        expect(screen.queryByText("TCS position sizing")).toBeNull();
        expect(screen.getByRole("heading", { name: "Company fundamentals" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Back to overview" }));
        expect(document.querySelector(".dw-watch-column").hidden).toBe(false);
        expect(document.querySelector(".dw-focus").hidden).toBe(false);
    });

    it("retains live tick history while a different activity is open", () => {
        const now = Date.now();
        const view = render(<DashboardWorkspace {...props} prices={{ [stocks[0].instrument_key]: { ltp: 3500, ts: now } }} />);
        fireEvent.click(screen.getByRole("button", { name: "Position sizing", exact: true }));
        view.rerender(<DashboardWorkspace {...props} prices={{ [stocks[0].instrument_key]: { ltp: 3510, ts: now + 1 } }} />);
        fireEvent.click(screen.getByRole("button", { name: "Overview", exact: true }));
        expect(screen.getByText("2 ticks captured")).toBeTruthy();
    });
});
