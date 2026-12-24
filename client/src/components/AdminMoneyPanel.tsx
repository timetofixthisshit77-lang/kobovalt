import { useEffect, useState } from "react";
import { Check, LoaderCircle, Save, Smartphone, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { ugx } from "@/lib/format";
import { toast } from "sonner";

type Draft = {
  mtnNumber: string;
  mtnName: string;
  airtelNumber: string;
  airtelName: string;
  instructions: string;
};
const empty: Draft = {
  mtnNumber: "",
  mtnName: "",
  airtelNumber: "",
  airtelName: "",
  instructions: "",
};

export default function AdminMoneyPanel() {
  const utils = trpc.useUtils();
  const details = trpc.vault.paymentDetails.useQuery(undefined, {
    retry: false,
  });
  const requests = trpc.vault.adminMoneyRequests.useQuery(undefined, {
    retry: false,
    refetchInterval: 15000,
  });
  const save = trpc.vault.savePaymentDetails.useMutation();
  const approve = trpc.vault.approveDeposit.useMutation();
  const rejectDeposit = trpc.vault.rejectDeposit.useMutation();
  const markPaid = trpc.vault.markWithdrawalPaid.useMutation();
  const rejectWithdrawal = trpc.vault.rejectWithdrawal.useMutation();
  const [draft, setDraft] = useState<Draft>(empty);
  const [payoutIds, setPayoutIds] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (details.data)
      setDraft({
        mtnNumber: details.data.mtnNumber,
        mtnName: details.data.mtnName,
        airtelNumber: details.data.airtelNumber,
        airtelName: details.data.airtelName,
        instructions: details.data.instructions,
      });
  }, [details.data]);
  function field(key: keyof Draft, label: string) {
    return (
      <label className="field-label" key={key}>
        {label}
        <input
          value={draft[key]}
          disabled={!!busy}
          onChange={e =>
            setDraft(value => ({ ...value, [key]: e.target.value }))
          }
        />
      </label>
    );
  }
  async function run(
    id: string,
    action: () => Promise<unknown>,
    success: string
  ) {
    setBusy(id);
    try {
      await action();
      toast.success(success);
      await Promise.all([
        requests.refetch(),
        utils.vault.adminMoneyRequests.invalidate(),
        utils.vault.account.invalidate(),
      ]);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "The request could not be completed."
      );
    } finally {
      setBusy("");
    }
  }
  const saveDetails = async () => {
    setBusy("settings");
    try {
      await save.mutateAsync(draft);
      toast.success("Receiving Mobile Money settings saved.");
      await Promise.all([
        details.refetch(),
        utils.vault.paymentDetails.invalidate(),
      ]);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not save payment details."
      );
    } finally {
      setBusy("");
    }
  };
  const data = requests.data;
  return (
    <section className="admin-package-section">
      <div className="section-heading">
        <div>
          <span className="section-kicker">
            MOBILE MONEY · MANUAL PROCESSING
          </span>
          <h2>
            <Smartphone size={20} /> Receiving Mobile Money Settings
          </h2>
          <p>
            These numbers and instructions are shown to customers only when they
            open Top Up. Deposits are credited only after approval.
          </p>
        </div>
        <button
          type="button"
          className="button primary"
          disabled={!!busy}
          onClick={() => void saveDetails()}
        >
          {busy === "settings" ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Save size={15} />
          )}{" "}
          Save receiving details
        </button>
      </div>
      <div className="admin-fields">
        {field("mtnNumber", "MTN receiving number")}
        {field("mtnName", "MTN registered name")}
        {field("airtelNumber", "Airtel receiving number")}
        {field("airtelName", "Airtel registered name")}
        <label className="field-label">
          Customer payment instructions
          <textarea
            value={draft.instructions}
            disabled={!!busy}
            onChange={e =>
              setDraft(value => ({ ...value, instructions: e.target.value }))
            }
          />
        </label>
      </div>
      {requests.isLoading && <p>Loading money requests…</p>}
      {requests.error && (
        <p role="alert" className="form-error">
          Could not load money request queues.
        </p>
      )}
      <div className="section-heading">
        <div>
          <span className="section-kicker">MANUAL ADMIN REVIEW</span>
          <h2>Pending Deposits</h2>
        </div>
        <span className="small-tag">
          {data?.pendingDeposits.length ?? 0} PENDING
        </span>
      </div>
      {(data?.pendingDeposits ?? []).map((r: any) => (
        <article className="activity-row" key={r.id}>
          <div>
            <strong>
              {r.requester?.name || "Unknown user"} ·{" "}
              {r.requester?.email || "No email"}
            </strong>
            <small>
              {String(r.network).toUpperCase()} · {r.phone} · Transaction{" "}
              {r.transactionId}
            </small>
          </div>
          <strong>{ugx(r.amount)}</strong>
          <button
            type="button"
            className="button primary"
            disabled={!!busy}
            onClick={() =>
              void run(
                r.id,
                () => approve.mutateAsync({ id: r.id }),
                "Deposit approved."
              )
            }
          >
            <Check size={14} /> Approve
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={!!busy}
            onClick={() =>
              void run(
                r.id,
                () => rejectDeposit.mutateAsync({ id: r.id }),
                "Deposit rejected."
              )
            }
          >
            <X size={14} /> Reject
          </button>
        </article>
      ))}
      <div className="section-heading">
        <div>
          <span className="section-kicker">MANUAL ADMIN REVIEW</span>
          <h2>Pending Withdrawals</h2>
        </div>
        <span className="small-tag">
          {data?.pendingWithdrawals.length ?? 0} PENDING
        </span>
      </div>
      {(data?.pendingWithdrawals ?? []).map((r: any) => (
        <article className="activity-row" key={r.id}>
          <div>
            <strong>
              {r.requester?.name || "Unknown user"} ·{" "}
              {r.requester?.email || "No email"}
            </strong>
            <small>
              {String(r.network).toUpperCase()} · {r.phone} · Registered name:{" "}
              {r.registeredName}
            </small>
          </div>
          <strong>{ugx(r.amount)}</strong>
          <label className="field-label">
            Payout transaction ID
            <input
              required
              value={payoutIds[r.id] ?? ""}
              disabled={!!busy}
              onChange={e =>
                setPayoutIds(value => ({ ...value, [r.id]: e.target.value }))
              }
            />
          </label>
          <button
            type="button"
            className="button primary"
            disabled={!!busy || !payoutIds[r.id]?.trim()}
            onClick={() =>
              void run(
                r.id,
                () =>
                  markPaid.mutateAsync({
                    id: r.id,
                    payoutTransactionId: payoutIds[r.id].trim(),
                  }),
                "Withdrawal marked paid."
              )
            }
          >
            <Check size={14} /> Mark paid
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={!!busy}
            onClick={() =>
              void run(
                r.id,
                () => rejectWithdrawal.mutateAsync({ id: r.id }),
                "Withdrawal rejected and funds released."
              )
            }
          >
            <X size={14} /> Reject
          </button>
        </article>
      ))}
      <div className="section-heading">
        <div>
          <span className="section-kicker">COMPLETED / REVIEWED</span>
          <h2>Money Request History</h2>
        </div>
        <span className="small-tag">{data?.history.length ?? 0} RECORDS</span>
      </div>
      {(data?.history ?? []).map((r: any) => (
        <article className="activity-row" key={`${r.type}-${r.id}`}>
          <div>
            <strong>
              {r.requester?.name || "Unknown user"} ·{" "}
              {r.requester?.email || "No email"}
            </strong>
            <small>
              {r.type} · {String(r.network).toUpperCase()} · {r.phone} ·
              Transaction {r.transactionId || r.payoutTransactionId || "—"}
            </small>
          </div>
          <strong>{ugx(r.amount)}</strong>
          <span className="transaction-status">{r.status}</span>
        </article>
      ))}
    </section>
  );
}
