// src/App.jsx
import React, { useState, Suspense } from "react";
import {
    BrowserRouter as Router,
    Routes,
    Route,
    Navigate,
    useLocation,
    Link,
} from "react-router-dom";

import {
    LayoutDashboard,
    Star,
    Briefcase,
    Settings as SettingsIcon,
    ChevronLeft,
    Moon,
    Sun,
    Brain,
    Cpu,
    LogOut,
    Menu,
    Activity,
    TrendingUp,
    Wifi,
} from "lucide-react";

// ThemeProvider lives in main.jsx ONLY — never import it here
import { useTheme } from "./context/ThemeContext";
import ProfileDrawer, { Avatar } from "./components/ProfileDrawer";

// Pages (Lazy loaded for dynamic candlestick loader)
const Dashboard           = React.lazy(() => import("./pages/Dashboard"));
const Watchlist           = React.lazy(() => import("./pages/Watchlist"));
const Portfolio           = React.lazy(() => import("./pages/Portfolio"));
const SettingsPage        = React.lazy(() => import("./pages/SettingsPage"));
const LstmPredictor       = React.lazy(() => import("./pages/LstmPredictor"));
const TransformerPredictor = React.lazy(() => import("./pages/TransformerPredictor"));
const Login               = React.lazy(() => import("./pages/Login"));
const LoginSuccess        = React.lazy(() => import("./pages/LoginSuccess"));
const OptionsTrading      = React.lazy(() => import("./pages/OptionsTrading"));
const BrokersPage         = React.lazy(() => import("./pages/BrokersPage"));

import CreativePageLoader from "./components/CreativePageLoader";
import NetworkStatusOverlay from "./components/NetworkStatusOverlay";
import SidebarStocks from "./components/SidebarStocks";
import { SidebarWorkspaceProvider } from "./context/SidebarWorkspaceContext";

// ── Creative Candlestick page loader ─────────────────────────────
function SkeletonLoader() {
    return <CreativePageLoader text="Loading Market Workspace" />;
}

// ── Route guards ─────────────────────────────────────────────────
function ProtectedRoute({ children }) {
    const user = localStorage.getItem("user");
    if (!user) return <Navigate to="/login" replace />;
    return children;
}

function BrokerProtectedRoute({ children }) {
    const [status, setStatus] = useState(() => {
        const isConn = localStorage.getItem("upstox_connected") === "true" || Boolean(localStorage.getItem("upstox_access_token"));
        return isConn ? "connected" : "checking";
    });

    React.useEffect(() => {
        let isMounted = true;
        fetch("/api/auth/status")
            .then(res => res.json())
            .then(data => {
                if (!isMounted) return;
                if (data && data.connected) {
                    localStorage.setItem("upstox_connected", "true");
                    if (!localStorage.getItem("user")) {
                        localStorage.setItem("user", "Trader");
                    }
                    setStatus("connected");
                } else {
                    localStorage.removeItem("upstox_connected");
                    localStorage.removeItem("upstox_access_token");
                    setStatus("disconnected");
                }
            })
            .catch(() => {
                if (!isMounted) return;
                const isConn = localStorage.getItem("upstox_connected") === "true" || Boolean(localStorage.getItem("upstox_access_token"));
                setStatus(isConn ? "connected" : "disconnected");
            });
        return () => { isMounted = false; };
    }, []);

    if (status === "checking") {
        return <SkeletonLoader />;
    }

    if (status === "disconnected") {
        return <Navigate to="/brokers" replace />;
    }

    return children;
}

// ── Nav config ───────────────────────────────────────────────────
const NAV_MAIN = [
    { key: "dashboard", label: "Dashboard",      icon: LayoutDashboard, path: "/"           },
    { key: "watchlist", label: "Watchlist",       icon: Star,            path: "/watchlist"  },
    { key: "portfolio", label: "Portfolio",       icon: Briefcase,       path: "/portfolio"  },
    { key: "options",   label: "Options Trading", icon: Activity,        path: "/options"    },
    { key: "settings",  label: "Settings",        icon: SettingsIcon,    path: "/settings"   },
];

const NAV_AI = [
    { key: "lstm",        label: "Quant ML Strategy",     icon: Brain, path: "/lstm",        newTab: false },
    { key: "transformer", label: "Transformer Predictor", icon: Cpu,   path: "/transformer", newTab: false },
];

