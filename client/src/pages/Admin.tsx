import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  CircleDot,
  LoaderCircle,
  Plus,
  Save,
  ShieldCheck,
  ShieldX,
  Smartphone,
} from "lucide-react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { calculatePayout, type Plan } from "@shared/vault";
import type { KoboState } from "@/hooks/useKobo";
import PackageEditor, { getPackageErrors } from "@/components/PackageEditor";
import { toast } from "sonner";
import { ugx } from "@/lib/demo";

type SettingsDraft = {
  plans: Plan[];
  accountName: string;
  phone: string;
};

function snapshotSettings(settings: SettingsDraft): SettingsDraft {
  return {
    plans: settings.plans.map(plan => ({
      ...plan,
      payout: calculatePayout(plan.amount, plan.interestRate),
    })),
    accountName: settings.accountName,
    phone: settings.phone,
  };
}

function countChanges(draft: SettingsDraft, baseline: SettingsDraft | null) {
  if (!baseline) return 0;
  const original = new Map(baseline.plans.map(plan => [plan.id, plan]));
  const current = new Map(draft.plans.map(plan => [plan.id, plan]));
  const ids = new Set([...original.keys(), ...current.keys()]);
  let count = 0;
  for (const id of ids) {
    if (JSON.stringify(original.get(id)) !== JSON.stringify(current.get(id)))
      count += 1;
  }
  if (draft.accountName !== baseline.accountName) count += 1;
  if (draft.phone !== baseline.phone) count += 1;
  return count;
}

function validateSettings(draft: SettingsDraft | null): string[] {
  if (!draft) return ["Load platform settings before saving."];
  const messages: string[] = [];
  if (
    draft.plans.some(plan => Object.keys(getPackageErrors(plan)).length > 0)
  ) {
    messages.push("Check the highlighted package fields before saving.");
  }
  if (new Set(draft.plans.map(plan => plan.id)).size !== draft.plans.length) {
    messages.push(
      "Every package must have a unique ID; durations may be repeated."
    );
  }
  if (draft.plans.length > 100)
    messages.push("Keep the catalog to 100 packages or fewer.");
  if (!draft.accountName.trim() || draft.accountName.length > 120) {
    messages.push("Enter a Mobile Money account name of 1–120 characters.");
  }
  const phone = draft.phone.trim();
  if (phone.length < 7 || phone.length > 32 || !/^\+?[0-9 ()-]+$/.test(phone)) {
    messages.push(
      "Enter a valid Mobile Money phone number, for example +256700123456."
    );
  }
  return messages;
}

