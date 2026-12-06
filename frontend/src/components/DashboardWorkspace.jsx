import React, { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, ArrowUpRight as Open, BarChart3, Calculator, Check, ChevronRight, LayoutGrid, Pause, Play, Plus, Radio, Search, SlidersHorizontal, Star, Trash2, Wifi, WifiOff } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import StockLogo from "./StockLogo";
import IndexStrip from "./IndexStrip";
import ScreenerMetricsCard from "./ScreenerMetricsCard";
import IntradayMarginCalculator from "./IntradayMarginCalculator";
import { normalizeKey } from "../utils/instrumentUtils";
import { WATCHLIST_CAP_OPTIONS, findWatchlistCapBySymbol } from "../utils/watchlistUtils";
import "./DashboardWorkspace.css";
const money = value => Number.isFinite(value) ? `₹${value.toLocaleString("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})}` : "—";
const percent = value => Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : "—";
const quoteFor = (prices, item) => prices[normalizeKey(item)] || prices[item?.symbol?.toUpperCase()] || {};
function PriceTrail({
  instrument,
  quote,
  subscribed,
  connected
}) {
  const [samples, setSamples] = useState([]);
  const lastTick = useRef(null);
  const key = normalizeKey(instrument);
  useEffect(() => {
    setSamples([]);
    lastTick.current = null;
  }, [key]);
  useEffect(() => {
    const time = quote.lastTickTs || quote.ts;
    if (!subscribed || !connected || !Number.isFinite(quote.ltp) || !time || Date.now() - time > 60000 || lastTick.current === time) return;
    lastTick.current = time;
    setSamples(prev => [...prev, {
      time,
      price: quote.ltp
    }].slice(-120));
  }, [key, quote.ltp, quote.lastTickTs, quote.ts, subscribed, connected]);
  const timeLabel = value => new Date(value).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  return <div className="dw-chart">
        {samples.length > 1 ? <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={samples} margin={{
        top: 12,
        right: 10,
        left: 6,
        bottom: 0
      }}>
                <defs><linearGradient id="dashboard-price-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent-blue)" stopOpacity={0.22} /><stop offset="100%" stopColor="var(--accent-blue)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="var(--border-subtle)" strokeDasharray="4 4" />
                <XAxis dataKey="time" tickFormatter={timeLabel} minTickGap={60} tick={{
          fill: "var(--text-muted)",
          fontSize: 10
        }} axisLine={false} tickLine={false} />
                <YAxis domain={["auto", "auto"]} width={75} tick={{
          fill: "var(--text-muted)",
          fontSize: 10
        }} tickFormatter={v => v.toLocaleString("en-IN")} axisLine={false} tickLine={false} />
                <Tooltip labelFormatter={timeLabel} formatter={v => [money(v), "Price"]} contentStyle={{
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-color)",
          borderRadius: 10,
          color: "var(--text-primary)"
        }} />
                <Area type="linear" dataKey="price" stroke="var(--accent-blue)" strokeWidth={2.5} fill="url(#dashboard-price-fill)" isAnimationActive={false} />
            </AreaChart>
        </ResponsiveContainer> : <div className="dw-chart-empty"><Activity size={34} strokeWidth={1.3} /><strong>{!subscribed ? "Your next move starts here" : !connected ? "Waiting for the market connection" : "Listening for price updates"}</strong><span>{!subscribed ? "Subscribe to start building a live price trail." : "The chart appears as fresh ticks arrive. Market hours affect availability."}</span></div>}
        <div className="dw-chart-caption"><span>Live session · last 120 ticks</span><span>{samples.length} ticks captured</span></div>
    </div>;
}
export default function DashboardWorkspace({
  user,
  searchSlot,
  prices,
  indexData,
  isConnected,
  connectWebSocket,
  selectedInstruments,
  watchlistsByCap,
  watchlist,
  activeWatchlistCap,
  setActiveWatchlistCap,
  activeSubscriptions,
  selectedInstrument,
  onSelect,
  toggleWatchlist,
  subscribeToStock,
  subscribeList,
  pauseAllStreams,
  pendingSubscription,
  onRemove,
  onOpenTools,
  onProfile,
  onFundamentalsLoaded,
  fetchedLtpMap,
  marketSummary
}) {
  const [source, setSource] = useState("watchlist");
  const [cap, setCap] = useState("all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("default");
  const [view, setView] = useState("overview");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const allItems = useMemo(() => {
    const map = new Map();
    [...selectedInstruments, ...watchlist].forEach(item => {
      if (normalizeKey(item)) map.set(normalizeKey(item), item);
    });
    Object.keys(activeSubscriptions).filter(key => activeSubscriptions[key]).forEach(key => {
      if (!map.has(key)) map.set(key, {
        instrument_key: key,
        symbol: key,
        name: "Saved subscription"
      });
    });
    return [...map.values()];
  }, [selectedInstruments, watchlist, activeSubscriptions]);
  const subscribedItems = allItems.filter(item => activeSubscriptions[normalizeKey(item)]);
  const baseItems = source === "subscribed" ? subscribedItems : source === "working" ? allItems : cap === "all" ? watchlist : watchlistsByCap[cap] || [];
  const visibleItems = useMemo(() => {
    const items = baseItems.filter(item => {
      const p = quoteFor(prices, item);
      const match = `${item.symbol} ${item.name || ""}`.toLowerCase().includes(query.toLowerCase());
      return match && (filter === "all" || (filter === "gainers" ? p.percent > 0 : p.percent < 0));
    });
    return items.sort((a, b) => {
      if (sort === "symbol") return (a.symbol || "").localeCompare(b.symbol || "");
      if (sort === "gainers") return (quoteFor(prices, b).percent ?? -Infinity) - (quoteFor(prices, a).percent ?? -Infinity);
      if (sort === "losers") return (quoteFor(prices, a).percent ?? Infinity) - (quoteFor(prices, b).percent ?? Infinity);
      return 0;
    });
  }, [baseItems, prices, query, filter, sort]);
  const focus = selectedInstrument;
  const quote = quoteFor(prices, focus);
  const focusKey = normalizeKey(focus);
  const subscribed = !!activeSubscriptions[focusKey];
  const savedCap = findWatchlistCapBySymbol(watchlistsByCap, focus?.symbol);
  const ltp = quote.ltp ?? fetchedLtpMap[focus?.symbol];
  const gainers = allItems.filter(item => quoteFor(prices, item).percent > 0).length;
  const losers = allItems.filter(item => quoteFor(prices, item).percent < 0).length;
  const movers = allItems.filter(item => Number.isFinite(quoteFor(prices, item).percent)).sort((a, b) => Math.abs(quoteFor(prices, b).percent) - Math.abs(quoteFor(prices, a).percent)).slice(0, 3);
  const addStock = () => document.querySelector(".dw-search input")?.focus();
  return <section className="dw" aria-label="Market dashboard">
        <header className="dw-header">
            <div className="dw-heading"><h1>Market dashboard<span>.</span></h1><button className="dw-text-button" onClick={onProfile}>{user}</button></div>
            <div className="dw-search">{searchSlot}</div>
            <div className="dw-header-actions"><span className={`dw-status ${isConnected ? "is-connected" : ""}`}>{isConnected ? <Wifi size={14} /> : <WifiOff size={14} />}{isConnected ? "Feed connected" : "Feed offline"}</span>{!isConnected && <button className="dw-button" onClick={connectWebSocket}>Reconnect</button>}<button className="dw-button" onClick={() => onOpenTools()}><SlidersHorizontal size={15} /> Data tools</button></div>
        </header>
        <div className="dw-indexes" aria-label={marketSummary?.title || "Market indexes"}><IndexStrip prices={prices} indexData={indexData} /></div>
        <section className="dw-stats" aria-label="Workspace summary">
            {[{
        label: "In your watchlists",
        value: watchlist.length,
        icon: Star,
        detail: "Across all three lists",
        action: () => { setSource("watchlist"); setView("overview"); }
      }, {
        label: "Subscribed stocks",
        value: subscribedItems.length,
        icon: Radio,
        detail: isConnected ? "Ready for incoming ticks" : "Waiting for connection",
        action: () => { setSource("subscribed"); setView("overview"); }
      }, {
        label: "Advancing",
        value: gainers,
        icon: ArrowUpRight,
        detail: "Stocks with positive change",
        action: () => {
          setSource("working");
          setView("overview");
          setFilter("gainers");
        }
      }, {
        label: "Declining",
        value: losers,
        icon: ArrowDownRight,
        detail: "Stocks with negative change",
        action: () => {
          setSource("working");
          setView("overview");
          setFilter("losers");
        }
      }].map(stat => <button className="dw-stat" key={stat.label} onClick={stat.action}><div><span>{stat.label}</span><strong>{stat.value.toString().padStart(2, "0")}</strong><small>{stat.detail}</small></div><stat.icon size={19} /></button>)}
        </section>
        <div className="dw-view-bar">
            <div className="dw-segments" aria-label="Dashboard views">
                {[["overview", "Overview", Activity], ["heatmap", "Heatmap", LayoutGrid], ["analytics", "Fundamentals", BarChart3], ["sizing", "Position sizing", Calculator]].map(([id, label, Icon]) => (
                    <button key={id} aria-pressed={view === id} onClick={() => setView(id)}><Icon size={14} />{label}</button>
                ))}
            </div>
            <div className="dw-view-actions">
                <label className="dw-stock-switcher">Selected stock
                    <select aria-label="Select stock for current view" value={focusKey} onChange={event => onSelect(allItems.find(item => normalizeKey(item) === event.target.value) || focus)}>
                        {!focus && <option value="">Choose a stock</option>}
                        {focus && !allItems.some(item => normalizeKey(item) === focusKey) && <option value={focusKey}>{focus.symbol}</option>}
                        {allItems.map(item => <option key={normalizeKey(item)} value={normalizeKey(item)}>{item.symbol}</option>)}
                    </select>
                </label>
                <button className="dw-text-button" disabled={!!pendingSubscription || !subscribedItems.length} onClick={pauseAllStreams}><Pause size={12} /> Pause all</button>
            </div>
        </div>
        <div className="dw-workspace" data-view={view}>
            <div className="dw-watch-column" hidden={view !== "overview"}>
            <aside className="dw-panel dw-watch-panel" aria-label="Stock selection">
                <div className="dw-panel-heading"><div><div className="dw-eyebrow">KEEP YOUR EDGE</div><h2>Your stocks <span>{baseItems.length}</span></h2></div><button className="dw-icon-button" aria-label="Add a stock" onClick={addStock}><Plus size={19} /></button></div>
                <div className="dw-segments" aria-label="Stock source">{[["watchlist", "Watchlists"], ["subscribed", "Subscribed"], ["working", "All stocks"]].map(([id, label]) => <button key={id} aria-pressed={source === id} onClick={() => {
            setSource(id);
            setFilter("all");
          }}>{label}</button>)}</div>
                {source === "watchlist" && <div className="dw-cap-tabs"><button aria-pressed={cap === "all"} onClick={() => setCap("all")}>All <span>{watchlist.length}</span></button>{WATCHLIST_CAP_OPTIONS.map(option => <button key={option.key} aria-pressed={cap === option.key} onClick={() => {
            setCap(option.key);
            setActiveWatchlistCap(option.key);
          }}>{option.label} <span>{watchlistsByCap[option.key]?.length || 0}</span></button>)}</div>}
                <label className="dw-list-search"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter this list…" aria-label="Filter stocks in list" /></label>
                <div className="dw-list-controls"><select aria-label="Filter by performance" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All moves</option><option value="gainers">Gainers</option><option value="losers">Losers</option></select><select aria-label="Sort stocks" value={sort} onChange={e => setSort(e.target.value)}><option value="default">Your order</option><option value="symbol">A–Z</option><option value="gainers">Top gainers</option><option value="losers">Top losers</option></select></div>
                <div className="dw-stock-list">
                    {visibleItems.map(item => {
            const key = normalizeKey(item);
            const p = quoteFor(prices, item);
            const active = !!activeSubscriptions[key];
            return <div className={`dw-stock-row ${key === focusKey ? "is-selected" : ""}`} key={key}>
                        <button className="dw-stock-select" onClick={() => onSelect(item)} aria-pressed={key === focusKey}><StockLogo symbol={item.symbol} size={26} borderRadius={7} /><span className="dw-stock-name"><strong>{item.symbol}</strong><small>{item.name || item.exchange || "Stock"}</small></span><span className="dw-stock-price"><strong>{money(p.ltp)}</strong><small className={p.percent > 0 ? "dw-up" : p.percent < 0 ? "dw-down" : ""}>{percent(p.percent)}</small></span></button>
                        <button className={`dw-row-stream ${active ? "is-active" : ""}`} disabled={!!pendingSubscription} aria-label={`${active ? "Pause" : "Subscribe to"} ${item.symbol}`} title={active ? "Pause subscription" : "Subscribe and save to watchlist"} onClick={() => subscribeToStock(item)}>{active ? <Pause size={13} /> : <Play size={13} />}</button>
                    </div>;
          })}
                    {visibleItems.length === 0 && <div className="dw-empty"><Star size={28} strokeWidth={1.4} /><strong>{baseItems.length ? "No matching stocks" : source === "subscribed" ? "Your subscriptions live here" : "Build your market view"}</strong><span>{baseItems.length ? "Try another filter or search term." : "Search for a stock above. Subscribe to follow it here and save it to your watchlist."}</span>{baseItems.length ? <button className="dw-button" onClick={() => {
              setQuery("");
              setFilter("all");
            }}>Clear filters</button> : <button className="dw-button dw-primary" onClick={addStock}><Plus size={14} /> Find a stock</button>}</div>}
                </div>
                <div className="dw-list-footer"><span>{visibleItems.length} stocks shown</span><button className="dw-text-button" disabled={!!pendingSubscription || !visibleItems.length} onClick={() => subscribeList(visibleItems)}><Play size={12} /> Subscribe list</button></div>
            </aside>
                <details className="dw-panel dw-movers">
                    <summary>Biggest moves <span>{movers.length} stocks</span></summary>
                    <div className="dw-mover-list">
                    {movers.length ? movers.map(item => (
                        <button key={normalizeKey(item)} onClick={() => onSelect(item)}><span>{item.symbol}</span><strong className={quoteFor(prices, item).percent >= 0 ? "dw-up" : "dw-down"}>{percent(quoteFor(prices, item).percent)}</strong><ChevronRight size={14} /></button>
                    )) : <p>Movers appear when quotes arrive for stocks in your workspace.</p>}
                    </div>
                </details>
            </div>
            <section className="dw-detail" aria-label="Selected stock details">
                {focus && view !== "overview" && view !== "heatmap" && (
                    <div className="dw-panel dw-stock-context">
                        <div className="dw-focus-identity"><StockLogo symbol={focus.symbol} size={30} borderRadius={8} /><div><h2>{focus.symbol}</h2><p>{focus.name || focus.exchange || "Selected instrument"}</p></div></div>
                        <div className="dw-context-price"><strong>{money(ltp)}</strong><span className={quote.percent > 0 ? "dw-up" : quote.percent < 0 ? "dw-down" : "dw-muted"}>{percent(quote.percent)}</span></div>
                        <button className="dw-text-button" onClick={() => setView("overview")}>Back to overview <Open size={14} /></button>
                    </div>
                )}
                {focus ? <article className="dw-panel dw-focus" hidden={view !== "overview"}>
                    <div className="dw-focus-header"><div className="dw-focus-identity"><StockLogo symbol={focus.symbol} size={32} borderRadius={9} /><div><div className="dw-eyebrow">{focus.exchange || focus.segment || "STOCK OVERVIEW"}</div><h2>{focus.symbol}</h2><p>{focus.name || "Selected instrument"}</p></div></div><span className={`dw-badge ${subscribed ? "is-active" : ""}`}><span />{subscribed ? "Subscribed" : "Not subscribed"}</span></div>
                    <div className="dw-quote"><strong>{money(ltp)}</strong><span className={quote.percent > 0 ? "dw-up" : quote.percent < 0 ? "dw-down" : "dw-muted"}>{percent(quote.percent)} <small>vs. previous close</small></span></div>
                    <div className="dw-focus-actions"><button className="dw-button dw-primary" disabled={!!pendingSubscription} onClick={() => subscribeToStock(focus)}>{pendingSubscription === focusKey ? <Activity size={15} /> : subscribed ? <Pause size={15} /> : <Play size={15} />}{pendingSubscription === focusKey ? "Updating…" : subscribed ? "Pause subscription" : "Subscribe to stock"}</button><button className="dw-button" onClick={() => toggleWatchlist(focus)}><Star size={15} fill={savedCap === activeWatchlistCap ? "currentColor" : "none"} />{savedCap === activeWatchlistCap ? "Saved" : "Save to list"}</button><select aria-label="Destination watchlist" value={activeWatchlistCap} onChange={e => setActiveWatchlistCap(e.target.value)}>{WATCHLIST_CAP_OPTIONS.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select><button className="dw-icon-button" aria-label={`Remove ${focus.symbol} from workspace`} title="Remove from workspace and watchlists" disabled={!!pendingSubscription} onClick={() => onRemove(focus)}><Trash2 size={15} /></button></div>
                    <div className="dw-quote-note">{quote.ts || quote.lastTickTs ? `Last quote ${new Date(quote.lastTickTs || quote.ts).toLocaleTimeString("en-IN")} · ${isConnected && subscribed && now - (quote.lastTickTs || quote.ts) < 60000 ? "Recent tick" : "Saved quote"}` : "Waiting for a quote"}{savedCap && <span><Check size={11} /> Saved in {WATCHLIST_CAP_OPTIONS.find(option => option.key === savedCap)?.label}</span>}</div>
                    <PriceTrail key={focusKey} instrument={focus} quote={quote} subscribed={subscribed} connected={isConnected} />
                    <div className="dw-focus-footer"><button className="dw-text-button" onClick={() => setView("sizing")}><Calculator size={14} /> Size a position</button><button className="dw-text-button" onClick={() => onOpenTools(focus.symbol)}>Explore data tools <Open size={14} /></button></div>
                </article> : view === "overview" && <div className="dw-panel dw-welcome"><div className="dw-welcome-icon"><BarChart3 size={38} strokeWidth={1.3} /></div><div className="dw-eyebrow">A WORKSPACE THAT MOVES WITH YOU</div><h2>Find a stock.<br />Follow its story.</h2><p>Select a stock to bring its price, live stream and fundamentals into focus.</p><button className="dw-button dw-primary" onClick={addStock}><Plus size={16} /> Choose your first stock</button><div className="dw-welcome-steps"><span><Search size={16} /> Discover</span><span><Star size={16} /> Save</span><span><Radio size={16} /> Follow live</span></div></div>}
                {view === "heatmap" && <div className="dw-panel">
                    <div className="dw-panel-heading"><div><div className="dw-eyebrow">AT A GLANCE</div><h2>Watch the whole picture</h2></div><span className="dw-muted">{visibleItems.length} stocks</span></div>
                    <div className="dw-heatmap-controls">
                        <select aria-label="Heatmap stock list" value={source} onChange={e => { setSource(e.target.value); setFilter("all"); }}><option value="watchlist">Watchlists</option><option value="subscribed">Subscribed stocks</option><option value="working">All stocks</option></select>
                        {source === "watchlist" && <select aria-label="Heatmap watchlist" value={cap} onChange={e => setCap(e.target.value)}><option value="all">All watchlists</option>{WATCHLIST_CAP_OPTIONS.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>}
                        <input aria-label="Filter heatmap stocks" placeholder="Filter symbols…" value={query} onChange={e => setQuery(e.target.value)} />
                        <button className="dw-text-button" onClick={() => { setQuery(""); setFilter("all"); setCap("all"); }}>Reset filters</button>
                    </div>
                    <div className="dw-heatmap">{visibleItems.map(item => { const p = quoteFor(prices, item); return <button key={normalizeKey(item)} className={`dw-heat-tile ${p.percent > 0 ? "is-up" : p.percent < 0 ? "is-down" : ""}`} onClick={() => { onSelect(item); setView("overview"); }}><span>{item.symbol}{activeSubscriptions[normalizeKey(item)] && <Radio size={12} />}</span><strong>{percent(p.percent)}</strong><small>{money(p.ltp)}</small></button>; })}</div>
                    {!visibleItems.length && <div className="dw-empty"><LayoutGrid size={30} /><strong>No stocks in this view</strong><span>Add stocks or clear the list filters to build your heatmap.</span></div>}
                </div>}
                {view === "analytics" && (focus ? <div className="dw-analysis-view"><div className="dw-view-intro"><div className="dw-eyebrow">RESEARCH</div><h2>Company fundamentals</h2><p>Explore the selected company’s valuation, financials and ratios.</p></div><ScreenerMetricsCard key={focusKey} symbol={focus.symbol} instrument={focus} priceData={quote} capCategory={savedCap || activeWatchlistCap} onDataLoaded={onFundamentalsLoaded} /></div> : <div className="dw-panel dw-empty"><BarChart3 size={30} /><strong>Choose a stock to research</strong><button className="dw-button" onClick={addStock}>Find a stock</button></div>)}
                {view === "sizing" && (focus ? <section className="dw-sizing-view" aria-label="Position sizing workspace"><div className="dw-view-intro"><div className="dw-eyebrow">PLAN YOUR POSITION</div><h2>Capital and position sizing</h2><p>Choose capital and quantity to compare delivery and intraday margin requirements for {focus.symbol}.</p></div><IntradayMarginCalculator key={focusKey} symbol={focus.symbol} ltp={ltp} instrument={focus} /></section> : <div className="dw-panel dw-empty"><Calculator size={30} /><strong>Choose a stock to size a position</strong><button className="dw-button" onClick={addStock}>Find a stock</button></div>)}
            </section>
        </div>
    </section>;
}