// ── Sidebar ──────────────────────────────────────────────────────
function Sidebar({ collapsed, setCollapsed }) {
    const { theme, toggleTheme } = useTheme();
    const location = useLocation();
    const activePath = location.pathname;

    const handleLogout = () => {
        Object.keys(localStorage).forEach(key => {
            if (key.startsWith("quant_ml_") || key.startsWith("upstox_")) {
                localStorage.removeItem(key);
            }
        });
        window.location.href = "/brokers";
    };

    // Shared nav link style
    const linkStyle = (isActive) => ({
        display:        "flex",
        alignItems:     "center",
        gap:            collapsed ? 0 : 10,
        justifyContent: collapsed ? "center" : "flex-start",
        padding:        collapsed ? "12px" : "12px 14px",
        borderRadius:   10,
        fontSize:       "0.8125rem",
        fontFamily:     "var(--font-body)",
        fontWeight:     isActive ? 650 : 500,
        textDecoration: "none",
        transition:     "all 0.15s ease",
        background:     isActive ? "var(--accent-blue-muted)" : "transparent",
        color:          isActive ? "var(--accent-blue)"       : "var(--text-secondary)",
        border:         "1px solid transparent",
        boxShadow:      "none",
    });

    return (
        <aside id="app-navigation" className="app-sidebar" data-collapsed={collapsed} style={{
            width:         collapsed ? "var(--sidebar-collapsed)" : "var(--sidebar-width)",
            height:        "100vh",
            flexShrink:    0,
            display:       "flex",
            flexDirection: "column",
            background:    "var(--bg-secondary)",
            borderRight:   "1px solid var(--border-color)",
            transition:    "width 0.25s ease",
            overflow:      "hidden",
        }}>

            {/* ── Brand header ─────────────────────────────── */}
            <div style={{
                height:         "var(--navbar-height)",
                padding:        "0 14px",
                borderBottom:   "1px solid var(--border-color)",
                display:        "flex",
                alignItems:     "center",
                justifyContent: collapsed ? "center" : "space-between",
                flexShrink:     0,
            }}>
                {!collapsed && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {/* Logo mark */}
                        <div style={{
                            width: 30, height: 30, borderRadius: 4,
                            background: "var(--accent-blue-muted)",
                            border: "1px solid var(--accent-blue)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            flexShrink: 0,
                        }}>
                            <TrendingUp size={16} color="var(--accent-blue)" />
                        </div>
                        <div>
                            <div style={{
                                fontSize: "0.875rem", fontWeight: 700,
                                fontFamily: "var(--font-display)",
                                color: "var(--text-primary)", lineHeight: 1.2,
                            }}>
                                Candlesticks
                            </div>
                            <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                                Your market workspace
                            </div>
                        </div>
                    </div>
                )}

                <button
                    aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
                    onClick={() => setCollapsed(!collapsed)}
                    style={{
                        padding: 6, borderRadius: 6, border: "1px solid var(--border-color)",
                        background: "transparent", cursor: "pointer",
                        color: "var(--text-muted)", display: "flex",
                        transition: "all 0.15s ease",
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = "var(--bg-tertiary)"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                >
                    {collapsed ? <Menu size={16} /> : <ChevronLeft size={16} />}
                </button>
            </div>

            {/* ── Navigation ───────────────────────────────── */}
            <nav onClick={(event) => {
                if (event.target.closest("a") && window.matchMedia("(max-width: 760px)").matches) setCollapsed(true);
            }} style={{ flex: 1, padding: "16px 10px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 18 }}>

                {/* Main section */}
                <div>
                    {!collapsed && (
                        <div style={{
                            fontSize: "0.65rem", fontWeight: 700, letterSpacing: "0.08em",
                            textTransform: "uppercase", color: "var(--text-muted)",
                            padding: "0 6px", marginBottom: 8,
                        }}>
                            Main
                        </div>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {NAV_MAIN.map(({ key, label, icon: Icon, path }) => {
                            const isActive = activePath === path;
                            return (
                                <Link key={key} to={path} style={linkStyle(isActive)}
                                    onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = "var(--bg-tertiary)"; }}
                                    onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = "transparent"; }}
                                >
                                    <Icon size={17} style={{ flexShrink: 0 }} />
                                    {!collapsed && <span>{label}</span>}
                                </Link>
                            );
                        })}
                    </div>
                </div>

                {/* AI section */}
                <div>
                    {!collapsed && (
                        <div style={{
                            fontSize: "0.65rem", fontWeight: 700, letterSpacing: "0.08em",
                            textTransform: "uppercase", color: "var(--text-muted)",
                            padding: "0 6px", marginBottom: 8,
                        }}>
                            AI &amp; Models
                        </div>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {NAV_AI.map(({ key, label, icon: Icon, path, newTab }) => {
                            const isActive = activePath === path;
                            const Tag = newTab ? "a" : Link;
                            const extraProps = newTab
                                ? { href: path, target: "_blank", rel: "noopener noreferrer" }
                                : { to: path };
                            return (
                                <Tag key={key} {...extraProps} style={linkStyle(isActive)}
                                    onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = "var(--bg-tertiary)"; }}
                                    onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = "transparent"; }}
                                >
                                    <Icon size={17} style={{ flexShrink: 0 }} />
                                    {!collapsed && <span>{label}</span>}
                                </Tag>
                            );
                        })}
                    </div>
                </div>
                {!collapsed && <SidebarStocks onNavigate={() => {
                    if (window.matchMedia("(max-width: 760px)").matches) setCollapsed(true);
                }} />}
            </nav>

            {/* ── Footer ───────────────────────────────────── */}
            <div style={{
                borderTop:      "1px solid var(--border-color)",
                padding:        "12px 10px",
                display:        "flex",
                alignItems:     "center",
                justifyContent: collapsed ? "center" : "space-between",
                gap:            8,
                flexShrink:     0,
            }}>
                {!collapsed && (
                    <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                        v1.0 • Internal
                    </span>
                )}

                <div style={{ display: "flex", gap: 6 }}>
                    {/* Theme toggle */}
                    <button
                        onClick={toggleTheme}
                        title="Toggle theme"
                        style={{
                            padding: 7, borderRadius: 6,
                            border: "1px solid var(--border-color)",
                            background: "transparent", cursor: "pointer",
                            color: "var(--text-secondary)",
                            display: "flex", transition: "all 0.15s ease",
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = "var(--bg-tertiary)"}
                        onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                    >
                        {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
                    </button>

                    {/* Logout */}
                    <button
                        onClick={handleLogout}
                        title="Logout"
                        style={{
                            padding:      collapsed ? 7 : "7px 10px",
                            borderRadius: 6,
                            border:       "1px solid rgba(255,82,82,0.3)",
                            background:   "transparent",
                            cursor:       "pointer",
                            color:        "var(--accent-down)",
                            display:      "flex", alignItems: "center", gap: 5,
                            fontSize:     "0.75rem", fontWeight: 600,
                            fontFamily:   "var(--font-body)",
                            transition:   "all 0.15s ease",
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = "rgba(255,82,82,0.08)"}
                        onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                    >
                        <LogOut size={14} />
                        {!collapsed && "Disconnect"}
                    </button>
                </div>
            </div>
        </aside>
    );
}

// ── Page title helper ────────────────────────────────────────────
function getPageTitle(pathname) {
    const map = {
        "/":           "Dashboard",
        "/watchlist":  "Watchlist",
        "/portfolio":  "Portfolio",
        "/options":    "Options Trading",
        "/settings":   "Settings",
        "/lstm":       "Quant ML Strategy",
        "/transformer":"Transformer Predictor",
    };
    return map[pathname] || pathname.replace("/", "").replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

// ── App shell ────────────────────────────────────────────────────
function AppShell() {
    const location  = useLocation();
    const [collapsed,    setCollapsed]    = useState(() => window.matchMedia("(max-width: 760px)").matches);
    const [profileOpen,  setProfileOpen]  = useState(false);

    React.useEffect(() => {
        const media = window.matchMedia("(max-width: 760px)");
        const resize = event => setCollapsed(event.matches);
        const escape = event => { if (event.key === "Escape" && media.matches) setCollapsed(true); };
        media.addEventListener("change", resize);
        window.addEventListener("keydown", escape);
        return () => {
            media.removeEventListener("change", resize);
            window.removeEventListener("keydown", escape);
        };
    }, []);

    // Pages that render WITHOUT the sidebar shell
    const STANDALONE_PATHS = ["/login", "/login-success", "/brokers"];
    const isStandalone = STANDALONE_PATHS.includes(location.pathname);

    const user     = localStorage.getItem("user");

    if (isStandalone) {
        return (
            <div style={{ minHeight: "100vh", background: "var(--page-gradient)" }}>
                <NetworkStatusOverlay />
                <Suspense fallback={<SkeletonLoader />}>
                    <Routes>
                        {/* If already logged in, /login goes straight to /brokers */}
                        <Route
                            path="/login"
                            element={user ? <Navigate to="/brokers" replace /> : <Login />}
                        />
                        <Route path="/login-success" element={<LoginSuccess />} />
                        {/* /brokers needs user session but NOT broker token — it IS the connect page */}
                        <Route
                            path="/brokers"
                            element={<ProtectedRoute><BrokersPage /></ProtectedRoute>}
                        />
                        <Route path="*" element={<Navigate to="/login" replace />} />
                    </Routes>
                </Suspense>
            </div>
        );
    }

    return (
        <div style={{
            display: "flex", height: "100vh", overflow: "hidden",
            background: "var(--page-gradient)",
        }}>
            {/* Global Network Health & Disconnect Overlay */}
            <NetworkStatusOverlay />

            {/* Sidebar */}
            {!collapsed && <button className="app-mobile-backdrop" aria-label="Close navigation" onClick={() => setCollapsed(true)} />}
            <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />

            {/* Main area */}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>

                {/* ── Top bar ─────────────────────────────── */}
                <header className="app-topbar" style={{
                    height:        "var(--navbar-height)",
                    flexShrink:    0,
                    borderBottom:  "1px solid var(--border-color)",
                    background:    "var(--bg-secondary)",
                    display:       "flex",
                    alignItems:    "center",
                    justifyContent:"space-between",
                    padding:       "0 24px",
                }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <button className="app-mobile-menu" aria-label="Open navigation" aria-controls="app-navigation" aria-expanded={!collapsed} onClick={() => setCollapsed(false)}><Menu size={19} /></button>
                        <div>
                        <div style={{ fontSize: "0.65rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" }}>
                            Trading Console
                        </div>
                        <div style={{ fontSize: "0.9rem", fontWeight: 700, fontFamily: "var(--font-display)", color: "var(--text-primary)" }}>
                            {getPageTitle(location.pathname)}
                        </div>
                        </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        {/* Live indicator */}
                        <div style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "5px 10px", borderRadius: 3,
                            border: "1px solid var(--border-color)",
                            background: "var(--bg-tertiary)",
                        }}>
                            <Wifi size={12} color="var(--accent-up)" />
                            <span style={{ fontSize: "0.7rem", color: "var(--accent-up)", fontWeight: 600, fontFamily: "var(--font-mono)" }}>
                                MARKET DATA
                            </span>
                        </div>

                        {/* Avatar — opens profile drawer */}
                        <Avatar
                            size={34}
                            onClick={() => setProfileOpen(true)}
                        />
                    </div>
                </header>

                {/* ── Page content ─────────────────────────── */}
                <main className="app-main" style={{ flex: 1, overflowY: "auto", background: "transparent" }}>
                    <Suspense fallback={<SkeletonLoader />}>
                        <Routes>
                            <Route path="/"            element={<ProtectedRoute><BrokerProtectedRoute><Dashboard /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="/watchlist"   element={<ProtectedRoute><BrokerProtectedRoute><Watchlist /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="/portfolio"   element={<ProtectedRoute><BrokerProtectedRoute><Portfolio /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="/settings"    element={<ProtectedRoute><BrokerProtectedRoute><SettingsPage /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="/lstm"        element={<ProtectedRoute><BrokerProtectedRoute><LstmPredictor /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="/transformer" element={<ProtectedRoute><BrokerProtectedRoute><TransformerPredictor /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="/options"     element={<ProtectedRoute><BrokerProtectedRoute><OptionsTrading /></BrokerProtectedRoute></ProtectedRoute>} />
                            <Route path="*"            element={<Navigate to="/" replace />} />
                        </Routes>
                    </Suspense>
                </main>
            </div>

            {/* ── Profile drawer — accessible from top bar avatar ── */}
            <ProfileDrawer
                open={profileOpen}
                onClose={() => setProfileOpen(false)}
            />
        </div>
    );
}

// ── Root ─────────────────────────────────────────────────────────
// ThemeProvider lives in main.jsx only — do NOT add it here again.
// Two ThemeProviders = two separate React contexts = theme changes
// on the login page never reach the main app tree after OAuth redirect.
export default function App() {
    return (
        <SidebarWorkspaceProvider>
            <Router>
                <AppShell />
            </Router>
        </SidebarWorkspaceProvider>
    );
}
