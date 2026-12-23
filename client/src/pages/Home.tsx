import { useState } from "react";
import { Link } from "wouter";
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
import { startLogin } from "@/const";

const labels: Record<number, string> = {
  28: "A little head start",
  45: "Build your rhythm",
  60: "A stronger foundation",
  90: "Keep the momentum",
  120: "Think a little bigger",
  180: "A wider horizon",
  270: "Go the distance",
  365: "A year of possibility",
};
export default function Home({ k }: { k: KoboState }) {
  const [filter, setFilter] = useState("all");
  const [plan, setPlan] = useState<Plan | null>(null);
  const visible = k.plans.filter(
    p =>
      filter === "all" ||
      (filter === "short" && p.days <= 60) ||
      (filter === "medium" && p.days > 60 && p.days <= 180) ||
      (filter === "long" && p.days > 180)
  );
  const active = k.data?.vaults.filter(v => v.status === "active") ?? [];
  return (
    <>
      <div className="page-eyebrow">
        <span>
          <span className="tiny-square" /> YOUR SAVINGS, WITH INTENTION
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
            <p>8 flexible terms, from 28 to 365 days.</p>
            <span>
              <span className="live-dot" /> Automated term tracking
            </span>
          </div>
        </div>
      </section>
      <div className="demo-banner">
        <Sparkles size={14} />
        <span>
          {k.isDemo
            ? "You’re exploring a sample portfolio. All balances and payouts are illustrative."
            : k.mode === "sandbox"
              ? "Sandbox environment. Try the full savings flow without sending real money."
              : "Your account is connected to verified payment processing."}
        </span>
        {k.user ? (
          <button onClick={() => k.setDemoOverride(!k.demoOverride)}>
            {k.isDemo ? "Use my account" : "Explore demo"}
            <ArrowUpRight size={12} />
          </button>
        ) : (
          <button onClick={() => startLogin()}>
            Create your account <ArrowUpRight size={12} />
          </button>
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
            {active.length} active {active.length === 1 ? "vault" : "vaults"}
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
              Find your perfect term<span className="number-tag">08</span>
            </h2>
            <p>
              28, 45, 60, 90, 120, 180, 270 & 365 days. A little patience, a lot
              of possibility.
            </p>
          </div>
          <div className="filter-group" aria-label="Filter terms">
            {[
              ["all", "All terms"],
              ["short", "Short"],
              ["medium", "Mid-term"],
              ["long", "Long-term"],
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
        <div className="plan-grid">
          {visible.map((p, i) => (
            <article
              key={p.days}
              className={`plan-card ${p.days === 90 ? "featured" : ""} ${p.days >= 270 ? "long-term" : ""}`}
              style={{ animationDelay: `${i * 30}ms` }}
            >
              <div className="plan-card-header">
                <span className="plan-icon">
                  <LockKeyhole size={19} strokeWidth={1.5} />
                </span>
                <span className={`term-chip ${p.days === 90 ? "popular" : ""}`}>
                  {p.days === 90 ? (
                    <>
                      <Sparkles size={10} /> POPULAR
                    </>
                  ) : p.days === 365 ? (
                    "THE LONG GAME"
                  ) : p.days <= 60 ? (
                    "SHORT TERM"
                  ) : p.days <= 180 ? (
                    "MID TERM"
                  ) : (
                    "LONG TERM"
                  )}
                </span>
              </div>
              <div className="term-title">
                <strong>{p.days}</strong>
                <span>days</span>
              </div>
              <h3>{p.name}</h3>
              <p className="plan-description">{labels[p.days]}</p>
              <div className="plan-amount">
                <span>Amount to lock</span>
                <strong>{ugx(p.amount)}</strong>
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
                onClick={() => setPlan(p)}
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
            <h3>No terms available in this range</h3>
            <p>Try All terms, or check back after the catalog is updated.</p>
            <button
              className="button secondary"
              onClick={() => setFilter("all")}
            >
              Show all terms
            </button>
          </div>
        )}
        <div className="catalog-note">
          <ShieldCheck size={13} />
          <span>
            Accrual is tracked continuously. Funds remain locked for the full
            term.{" "}
            {k.mode === "sandbox" &&
              "Payouts shown are sandbox examples, not guaranteed returns."}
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
