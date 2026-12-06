import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SidebarStocks from "../src/components/SidebarStocks";
import { SidebarWorkspaceProvider, usePublishSidebarWorkspace } from "../src/context/SidebarWorkspaceContext";
import { stocks } from "./fixtures";

function Publisher({ workspace }) {
    usePublishSidebarWorkspace(workspace);
    return null;
}

describe("sidebar stock selection", () => {
    it("stays hidden when a dashboard is not mounted", () => {
        render(<SidebarWorkspaceProvider><SidebarStocks /></SidebarWorkspaceProvider>);
        expect(screen.queryByRole("region")).toBeNull();
    });

    it("keeps subscriptions, prices and the selected stock synchronized", () => {
        const onSelect = vi.fn();
        const onNavigate = vi.fn();
        const workspace = {
            watchlist: stocks, selectedInstruments: stocks, activeSubscriptions: { [stocks[0].instrument_key]: true },
            selectedKey: stocks[1].instrument_key, prices: { TCS: { ltp: 3500, percent: 1.5 } }, isConnected: true, onSelect,
        };
        const view = render(<SidebarWorkspaceProvider><Publisher workspace={workspace} /><SidebarStocks onNavigate={onNavigate} /></SidebarWorkspaceProvider>);
        const region = screen.getByRole("region", { name: "Quick stock switcher" });
        expect(within(region).getByRole("button", { name: /INFY/ }).getAttribute("aria-pressed")).toBe("true");
        fireEvent.click(within(region).getByRole("button", { name: /TCS/ }));
        expect(onSelect).toHaveBeenCalledWith(stocks[0]);
        expect(onNavigate).toHaveBeenCalledOnce();
        fireEvent.click(within(region).getByRole("button", { name: /Subscribed 1/ }));
        expect(within(region).queryByRole("button", { name: /INFY/ })).toBeNull();
        expect(within(region).getByText("+1.50%")).toBeTruthy();
        const next = { ...workspace, activeSubscriptions: {}, isConnected: false, prices: { [stocks[0].instrument_key]: { ltp: 3400, percent: -2 } } };
        view.rerender(<SidebarWorkspaceProvider><Publisher workspace={next} /><SidebarStocks onNavigate={onNavigate} /></SidebarWorkspaceProvider>);
        expect(within(region).getByText("Subscribed stocks will appear here.")).toBeTruthy();
        fireEvent.click(within(region).getByRole("button", { name: /Saved 2/ }));
        expect(within(region).getByText("-2.00%")).toBeTruthy();
        expect(within(region).getByText("Feed offline · saved quotes")).toBeTruthy();
        view.rerender(<SidebarWorkspaceProvider><SidebarStocks /></SidebarWorkspaceProvider>);
        expect(screen.queryByRole("region")).toBeNull();
    });

    it("focuses instrument search from either empty-state shortcut", () => {
        render(<SidebarWorkspaceProvider><Publisher workspace={{ watchlist: [], selectedInstruments: [], activeSubscriptions: {}, selectedKey: "", prices: {}, onSelect: vi.fn() }} /><div className="dw-search"><input aria-label="Instrument search" /></div><SidebarStocks /></SidebarWorkspaceProvider>);
        fireEvent.click(screen.getByRole("button", { name: "Find a stock" }));
        expect(document.activeElement).toBe(screen.getByLabelText("Instrument search"));
        act(() => screen.getByLabelText("Instrument search").blur());
        fireEvent.click(screen.getByLabelText("Find another stock"));
        expect(document.activeElement).toBe(screen.getByLabelText("Instrument search"));
    });
});
