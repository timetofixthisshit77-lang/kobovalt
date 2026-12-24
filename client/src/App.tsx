import { useEffect, lazy, Suspense } from "react";
import { Route, Switch, Link, useLocation } from "wouter";
import {
  ArrowUpRight,
  Home as HomeIcon,
  Layers3,
  Wallet,
  ShieldCheck,
  HelpCircle,
  LogOut,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useState } from "react";
import { ThemeProvider } from "./contexts/ThemeContext";
import ErrorBoundary from "./components/ErrorBoundary";
import NotFound from "./pages/NotFound";
import { useKobo } from "./hooks/useKobo";
import { trpc } from "@/lib/trpc";
import { loginErrorMessage, startLogin } from "./const";
import Home from "./pages/Home";
import ActivePlans from "./pages/ActivePlans";
const Account = lazy(() => import("./pages/Account"));
const Admin = lazy(() => import("./pages/Admin"));

export function VaultMark({ small = false }: { small?: boolean }) {
  return (
    <span className={`vault-mark ${small ? "small" : ""}`}>
      <svg
        width="28"
        height="30"
        viewBox="0 0 28 30"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M14 2 25 8v14l-11 6L3 22V8L14 2Z"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="m9 10 5 5 5-5M14 15v7"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
function KoboApp() {
  const k = useKobo();
  const pendingQueue = trpc.vault.adminMoneyRequests.useQuery(undefined, {
    enabled: k.user?.role === "admin",
    refetchInterval: 15000,
    retry: false,
  });
  const pendingCount = (pendingQueue.data?.pendingDeposits?.length ?? 0) + (pendingQueue.data?.pendingWithdrawals?.length ?? 0);
  const [location] = useLocation();
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const message = loginErrorMessage();
    if (message) toast.error(message);
  }, []);
  const tabs = [
    { path: "/", label: "Home", icon: HomeIcon },
    { path: "/active-plans", label: "Active Plans", icon: Layers3 },
    { path: "/account", label: "Account", icon: Wallet },
    ...(k.user?.role === "admin"
      ? [{ path: "/admin", label: "Admin Control", icon: ShieldCheck }]
      : []),
  ];
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" aria-label="KoboValt Home">
            <VaultMark />
            <span>
              Kobo<span className="brand-accent">Valt</span>
              <small>TIME WELL INVESTED</small>
            </span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {tabs.map(t => (
              <Link
                key={t.path}
                href={t.path}
                className={location === t.path ? "selected" : ""}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <span className="mode-pill">
              <span className="live-dot" />
              {!k.user
                ? "KoboValt"
                : k.mode === "sandbox"
                  ? "Sandbox mode"
                  : "Live account"}
            </span>
            <button
              className="icon-button help-button"
              aria-label="How KoboValt works"
              onClick={() => setHelp(true)}
            >
              <HelpCircle size={19} />
            </button>
            {k.user ? (
              <Link href="/account" className="avatar" title="Your account">
                {(k.user.name ?? "K V")
                  .split(" ")
                  .map(s => s[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
              </Link>
            ) : (
              <button className="button sign-in" onClick={() => startLogin()}>
                Log In <ArrowUpRight size={14} />
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="main-content">
        <Suspense
          fallback={<div className="empty-state">Loading your screen…</div>}
        >
          <Switch>
            <Route path="/">{() => <Home k={k} />}</Route>
            <Route path="/active-plans">{() => <ActivePlans k={k} />}</Route>
            <Route path="/account">{() => <Account k={k} />}</Route>
            <Route path="/admin">{() => <Admin k={k} />}</Route>
            <Route component={NotFound} />
          </Switch>
        </Suspense>
      </main>
      <footer className="page-footer">
        <span>© {new Date().getFullYear()} KoboValt</span>
        <span>
          <ShieldCheck size={13} />
          {!k.user
            ? "Your savings journey starts here"
            : k.mode === "sandbox"
              ? "Sandbox environment · No real funds"
              : "Server-verified term tracking"}
        </span>
        <button onClick={() => setHelp(true)}>
          How it works <ArrowUpRight size={12} />
        </button>
      </footer>
      <nav className="bottom-nav" aria-label="Bottom navigation">
        {tabs.map(t => (
          <Link
            key={t.path}
            href={t.path}
            aria-current={location === t.path ? "page" : undefined}
            className={location === t.path ? "active" : ""}
          >
            <t.icon size={19} strokeWidth={1.7} />
            <span>{t.label}</span>
            {t.label === "Admin Control" && pendingCount > 0 && <b className="nav-pending-badge" aria-label={`${pendingCount} pending requests`}>{pendingCount > 99 ? "99+" : pendingCount}</b>}
            {location === t.path && <i />}
          </Link>
        ))}
      </nav>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="kobo-dialog">
          <DialogHeader>
            <DialogTitle>Small steps. Longer horizons.</DialogTitle>
            <DialogDescription>
              How your KoboValt savings journey works.
            </DialogDescription>
          </DialogHeader>
          <div className="how-steps">
            <p>
              <strong>01 · Add funds in Account</strong>Tap Top Up to open
              Mobile Money payment details. Verified payments credit your
              funding balance automatically.
            </p>
            <p>
              <strong>02 · Choose your term</strong>Choose a short, medium, or
              long-term package. Review the amount and total payout, then lock
              your funds.
            </p>
            <p>
              <strong>03 · Watch your progress</strong>Accrual tracks
              continuously. Funds remain locked for the full term and unlock
              automatically into your payout balance.
            </p>
            <div className="info-note">
              This application currently uses sandbox funds and illustrative
              payouts. No real money is received or sent; returns are not
              guaranteed. A production payment-provider integration is required
              before collecting funds.
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster position="top-right" richColors />
          <KoboApp />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