export default function Admin({ k }: { k: KoboState }) {
  const isAdmin = Boolean(k.user) && k.user?.role === "admin";
  const settings = trpc.vault.adminSettings.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  const overview = trpc.vault.adminOverview.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  const mutation = trpc.vault.saveSettings.useMutation();
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [baseline, setBaseline] = useState<SettingsDraft | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const appliedSettingsAt = useRef(-1);
  const changedCount = draft ? countChanges(draft, baseline) : 0;
  const dirty = changedCount > 0;
  const validationMessages = validateSettings(draft);
  const pending = saving || mutation.isPending;
  const saveDisabled = pending || validationMessages.length > 0;

  useEffect(() => {
    // A refreshed query may update a clean editor, never an unsaved draft.
    if (
      !settings.data ||
      dirty ||
      saving ||
      settings.dataUpdatedAt <= appliedSettingsAt.current
    )
      return;
    const next = snapshotSettings(settings.data);
    appliedSettingsAt.current = settings.dataUpdatedAt;
    setDraft(next);
    setBaseline(next);
  }, [settings.data, settings.dataUpdatedAt, dirty, saving]);

  useEffect(() => {
    if (isAdmin) return;
    // Do not retain another administrator's settings across a sign-out.
    setDraft(null);
    setBaseline(null);
    setError("");
    setSaved(false);
    appliedSettingsAt.current = -1;
  }, [isAdmin, k.user?.id]);

  function editDraft(update: (current: SettingsDraft) => SettingsDraft) {
    if (pending) return;
    setSaved(false);
    setError("");
    setDraft(current => (current ? update(current) : current));
  }

  function addPackage() {
    const amount = 10000;
    const interestRate = 3;
    const plan: Plan = {
      id: crypto.randomUUID(),
      name: "New package",
      tagline: "Start small. Build steadily.",
      tier: "short",
      days: 14,
      amount,
      interestRate,
      payout: calculatePayout(amount, interestRate),
      enabled: true,
    };
    editDraft(current => ({ ...current, plans: [...current.plans, plan] }));
  }

  async function save() {
    if (!isAdmin || !draft || pending || validateSettings(draft).length > 0)
      return;
    const payload: SettingsDraft = {
      plans: draft.plans.map(plan => ({
        ...plan,
        name: plan.name.trim(),
        tagline: plan.tagline.trim(),
        payout: calculatePayout(plan.amount, plan.interestRate),
      })),
      accountName: draft.accountName.trim(),
      phone: draft.phone.trim(),
    };
    setError("");
    setSaving(true);
    try {
      // Send the entire array, including an intentionally empty catalog.
      // The server independently derives and persists each package's payout.
      await mutation.mutateAsync(payload);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save settings."
      );
      setSaving(false);
      return;
    }

    setDraft(payload);
    setBaseline(payload);
    appliedSettingsAt.current = settings.dataUpdatedAt;
    setSaved(true);
    toast.success("Platform settings saved.");
    try {
      await Promise.all([
        utils.vault.catalog.invalidate(),
        utils.vault.paymentDetails.invalidate(),
      ]);
      const refreshed = await settings.refetch();
      if (refreshed.error || !refreshed.data)
        throw new Error("Settings refresh failed.");
      const persisted = snapshotSettings(refreshed.data);
      appliedSettingsAt.current = refreshed.dataUpdatedAt;
      setDraft(persisted);
      setBaseline(persisted);
    } catch {
      // A committed write is still successful if a subsequent read fails.
      toast.info(
        "Settings were saved. Refresh the page to reload the latest catalog."
      );
    } finally {
      setSaving(false);
    }
  }

  if (k.loading)
    return <div className="empty-state">Verifying your access…</div>;
  if (!isAdmin) {
    return (
      <div className="empty-state access-state">
        <ShieldX size={38} />
        <h1>Admin access only.</h1>
        <p>
          {k.user
            ? "You are signed in, but your account does not have the administrator role. Contact the site administrator if you need access."
            : "Sign in to your account to continue. This area is restricted to authenticated site administrators."}{" "}
          Your account role is verified by the server.
        </p>
        {!k.user && (
          <Link className="button primary" href="/account?auth=login">
            Sign in <ArrowUpRight size={15} />
          </Link>
        )}
        {k.user && (
          <Link className="button secondary" href="/account">
            Return to account
          </Link>
        )}
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="page-eyebrow">
        <span>
          <span className="tiny-square" /> PLATFORM CONTROL
        </span>
        <span className="live-label">
          <ShieldCheck size={14} /> Admin role verified
        </span>
      </div>
      <div className="page-title">
        <div>
          <h1>A thoughtful platform, by design.</h1>
          <p>
            Manage your packages and payment settings. Processing stays fully
            automated.
          </p>
          <p className="admin-identity">
            Signed in as{" "}
            <strong>{k.user?.email || "your administrator account"}</strong>
          </p>
        </div>
        {draft && (
          <button
            type="submit"
            className="button primary"
            data-testid="admin-save-settings"
            disabled={saveDisabled}
          >
            {pending ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <Save size={15} />
            )}
            {pending ? "Saving…" : "Save all settings"}
          </button>
        )}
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
      {overview.error && (
        <p className="form-error" role="alert">
          Platform overview is temporarily unavailable.
        </p>
      )}
      {settings.isLoading && (
        <div className="empty-state">Loading platform settings…</div>
      )}
      {settings.error && (
        <div className="error-state" role="alert">
          Could not load settings.
          <button
            type="button"
            className="button secondary"
            onClick={() => void settings.refetch()}
          >
            Retry
          </button>
        </div>
      )}

      {draft && (
        <>
          <section className="admin-payment">
            <div>
              <span className="section-kicker">PAYMENT SETTINGS</span>
              <h2>
                <Smartphone size={20} /> Mobile Money recipient
              </h2>
              <p>These details appear only inside the Account Top Up dialog.</p>
            </div>
            <div className="admin-fields">
              <label className="field-label" htmlFor="admin-account-name">
                Account name
                <input
                  id="admin-account-name"
                  data-testid="admin-account-name"
                  value={draft.accountName}
                  disabled={pending}
                  required
                  maxLength={120}
                  placeholder="Your account name"
                  aria-invalid={
                    !draft.accountName.trim() || draft.accountName.length > 120
                  }
                  onChange={event =>
                    editDraft(current => ({
                      ...current,
                      accountName: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="field-label" htmlFor="admin-phone">
                Phone number
                <input
                  id="admin-phone"
                  data-testid="admin-phone"
                  value={draft.phone}
                  disabled={pending}
                  required
                  maxLength={32}
                  placeholder="+256700123456"
                  type="tel"
                  onChange={event =>
                    editDraft(current => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
          </section>
          <div className="info-note wide">
            <ShieldCheck size={17} />
            <p>
              <strong>Sandbox processing is active.</strong> Recipient settings
              do not connect a real payment provider. Real payments require a
              verified provider integration and secure credentials. No deposits
              or payouts are reviewed in a queue.
            </p>
          </div>

          <section className="admin-package-section">
            <div className="section-heading admin-editor-heading">
              <div>
                <span className="section-kicker">
                  YOUR CATALOG. YOUR TERMS.
                </span>
                <h2>
                  Vault package settings{" "}
                  <span className="number-tag">{draft.plans.length}</span>
                </h2>
                <p>
                  Create, edit, hide, or delete packages. Amounts are whole UGX;
                  existing vaults retain their original payout and duration.
                  Nothing is published until you save.
                </p>
              </div>
              <button
                type="button"
                className="button secondary"
                data-testid="admin-add-package"
                disabled={pending}
                onClick={addPackage}
              >
                <Plus size={16} /> Add package
              </button>
            </div>
            <div
              className="admin-edit-status"
              role="status"
              data-testid="admin-settings-status"
            >
              <span>
                {draft.plans.length} packages ·{" "}
                {draft.plans.filter(plan => plan.enabled).length} active
              </span>
              <span>
                {pending ? (
                  <LoaderCircle className="spin" size={14} />
                ) : dirty ? (
                  <CircleDot size={14} />
                ) : (
                  <Check size={14} />
                )}
                {pending
                  ? "Saving all settings…"
                  : dirty
                    ? `${changedCount} unsaved ${changedCount === 1 ? "change" : "changes"}`
                    : saved
                      ? "All settings saved."
                      : "No unsaved changes."}
              </span>
            </div>
            {draft.plans.length === 0 ? (
              <div className="empty-state" data-testid="admin-empty-packages">
                <h3>No packages in this catalog.</h3>
                <p>
                  Add a package to offer a new vault term, or save this empty
                  catalog to hide all packages. Existing vaults remain
                  unaffected.
                </p>
              </div>
            ) : (
              <div className="admin-plan-grid package-editor-grid">
                {draft.plans.map(plan => (
                  <PackageEditor
                    key={plan.id}
                    plan={plan}
                    disabled={pending}
                    isNew={
                      !baseline?.plans.some(original => original.id === plan.id)
                    }
                    onChange={updated =>
                      editDraft(current => ({
                        ...current,
                        plans: current.plans.map(existing =>
                          existing.id === plan.id ? updated : existing
                        ),
                      }))
                    }
                    onDelete={() =>
                      editDraft(current => ({
                        ...current,
                        plans: current.plans.filter(
                          existing => existing.id !== plan.id
                        ),
                      }))
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {validationMessages.length > 0 && (
            <div
              className="form-error"
              role="alert"
              data-testid="admin-validation-errors"
            >
              {validationMessages.map(message => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}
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
              type="submit"
              className="button primary"
              data-testid="admin-save-settings-footer"
              disabled={saveDisabled}
            >
              {pending ? (
                <LoaderCircle className="spin" size={15} />
              ) : (
                <Save size={15} />
              )}
              {pending ? "Saving…" : "Save all settings"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
