import { ArrowUpRight, Check, LockKeyhole } from "lucide-react";
import type { Vault } from "@shared/vault";
import { calculateTracking } from "@shared/vault";
import { money, ugx } from "@/lib/format";

export function Countdown({ ms }: { ms: number }) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const units = [
    Math.floor(total / 86400),
    Math.floor(total / 3600) % 24,
    Math.floor(total / 60) % 60,
    total % 60,
  ];
  return (
    <div
      className="countdown"
      aria-label={`${units[0]} days ${units[1]} hours ${units[2]} minutes ${units[3]} seconds remaining`}
    >
      {units.map((n, i) => (
        <div className="count-unit" key={i}>
          <strong>{String(n).padStart(2, "0")}</strong>
          <span>{["DAYS", "HRS", "MINS", "SECS"][i]}</span>
        </div>
      ))}
    </div>
  );
}
export default function VaultCard({
  vault,
  now,
  compact = false,
}: {
  vault: Vault;
  now: number;
  compact?: boolean;
}) {
  const tracking = calculateTracking(vault, now);
  const completed = vault.status === "completed";
  const progressPercent = tracking.progress * 100;
  return (
    <article className={`vault-card ${compact ? "compact" : ""}`}>
      <div className="vault-card-top">
        <span className="plan-icon">
          <LockKeyhole size={18} />
        </span>
        <div>
          <h3>{vault.name}</h3>
          <p>{vault.days}-day vault</p>
        </div>
        <span className={`status-badge ${completed ? "completed" : ""}`}>
          {completed ? <Check size={11} /> : <span className="live-dot" />}
          {completed ? "Completed" : "Active"}
        </span>
      </div>
      <div className="vault-numbers">
        <div>
          <span>{completed ? "Payout unlocked" : "Live accrued amount"}</span>
          <strong className={completed ? "" : "emerald"}>
            <small>UGX</small>{" "}
            {money(completed ? vault.payout : tracking.accrued, 2)}
          </strong>
        </div>
        <span className="rate-caption">
          <ArrowUpRight size={13} /> {ugx(tracking.dailyRate, 2)} / day
        </span>
      </div>
      {!completed && <Countdown ms={tracking.remainingMs} />}
      <div className="progress-track">
        <span style={{ width: `${progressPercent}%` }} />
      </div>
      <div className="vault-foot">
        <span>
          {completed
            ? "Transferred to payout balance"
            : `${progressPercent.toFixed(1)}% of term complete`}
        </span>
        <strong>
          {ugx(vault.payout)} <small>at maturity</small>
        </strong>
      </div>
      {!compact && (
        <div className="lock-note">
          <LockKeyhole size={12} />
          {completed
            ? "Your payout is available in Account."
            : tracking.remainingMs === 0
              ? "Term ended · payout is being settled automatically"
              : "Locked until countdown ends"}
        </div>
      )}
    </article>
  );
}
