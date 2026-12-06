import { afterEach, beforeEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("requestAnimationFrame", callback => { callback(); return 0; });
    Element.prototype.scrollIntoView = vi.fn();
    window.matchMedia = vi.fn(query => ({
        matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});
