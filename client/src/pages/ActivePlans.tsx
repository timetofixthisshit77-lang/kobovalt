import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Layers3, LockKeyhole, RefreshCw } from "lucide-react";
import type { KoboState } from "@/hooks/useKobo";
import VaultCard from "@/components/VaultCard";
import { ugx } from "@/lib/format";
export default function ActivePlans({ k }: { k: KoboState }) {
  const [filter, setFilter] = useState("all");
  if (!k.loading && !k.user)
    return (
      <div className="empty-state">
        <Layers3 size={30} />
        <h3>Sign in to see your vaults.</h3>
        <Link className="button primary" href="/account?auth=login">
          Sign in <ArrowRight size={15} />
        </Link>
      </div>
    );
  const vaults = k.data?.vaults ?? [];
  const active = vaults.filter(v => v.status === "active");
  const completed = vaults.filter(v => v.status === "completed");
  const visible = vaults.filter(v => filter === "all" || v.status === filter);
  return (
    <>
      <div className="page-eyebrow">
        <span>
          <span className="tiny-square" /> YOUR VAULT PORTFOLIO
        </span>
        <span className="live-label">
          <span className="live-dot" /> Live, every second
        </span>
      </div>
      <div className="page-title">
        <div>
          <h1>Time is on your side.</h1>
          <p>
            Your progress, in real time. Every second brings your goals a little
            closer.
          </p>
        </div>
        <Link className="button secondary" href="/">
          Explore terms <ArrowRight size={15} />
        </Link>
      </div>
      <div className="tracking-summary">
        <div>
          <span>Active plans</span>
          <strong>{active.length.toString().padStart(2, "0")}</strong>
        </div>
        <div>
          <span>Completed plans</span>
          <strong>{completed.length.toString().padStart(2, "0")}</strong>
        </div>
        <div>
          <span>Total expected active payout</span>
          <strong className="emerald">
            {ugx(active.reduce((sum, v) => sum + v.payout, 0))}
          </strong>
        </div>
      </div>
      {k.loadingAccount && (
        <div className="empty-state">Loading your vaults…</div>
      )}
      {k.accountError && (
        <div className="error-state">
          Could not load your account.
          <button className="button secondary" onClick={() => k.retry()}>
            Retry <RefreshCw size={14} />
          </button>
        </div>
      )}
      <div className="section-heading">
        <h2>
          Your vaults{" "}
          <span className="number-tag">
            {vaults.length.toString().padStart(2, "0")}
          </span>
        </h2>
        <div className="filter-group">
          {[
            ["all", "All plans"],
            ["active", `Active (${active.length})`],
            ["completed", `Completed (${completed.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={filter === key ? "active" : ""}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="vault-grid">
        {visible.map(v => (
          <VaultCard key={v.id} vault={v} now={k.now} />
        ))}
      </div>
      {!visible.length && !k.loadingAccount && (
        <div className="empty-state">
          <Layers3 size={30} />
          <h3>
            {filter === "completed"
              ? "Good things are still growing."
              : "Your first vault is waiting."}
          </h3>
          <p>
            {filter === "completed"
              ? "Your completed terms will appear here when they mature."
              : "Choose a term, lock your funds, and follow your progress here."}
          </p>
          <Link className="button primary" href="/">
            Find a term <ArrowRight size={15} />
          </Link>
        </div>
      )}
      <div className="info-note wide">
        <LockKeyhole size={17} />
        <p>
          Live accrual is an informational tracker, not an available balance.
          The full payout becomes available only when the term ends and the
          server settles your vault. Completed payouts cannot be reinvested.
        </p>
      </div>
    </>
  );
}
