import { useState } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Layers3,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";
import type { Plan } from "@shared/vault";
import type { KoboState } from "@/hooks/useKobo";
import { money, ugx } from "@/lib/demo";
import VaultCard from "@/components/VaultCard";
import { LockDialog } from "@/components/VaultDialogs";

export default function Home({ k }: { k: KoboState }) {
  const [filter, setFilter] = useState("all");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [, navigate] = useLocation();
  if (!k.user) {
    return (
      <section className="home-hero auth-prompt">
        <div>
          <span className="section-kicker">WELCOME TO KOBOVALT</span>
          <h1>Give your goals<br /><span>a place to grow.</span></h1>
          <p>Sign in to view your account and manage your savings vaults, or create an account to get started.</p>
          <div className="hero-actions">
            <Link href="/account?auth=login" className="button primary">Sign in <ArrowRight size={15} /></Link>
            <Link href="/account?auth=signup" className="button secondary">Create account <ArrowUpRight size={15} /></Link>
          </div>
        </div>
      </section>
    );
  }
  const visible = k.plans.filter(p => filter === "all" || p.tier === filter);
  const active = k.data?.vaults.filter(v => v.status === "active") ?? [];
  const days = [...new Set(k.plans.map(p => p.days))].sort((a, b) => a - b);
  function choose(p: Plan) {
    if (!k.user) navigate("/account?auth=login");
    else setPlan(p);
  }
  return (
    <>
      <div className="page-eyebrow">
        <span>
          <span className="tiny-square" />
          YOUR SAVINGS, WITH INTENTION
        </span>
        <span className="date-label">
          {new Date(k.now).toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </span>
      </div>
      <section className="home-hero">
        <div>
          <h1>
            Give your money
            <br />
            <span>a little time.</span>
          </h1>
          <p>
            Big goals start with a simple plan. Choose your term,
            <br className="desktop-break" /> lock your savings, and watch your
            tomorrow take shape.
          </p>
        </div>
        <div className="hero-note">
          <span className="hero-note-icon">
            <ShieldCheck size={22} />
          </span>
          <div>
            <strong>Your term. Your pace.</strong>
            <p>
              {k.plans.length} flexible packages
              {days.length > 0
                ? `, from ${days[0]} to ${days[days.length - 1]} days.`
                : "."}
            </p>
            <span>
              <span className="live-dot" />
              Automated term tracking
            </span>
          </div>
        </div>
      </section>
      <div className="demo-banner">
        <Sparkles size={14} />
        <span>
          {k.isDemo
            ? "You’re viewing illustrative sample tracking. Sign up or log in to activate a vault."
            : k.mode === "sandbox"
              ? "Sandbox environment. Try the full savings flow without sending real money."
              : "Your account is connected to verified payment processing."}
        </span>
        {!k.user && (
          <Link href="/account?auth=signup">
            Create your account <ArrowUpRight size={12} />
          </Link>
        )}
      </div>
      <section className="portfolio-stats" aria-label="Portfolio overview">
        <article>
          <div className="stat-top">
            <span>Top-up balance</span>
            <Wallet size={16} />
          </div>
          <strong>
            <small>UGX</small> {money(k.data?.wallet.fundingBalance ?? 0)}
          </strong>
          <Link href="/account">
            Ready for your next vault <ArrowUpRight size={12} />
          </Link>
        </article>
        <article>
          <div className="stat-top">
            <span>Total locked</span>
            <LockKeyhole size={16} />
          </div>
          <strong>
            <small>UGX</small> {money(k.data?.wallet.totalLocked ?? 0)}
          </strong>
          <span className="stat-caption">
            <span className="live-dot" />
            {active.length} active vaults{k.isDemo ? " · sample" : ""}
          </span>
        </article>
        <article>
          <div className="stat-top">
            <span>Total unlocked</span>
            <TrendingUp size={16} />
          </div>
          <strong className="emerald">
            <small>UGX</small> {money(k.data?.wallet.totalUnlocked ?? 0)}
          </strong>
          <span className="stat-caption">Good things come with time</span>
        </article>
        <article className="stat-gold">
          <div className="stat-top">
            <span>Payout balance</span>
            <Sparkles size={16} />
          </div>
          <strong>
            <small>UGX</small> {money(k.data?.wallet.payoutBalance ?? 0)}
          </strong>
          <Link href="/account">
            Available to withdraw <ArrowUpRight size={12} />
          </Link>
        </article>
      </section>
      <section className="catalog-section">
        <div className="section-heading">
          <div>
            <span className="section-kicker">BUILT AROUND YOUR GOALS</span>
            <h2>
              Find your perfect term
              <span className="number-tag" data-testid="catalog-count">
                {String(k.plans.length).padStart(2, "0")}
              </span>
            </h2>
            <p>
              {days.length ? `${days.join(", ")} days. ` : ""}Short, medium, and
              long-term packages, at your pace.
            </p>
          </div>
          <div className="filter-group" aria-label="Filter terms">
            {[
              ["all", "All terms"],
              ["short", "Short Term"],
              ["medium", "Medium Term"],
              ["long", "Long Term"],
            ].map(([key, label]) => (
              <button
                key={key}
                className={filter === key ? "active" : ""}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {k.catalogError && (
          <p className="form-error" role="alert">
            Could not refresh packages. Please reload before activating a vault.
          </p>
        )}
        <div className="plan-grid">
          {visible.map((p, i) => (
            <article
              key={p.id}
              data-testid={`home-package-${p.id}`}
              className={`plan-card ${p.days === 90 ? "featured" : ""} ${p.tier === "long" ? "long-term" : ""}`}
              style={{ animationDelay: `${i * 25}ms` }}
            >
              <div className="plan-card-header">
                <span className="plan-icon">
                  <LockKeyhole size={19} strokeWidth={1.5} />
                </span>
                <span className={`term-chip ${p.days === 90 ? "popular" : ""}`}>
                  {p.tier === "short"
                    ? "SHORT TERM"
                    : p.tier === "medium"
                      ? "MEDIUM TERM"
                      : "LONG TERM"}
                </span>
              </div>
              <div className="term-title">
                <strong>{p.days}</strong>
                <span>days</span>
              </div>
              <h3>{p.name}</h3>
              <p className="plan-description">{p.tagline}</p>
              <div className="plan-amount">
                <span>Amount to lock</span>
                <strong>{ugx(p.amount)}</strong>
              </div>
              <div className="plan-interest">
                <strong>{p.interestRate.toFixed(2)}% interest</strong>
                <span>FULL TERM · NOT APR</span>
              </div>
              <div className="plan-payout">
                <span>Total maturity payout</span>
                <strong>
                  {ugx(p.payout)} <ArrowUpRight size={13} />
                </strong>
              </div>
              <div className="plan-daily">
                <Clock3 size={12} />
                <span>{ugx(p.payout / p.days, 2)} / day accrual</span>
              </div>
              <button
                className={`button ${p.days === 90 ? "primary" : "plan-button"}`}
                disabled={k.loading || !!k.catalogError}
                onClick={() => choose(p)}
              >
                Lock now <ArrowRight size={15} />
              </button>
              <div className="plan-auto">
                <Zap size={10} />
                Automatic maturity unlock
              </div>
            </article>
          ))}
        </div>
        {!visible.length && (
          <div className="empty-state">
            <Layers3 />
            <h3>No packages in this range</h3>
            <p>Choose All terms, or check back after the catalog is updated.</p>
            <button
              className="button secondary"
              onClick={() => setFilter("all")}
            >
              Show all packages
            </button>
          </div>
        )}
        <div className="catalog-note">
          <ShieldCheck size={13} />
          <span>
            Interest is for the full lock term. Accrual includes the total
            payout. Funds stay locked until maturity.{" "}
            {k.mode === "sandbox" &&
              "All rates and payouts are sandbox examples, not guaranteed returns."}
          </span>
        </div>
      </section>
      <section className="home-active">
        <div className="section-heading">
          <div>
            <span className="section-kicker">YOUR MONEY, IN MOTION</span>
            <h2>Growing quietly.</h2>
          </div>
          <Link href="/active-plans" className="text-link">
            View active plans <ChevronRight size={15} />
          </Link>
        </div>
        <div className="active-preview">
          {active.length ? (
            active
              .slice(0, 2)
              .map(v => <VaultCard key={v.id} vault={v} now={k.now} compact />)
          ) : (
            <div className="empty-inline">
              <LockKeyhole size={20} />
              <div>
                <strong>Your next chapter starts with a vault.</strong>
                <p>Choose a term above and start tracking your progress.</p>
              </div>
            </div>
          )}
        </div>
      </section>
      <LockDialog plan={plan} k={k} close={() => setPlan(null)} />
    </>
  );
}
