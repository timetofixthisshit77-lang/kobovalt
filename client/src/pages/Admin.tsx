import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  LoaderCircle,
  Save,
  ShieldCheck,
  ShieldX,
  Smartphone,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import type { Plan } from "@shared/vault";
import type { KoboState } from "@/hooks/useKobo";
import { startLogin } from "@/const";
import { toast } from "sonner";
import { ugx } from "@/lib/demo";
export default function Admin({ k }: { k: KoboState }) {
  const isAdmin = k.user?.role === "admin";
  const settings = trpc.vault.adminSettings.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
  });
  const overview = trpc.vault.adminOverview.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
  });
  const mutation = trpc.vault.saveSettings.useMutation();
  const utils = trpc.useUtils();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (settings.data) {
      setPlans(settings.data.plans);
      setName(settings.data.accountName);
      setPhone(settings.data.phone);
    }
  }, [settings.data]);
  if (k.loading)
    return <div className="empty-state">Verifying your access…</div>;
  if (!isAdmin)
    return (
      <div className="empty-state access-state">
        <ShieldX size={38} />
        <h1>Admin access only.</h1>
        <p>
          This area is restricted to authenticated site administrators. Your
          account role is verified by the server.
        </p>
        {!k.user && (
          <button className="button primary" onClick={() => startLogin()}>
            Sign in <ArrowUpRight size={15} />
          </button>
        )}
      </div>
    );
  function update(
    index: number,
    field: "amount" | "payout" | "name" | "enabled",
    value: string | boolean
  ) {
    setPlans(p =>
      p.map((plan, i) =>
        i === index
          ? {
              ...plan,
              [field]:
                field === "amount" || field === "payout"
                  ? Number(value)
                  : value,
            }
          : plan
      )
    );
  }
  async function save() {
    setError("");
    try {
      await mutation.mutateAsync({ plans, accountName: name, phone });
      await utils.vault.catalog.invalidate();
      await settings.refetch();
      toast.success("Platform settings saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save settings.");
    }
  }
  return (
    <>
      <div className="page-eyebrow">
        <span>
          <span className="tiny-square" /> PLATFORM CONTROL
        </span>
        <span className="live-label">
          <ShieldCheck size={14} />
          Admin role verified
        </span>
      </div>
      <div className="page-title">
        <div>
          <h1>A thoughtful platform, by design.</h1>
          <p>
            Manage your terms and payment settings. Processing stays fully
            automated.
          </p>
        </div>
        <button
          className="button primary"
          onClick={save}
          disabled={mutation.isPending || !plans.length}
        >
          {mutation.isPending ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Save size={15} />
          )}
          Save changes
        </button>
      </div>
      <div className="tracking-summary">
        <div>
          <span>Registered users</span>
          <strong>{overview.data?.users ?? 0}</strong>
        </div>
        <div>
          <span>Active vaults</span>
          <strong>{overview.data?.activeVaults ?? 0}</strong>
        </div>
        <div>
          <span>Total locked</span>
          <strong className="emerald">
            {ugx(overview.data?.totalLocked ?? 0)}
          </strong>
        </div>
        <div>
          <span>Completed vaults</span>
          <strong>{overview.data?.completedVaults ?? 0}</strong>
        </div>
      </div>
      {settings.isLoading && (
        <div className="empty-state">Loading platform settings…</div>
      )}
      {settings.error && (
        <div className="error-state">
          Could not load settings.
          <button onClick={() => settings.refetch()}>Retry</button>
        </div>
      )}
      <section className="admin-payment">
        <div>
          <span className="section-kicker">PAYMENT SETTINGS</span>
          <h2>
            <Smartphone size={20} /> Mobile Money recipient
          </h2>
          <p>These details appear only inside the Account Top Up dialog.</p>
        </div>
        <div className="admin-fields">
          <label className="field-label">
            Account name
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={120}
              placeholder="Your account name"
            />
          </label>
          <label className="field-label">
            Phone number
            <input
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="+256700123456"
              type="tel"
            />
          </label>
        </div>
      </section>
      <div className="info-note wide">
        <ShieldCheck size={17} />
        <p>
          <strong>Sandbox processing is active.</strong> Recipient settings do
          not connect a real payment provider. Real payments require a verified
          provider integration and secure credentials. No deposits or payouts
          are reviewed in a queue.
        </p>
      </div>
      <section>
        <div className="section-heading">
          <div>
            <span className="section-kicker">
              EIGHT TERMS. ONE CLEAR SYSTEM.
            </span>
            <h2>Vault term settings</h2>
            <p>
              Amounts are whole UGX. Active vaults keep their original payout
              and duration.
            </p>
          </div>
        </div>
        <div className="admin-plan-grid">
          {plans.map((p, i) => (
            <article className="admin-plan" key={p.days}>
              <div className="admin-plan-top">
                <h3>
                  {p.days} <span>days</span>
                </h3>
                <label className="toggle-label">
                  <input
                    type="checkbox"
                    checked={p.enabled}
                    onChange={e => update(i, "enabled", e.target.checked)}
                  />
                  <span>{p.enabled ? "Visible" : "Hidden"}</span>
                </label>
              </div>
              <label className="field-label">
                Term name
                <input
                  value={p.name}
                  onChange={e => update(i, "name", e.target.value)}
                  maxLength={40}
                />
              </label>
              <label className="field-label">
                Deposit amount (UGX)
                <input
                  type="number"
                  value={p.amount}
                  min="5000"
                  step="1"
                  onChange={e => update(i, "amount", e.target.value)}
                />
              </label>
              <label className="field-label">
                Total maturity payout (UGX)
                <input
                  type="number"
                  value={p.payout}
                  min={p.amount}
                  step="1"
                  onChange={e => update(i, "payout", e.target.value)}
                />
              </label>
            </article>
          ))}
        </div>
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="admin-save-footer">
        <span>
          <Check size={14} /> Changes apply to new vaults only.
        </span>
        <button
          className="button primary"
          onClick={save}
          disabled={mutation.isPending || !plans.length}
        >
          <Save size={15} />
          {mutation.isPending ? "Saving…" : "Save all settings"}
        </button>
      </div>
    </>
  );
}
