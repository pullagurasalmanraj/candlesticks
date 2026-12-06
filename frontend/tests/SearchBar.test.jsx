import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SearchBar from "../src/components/SearchBar";
import { stocks } from "./fixtures";

vi.mock("../src/components/StockLogo", () => ({ default: () => null }));

function Harness({ onSelect, onWatch = vi.fn(), instruments = stocks, initial = [] }) {
    const [search, setSearch] = useState("TC");
    const [showResults, setShowResults] = useState(true);
    const [selected, setSelected] = useState(initial);
    return <><SearchBar search={search} setSearch={setSearch} showResults={showResults} setShowResults={setShowResults}
        debouncedSearch={search} instruments={instruments} watchlist={initial} toggleWatchlist={onWatch}
        setSelectedSymbol={vi.fn()} setSelectedInstrument={onSelect} setSelectedInstruments={setSelected}
        getLtpForInstrument={() => null} prices={{}} /><output aria-label="Working count">{selected.length}</output></>;
}

describe("instrument search", () => {
    it("navigates results with the keyboard and deduplicates working stocks", () => {
        const onSelect = vi.fn();
        render(<Harness onSelect={onSelect} initial={[stocks[1]]} />);
        const input = screen.getByRole("combobox");
        fireEvent.keyDown(input, { key: "ArrowDown" });
        expect(screen.getByRole("option", { name: /INFY/ }).getAttribute("aria-selected")).toBe("true");
        fireEvent.keyDown(input, { key: "Enter" });
        expect(onSelect).toHaveBeenCalledWith(stocks[1]);
        expect(input.value).toBe("");
        expect(screen.getByLabelText("Working count").textContent).toBe("1");
    });

    it("supports mouse and space selection without mixing watchlist actions", () => {
        const onSelect = vi.fn();
        const onWatch = vi.fn();
        render(<Harness onSelect={onSelect} onWatch={onWatch} />);
        const option = screen.getByRole("option", { name: /TCS/ });
        fireEvent.click(option.querySelector("button"));
        expect(onWatch).toHaveBeenCalledWith(stocks[0]);
        expect(onSelect).not.toHaveBeenCalled();
        fireEvent.keyDown(option, { key: " " });
        expect(onSelect).toHaveBeenCalledWith(stocks[0]);
        expect(screen.getByLabelText("Working count").textContent).toBe("1");
    });

    it("closes results and allows resetting and reopening search", () => {
        render(<Harness onSelect={vi.fn()} />);
        const input = screen.getByRole("combobox");
        fireEvent.keyDown(input, { key: "ArrowUp" });
        fireEvent.keyDown(input, { key: "Escape" });
        expect(screen.queryByRole("listbox")).toBeNull();
        fireEvent.click(input);
        expect(screen.getByRole("listbox")).toBeTruthy();
        fireEvent.mouseDown(document.body);
        expect(screen.queryByRole("listbox")).toBeNull();
        fireEvent.change(input, { target: { value: "INF" } });
        fireEvent.touchStart(document.body);
        fireEvent.click(screen.getByLabelText("Clear instrument search"));
        expect(input.value).toBe("");
        fireEvent.keyDown(window, { key: "k", ctrlKey: true });
        expect(document.activeElement).toBe(input);
    });

    it("renders an empty result set without keyboard selection", () => {
        const onSelect = vi.fn();
        render(<Harness onSelect={onSelect} instruments={[]} />);
        expect(screen.getByText("No instruments found.")).toBeTruthy();
        fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
        fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
        expect(onSelect).not.toHaveBeenCalled();
    });
});
