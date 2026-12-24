import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  LogOut,
  Plus,
  ShieldCheck,
  Smartphone,
  Wallet,
} from "lucide-react";
import { MIN_WITHDRAWAL } from "@shared/vault";
import type { KoboState } from "@/hooks/useKobo";
import { ugx } from "@/lib/format";
import { MoneyDialog } from "@/components/VaultDialogs";
import { startLogin } from "@/const";
import AccountAuth from "@/components/AccountAuth";
import ChangePassword from "@/components/ChangePassword";
export default function Account({ k }: { k: KoboState }) {
  const [dialog, setDialog] = useState<"topup" | "withdrawal" | null>(null);
  const wallet = k.data?.wallet;
  const activity = [...(k.data?.transactions ?? [])].sort(
    (a, b) => b.createdAt - a.createdAt
  );
  const labels = {
    topup: "Wallet top-up",
    lock: "Vault activated",
    maturity: "Maturity payout",
    withdrawal: "Payout withdrawal",
  };
  function historyStatus(type: string, status: string) {
    const normalized = status.toLowerCase();
    if (normalized.includes("reject")) return "Rejected";
    if (normalized.includes("pending")) return "Pending";
    if (normalized.includes("approv")) return "Approved";
    if (["paid", "completed", "complete", "matured", "credited"].some(x => normalized.includes(x))) return "Completed";
    if (type === "lock") return "Completed";
    return status.charAt(0).toUpperCase() + status.slice(1);
  }
  if (k.loading)
    return <div className="empty-state">Loading your account…</div>;
  if (!k.user) return <AccountAuth k={k} />;
  return (
    <>
      <div className="page-eyebrow">
        <span>
          <span className="tiny-square" /> YOUR PERSONAL SPACE
        </span>
        <span className="live-label">
          <ShieldCheck size={14} /> Mobile Money requests reviewed manually
        </span>
      </div>
      <div className="page-title">
        <div>
          <h1>A clear view of your money.</h1>
          <p>
            Manage your balance, request a deposit, and enjoy what time has
            unlocked.
          </p>
        </div>
        <button className="button secondary" onClick={() => k.logout()}>
          Sign out <LogOut size={14} />
        </button>
      </div>
      <div className="account-profile">
        <span className="avatar">{k.user.name?.[0] ?? "K"}</span>
        <div>
          <strong>{k.user.name ?? "Your account"}</strong>
          <p>{k.user.email ?? "Connected with secure account login"}</p>
        </div>
        <span className="small-tag">
          {k.user.role === "admin" ? "ADMIN" : "MEMBER"}
        </span>
      </div>
      <div className="account-security">
        <ChangePassword />
      </div>
      {k.accountError && (
        <div className="error-state">
          Account unavailable.{" "}
          <button onClick={() => k.retry()}>Try again</button>
        </div>
      )}
      <div className="wallet-grid">
        <article className="funding-card">
          <div className="wallet-card-head">
            <span>
              <Wallet size={17} /> Top-up balance
            </span>
            <span className="small-tag">UGX</span>
          </div>
          <strong>{ugx(wallet?.fundingBalance ?? 0)}</strong>
          <p>
            Funds are added only after an administrator approves your deposit
            request.
          </p>
          <button
            className="button primary"
            disabled={k.loadingAccount}
            onClick={() => setDialog("topup")}
          >
            <Plus size={16} /> Top up <ArrowUpRight size={16} />
          </button>
        </article>
        <article className="payout-card">
          <div className="wallet-card-head">
            <span>
              <CheckCircle2 size={17} /> Withdrawable payout balance
            </span>
            <span className="small-tag">UNLOCKED</span>
          </div>
          <strong>{ugx(wallet?.payoutBalance ?? 0)}</strong>
          <p>Only matured vault payouts. Yours to request.</p>
          <button
            className="button gold-button"
            disabled={(wallet?.payoutBalance ?? 0) < MIN_WITHDRAWAL}
            onClick={() => setDialog("withdrawal")}
          >
            <ArrowUpRight size={16} /> Withdraw payout
          </button>
        </article>
      </div>
      <div className="account-totals">
        <div>
          <span>Total locked</span>
          <strong>{ugx(wallet?.totalLocked ?? 0)}</strong>
        </div>
        <div>
          <span>Total unlocked</span>
          <strong className="emerald">{ugx(wallet?.totalUnlocked ?? 0)}</strong>
        </div>
        <div>
          <span>Active vaults</span>
          <strong>
            {k.data?.vaults.filter(v => v.status === "active").length ?? 0}
          </strong>
        </div>
      </div>
      <div className="section-heading">
        <div>
          <span className="section-kicker">EVERY STEP, IN ONE PLACE</span>
          <h2>Recent activity</h2>
        </div>
        <span className="small-tag">{activity.length} TRANSACTIONS</span>
      </div>
      <div className="activity-table">
        <div className="activity-table-head">
          <span>Transaction</span>
          <span>Date</span>
          <span>Status</span>
          <span>Amount</span>
        </div>
        {activity.slice(0, 20).map(t => (
          <div className="activity-row" key={t.id}>
            <div className="activity-name">
              <span
                className={`activity-icon ${t.type === "lock" || t.type === "withdrawal" ? "outgoing" : ""}`}
              >
                {t.type === "lock" || t.type === "withdrawal" ? (
                  <ArrowUpRight size={17} />
                ) : (
                  <ArrowDownLeft size={17} />
                )}
              </span>
              <div>
                <strong>{labels[t.type]}</strong>
                <small>{historyStatus(t.type, t.status)}</small>
              </div>
            </div>
            <span className="activity-date">
              {new Date(t.createdAt).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
            <span className={`transaction-status status-${historyStatus(t.type, t.status).toLowerCase()}`}>{historyStatus(t.type, t.status)}</span>
            <strong
              className={`activity-amount ${t.type === "topup" || t.type === "maturity" ? "emerald" : ""}`}
            >
              {t.type === "topup" || t.type === "maturity" ? "+" : "−"}
              {ugx(t.amount)}
            </strong>
          </div>
        ))}
        {!activity.length && (
          <div className="empty-state">
            <CreditCard size={25} />
            <h3>Your story starts here.</h3>
            <p>Submit a deposit request to begin.</p>
          </div>
        )}
      </div>
      <div className="info-note wide">
        <Smartphone size={17} />
        <p>
          Deposit requests remain pending until reviewed and approved by an
          administrator; submitting does not credit your balance. Withdrawal
          requests await manual review and payout; no transfer occurs on
          submission. Minimum withdrawal: {ugx(MIN_WITHDRAWAL)}.
        </p>
      </div>
      <MoneyDialog kind={dialog} k={k} close={() => setDialog(null)} />
    </>
  );
}
