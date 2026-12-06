import React, { useMemo, useState } from "react";
import { Plus, Radio, Star } from "lucide-react";
import { useSidebarWorkspace } from "../context/SidebarWorkspaceContext";
import { normalizeKey } from "../utils/instrumentUtils";
import "./SidebarStocks.css";

const formatPrice = value => Number.isFinite(value)
    ? `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";

export default function SidebarStocks({ onNavigate }) {
    const workspace = useSidebarWorkspace();
    const [source, setSource] = useState("saved");
    const allItems = useMemo(() => {
        const map = new Map();
        [...(workspace?.selectedInstruments || []), ...(workspace?.watchlist || [])].forEach(item => {
            if (normalizeKey(item)) map.set(normalizeKey(item), item);
        });
        return [...map.values()];
    }, [workspace?.selectedInstruments, workspace?.watchlist]);
    if (!workspace) return null;

    const subscribed = allItems.filter(item => workspace.activeSubscriptions[normalizeKey(item)]);
    const items = source === "saved" ? workspace.watchlist : subscribed;
    const selectStock = item => {
        workspace.onSelect(item);
        onNavigate?.();
        requestAnimationFrame(() => document.querySelector(".dw-focus")?.scrollIntoView({ block: "nearest" }));
    };
    const findStock = () => {
        onNavigate?.();
        requestAnimationFrame(() => document.querySelector(".dw-search input")?.focus());
    };

    return (
        <section className="sidebar-stocks" aria-label="Quick stock switcher">
            <div className="sidebar-stocks-heading">
                <span>QUICK WATCH</span>
                <button aria-label="Find another stock" title="Find another stock" onClick={findStock}><Plus size={15} /></button>
            </div>
            <div className="sidebar-stocks-tabs">
                <button aria-pressed={source === "saved"} onClick={() => setSource("saved")}><Star size={12} /> Saved <span>{workspace.watchlist.length}</span></button>
                <button aria-pressed={source === "subscribed"} onClick={() => setSource("subscribed")}><Radio size={12} /> Subscribed <span>{subscribed.length}</span></button>
            </div>
            <div className="sidebar-stocks-list">
                {items.map(item => {
                    const key = normalizeKey(item);
                    const quote = workspace.prices[key] || workspace.prices[item.symbol?.toUpperCase()] || {};
                    const active = !!workspace.activeSubscriptions[key];
                    return (
                        <button className="sidebar-stock" key={key} aria-pressed={workspace.selectedKey === key} onClick={() => selectStock(item)}>
                            <span className="sidebar-stock-identity"><strong>{item.symbol}</strong><small><i className={active ? "is-subscribed" : ""} />{active ? "Subscribed" : "Watchlist"}</small></span>
                            <span className="sidebar-stock-quote"><strong>{formatPrice(quote.ltp)}</strong><small className={quote.percent > 0 ? "is-up" : quote.percent < 0 ? "is-down" : ""}>{Number.isFinite(quote.percent) ? `${quote.percent > 0 ? "+" : ""}${quote.percent.toFixed(2)}%` : "No quote"}</small></span>
                        </button>
                    );
                })}
                {!items.length && <div className="sidebar-stocks-empty"><p>{source === "saved" ? "Keep your favourite stocks within reach." : "Subscribed stocks will appear here."}</p><button onClick={findStock}>Find a stock <Plus size={12} /></button></div>}
            </div>
            <div className="sidebar-stocks-status"><i className={workspace.isConnected ? "is-subscribed" : ""} />{workspace.isConnected ? "Feed connected" : "Feed offline · saved quotes"}</div>
        </section>
    );
}
