import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";

const theme = vi.hoisted(() => ({ toggleTheme: vi.fn() }));
vi.mock("../src/context/ThemeContext", () => ({ useTheme: () => ({ theme: "light", toggleTheme: theme.toggleTheme }) }));
vi.mock("../src/pages/Dashboard", () => ({ default: () => <h1>Dashboard page</h1> }));
vi.mock("../src/pages/Watchlist", () => ({ default: () => <h1>Watchlist page</h1> }));
vi.mock("../src/pages/BrokersPage", () => ({ default: () => <h1>Broker connections</h1> }));
vi.mock("../src/components/NetworkStatusOverlay", () => ({ default: () => null }));
vi.mock("../src/components/CreativePageLoader", () => ({ default: () => <p>Loading page</p> }));
vi.mock("../src/components/ProfileDrawer", () => ({
    default: ({ open, onClose }) => open ? <button onClick={onClose}>Close profile</button> : null,
    Avatar: ({ onClick }) => <button onClick={onClick}>View profile</button>,
}));

beforeEach(() => {
    history.replaceState({}, "", "/");
    localStorage.setItem("user", "Trader");
    localStorage.setItem("upstox_connected", "true");
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ connected: true }) })));
});

describe("responsive application navigation", () => {
    it("keeps desktop routes, collapse and profile controls available", async () => {
        render(<App />);
        await screen.findByRole("heading", { name: "Dashboard page" });
        fireEvent.click(screen.getByLabelText("Collapse navigation"));
        expect(document.getElementById("app-navigation").dataset.collapsed).toBe("true");
        fireEvent.click(screen.getByLabelText("Expand navigation"));
        fireEvent.click(screen.getByText("View profile"));
        fireEvent.click(screen.getByText("Close profile"));
        fireEvent.click(screen.getByTitle("Toggle theme"));
        expect(theme.toggleTheme).toHaveBeenCalled();
        fireEvent.click(screen.getByRole("link", { name: "Watchlist", exact: true }));
        await screen.findByRole("heading", { name: "Watchlist page" });
    });

    it("closes mobile navigation on link selection, Escape and backdrop clicks", async () => {
        let resize;
        const media = { matches: true, addEventListener: vi.fn((_, callback) => { resize = callback; }), removeEventListener: vi.fn() };
        window.matchMedia = vi.fn(() => media);
        const view = render(<App />);
        await screen.findByRole("heading", { name: "Dashboard page" });
        const menu = screen.getByLabelText("Open navigation");
        expect(menu.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(menu);
        expect(menu.getAttribute("aria-expanded")).toBe("true");
        fireEvent.click(screen.getByRole("link", { name: "Dashboard", exact: true }));
        expect(menu.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(menu);
        fireEvent.keyDown(window, { key: "Escape" });
        expect(menu.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(menu);
        fireEvent.click(screen.getByLabelText("Close navigation"));
        expect(menu.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(menu);
        fireEvent.click(screen.getByRole("link", { name: "Watchlist", exact: true }));
        await screen.findByRole("heading", { name: "Watchlist page" });
        expect(menu.getAttribute("aria-expanded")).toBe("false");
        media.matches = false;
        resize({ matches: false });
        await waitFor(() => expect(menu.getAttribute("aria-expanded")).toBe("true"));
        view.unmount();
        expect(media.removeEventListener).toHaveBeenCalledWith("change", resize);
    });

    it("redirects a disconnected broker to the connection screen", async () => {
        localStorage.removeItem("upstox_connected");
        fetch.mockResolvedValue({ json: async () => ({ connected: false }) });
        render(<App />);
        await screen.findByRole("heading", { name: "Broker connections" });
        expect(location.pathname).toBe("/brokers");
    });
});
