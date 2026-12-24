import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Info,
  LoaderCircle,
  LockKeyhole,
  Smartphone,
  Copy,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { MIN_WITHDRAWAL, type Plan } from "@shared/vault";
import type { KoboState } from "@/hooks/useKobo";
import { trpc } from "@/lib/trpc";
import { ugx } from "@/lib/format";
import { toast } from "sonner";

export function LockDialog({
  plan,
  k,
  close,
}: {
  plan: Plan | null;
  k: KoboState;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    requestId.current = crypto.randomUUID();
    setError("");
    setAttempted(false);
  }, [plan]);
  const canFund =
    !!plan && !!k.data && k.data.wallet.fundingBalance >= plan.amount;
  async function submit() {
    if (!plan) return;
    setAttempted(true);
    setBusy(true);
    setError("");
    try {
      await k.lock(plan, requestId.current);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not activate vault.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={!!plan}
      onOpenChange={v => {
        if (!v && !busy) {
          close();
          setError("");
        }
      }}
    >
      <DialogContent className="kobo-dialog">
        <DialogHeader>
          <div className="dialog-icon">
            <LockKeyhole />
          </div>
          <DialogTitle>Make room for your future.</DialogTitle>
          <DialogDescription>
            {plan?.name} · {plan?.days}-day vault
          </DialogDescription>
        </DialogHeader>
        <div className="dialog-summary">
          <div>
            <span>Amount to lock</span>
            <strong>{ugx(plan?.amount ?? 0)}</strong>
          </div>
          <div>
            <span>Total maturity payout</span>
            <strong className="emerald">{ugx(plan?.payout ?? 0)}</strong>
          </div>
          <div>
            <span>Daily accrual</span>
            <strong>{ugx((plan?.payout ?? 0) / (plan?.days ?? 1), 2)}</strong>
          </div>
          <div>
            <span>Funding source</span>
            <strong>Top-up balance</strong>
          </div>
        </div>
        <div className="info-note">
          <Info size={16} />
          <p>
            Funds stay locked for the full {plan?.days} days. Your payout
            unlocks automatically at maturity. Mobile Money deposits and
            withdrawals are handled separately through manual review.
          </p>
        </div>
        {!canFund && (
          <p className="form-error">
            Add funds using Top Up in Account before activating this vault.
          </p>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button
          className="button primary full"
          disabled={busy || (!canFund && !attempted)}
          onClick={submit}
        >
          {busy ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <LockKeyhole size={16} />
          )}
          {busy ? "Activating…" : "Confirm & lock funds"}
          <ArrowRight size={17} />
        </button>
        <p className="fine-print">
          {ugx(k.data?.wallet.fundingBalance ?? 0)} available in your top-up
          balance
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function MoneyDialog({
  kind,
  k,
  close,
}: {
  kind: "topup" | "withdrawal" | null;
  k: KoboState;
  close: () => void;
}) {
  const [amount, setAmount] = useState("25000");
  const [phone, setPhone] = useState("");
  const [network, setNetwork] = useState<"mtn" | "airtel">("mtn");
  const [registeredName, setRegisteredName] = useState(k.user?.name ?? "");
  const [transactionId, setTransactionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const details = trpc.vault.paymentDetails.useQuery(undefined, {
    enabled: kind === "topup" && !!k.user,
    retry: false,
  });
  const availableNetworks = details.data
    ? (["mtn", "airtel"] as const).filter(n => details.data![`${n}Number`].trim())
    : [];
  // Payouts can go to either network; deposits only to configured numbers.
  const networks =
    kind === "topup" ? availableNetworks : (["mtn", "airtel"] as const);
  useEffect(() => {
    if (availableNetworks.length && !availableNetworks.includes(network)) setNetwork(availableNetworks[0]);
  }, [details.data?.mtnNumber, details.data?.airtelNumber, network]);
  const payoutBalance = k.data?.wallet.payoutBalance ?? 0;
  const submitDeposit = trpc.vault.submitDeposit.useMutation();
  const requestWithdrawal = trpc.vault.requestWithdrawal.useMutation();
  const utils = trpc.useUtils();
  async function copyNumber(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const field = document.createElement("textarea");
      field.value = value;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) {
        toast.error("Could not copy the number. Please copy it manually.");
        return;
      }
    }
    toast.success("Copied!");
  }
  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (kind === "topup") {
        const result = await submitDeposit.mutateAsync({
          network,
          amount: Number(amount),
          phone,
          transactionId: transactionId.trim(),
        });
        if (result.status === "pending") {
          toast.success(
            "Deposit request submitted. It is pending admin review; your balance has not been credited."
          );
        } else {
          toast.info(
            `This transaction is already recorded as ${result.status}. No additional credit was made.`
          );
        }
      } else {
        if (Number(amount) < MIN_WITHDRAWAL)
          throw new Error(`Minimum withdrawal is ${ugx(MIN_WITHDRAWAL)}.`);
        const result = await requestWithdrawal.mutateAsync({
          network,
          amount: Number(amount),
          phone,
          registeredName: registeredName.trim(),
          requestId: crypto.randomUUID(),
        });
        if (result.status === "pending") {
          toast.success(
            "Withdrawal request submitted. It is pending manual review and payout; no transfer has been made yet."
          );
        } else {
          toast.info(`This withdrawal request is already ${result.status}.`);
        }
      }
      await utils.vault.account.invalidate();
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not submit your request."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={!!kind}
      onOpenChange={v => {
        if (!v && !busy) {
          close();
          setError("");
        }
      }}
    >
      <DialogContent className="kobo-dialog">
        <DialogHeader>
          <div className="dialog-icon">
            <Smartphone />
          </div>
          <DialogTitle>
            {kind === "topup" ? "Request a deposit." : "Request a withdrawal."}
          </DialogTitle>
          <DialogDescription>
            {kind === "topup"
              ? "Send Mobile Money to a receiving number, then submit details for admin review."
              : "Request manual payout from your matured vault balance."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={e => {
            e.preventDefault();
            void submit();
          }}
        >
          {kind === "withdrawal" && (
            <div className="payment-card">
              <div className="payment-recipient">
                <span>Withdrawable payout balance</span>
                <strong style={{ fontSize: 26 }}>{ugx(payoutBalance)}</strong>
              </div>
              <p style={{ fontSize: 12 }}>Minimum withdrawal: {ugx(MIN_WITHDRAWAL)}</p>
            </div>
          )}
          {kind === "topup" && (
            <div className="payment-card">
              <div className="payment-heading">
                <Smartphone size={16} />
                <strong>Receiving Mobile Money details</strong>
              </div>
              {details.isLoading ? (
                <p>Loading payment details…</p>
              ) : details.data ? (
                <>
                  {details.data.mtnNumber.trim() && (
                    <div className="payment-recipient">
                      <span>MTN Mobile Money</span>
                      <div className="payment-number-row"><strong>{details.data.mtnName} · {details.data.mtnNumber}</strong><button type="button" className="copy-number-button" onClick={() => void copyNumber(details.data!.mtnNumber)}><Copy size={12} /> Copy Number</button></div>
                    </div>
                  )}
                  {details.data.airtelNumber.trim() && (
                    <div className="payment-recipient">
                      <span>Airtel Money</span>
                      <div className="payment-number-row"><strong>{details.data.airtelName} · {details.data.airtelNumber}</strong><button type="button" className="copy-number-button" onClick={() => void copyNumber(details.data!.airtelNumber)}><Copy size={12} /> Copy Number</button></div>
                    </div>
                  )}
                  {!availableNetworks.length && <p className="form-error">No receiving Mobile Money number has been configured yet.</p>}
                  {details.data.instructions && (
                    <p>{details.data.instructions}</p>
                  )}
                </>
              ) : (
                <p className="form-error">
                  Payment details are unavailable. Please try again.
                </p>
              )}
            </div>
          )}
          <label className="field-label">
            Network
            <select
              required
              value={network}
              disabled={busy}
              onChange={e => setNetwork(e.target.value as "mtn" | "airtel")}
            >
              {networks.map(n => <option key={n} value={n}>{n === "mtn" ? "MTN Mobile Money" : "Airtel Money"}</option>)}
            </select>
          </label>
          <label className="field-label">
            Amount (UGX)
            <input
              required
              type="number"
              min={MIN_WITHDRAWAL}
              max="100000000"
              step="1"
              value={amount}
              disabled={busy}
              onChange={e => setAmount(e.target.value)}
            />
          </label>
          <label className="field-label">
            {kind === "topup"
              ? "Sender Mobile Money phone"
              : "Payout Mobile Money phone"}
            <input
              required
              type="tel"
              placeholder="+256700123456"
              value={phone}
              disabled={busy}
              onChange={e => setPhone(e.target.value)}
              autoComplete="tel"
            />
          </label>
          {kind === "topup" ? (
            <label className="field-label">
              Mobile Money transaction ID
              <input
                required
                value={transactionId}
                disabled={busy}
                onChange={e => setTransactionId(e.target.value)}
              />
            </label>
          ) : (
            <label className="field-label">
              Name registered to Mobile Money
              <input
                required
                value={registeredName}
                disabled={busy}
                onChange={e => setRegisteredName(e.target.value)}
              />
            </label>
          )}
          {kind === "withdrawal" && (
            <p className="fine-print left">
              Requests are reviewed and paid manually; submission does not
              initiate a transfer.
            </p>
          )}
          {kind === "topup" && (
            <div className="info-note">
              <Info size={16} />
              <p>
                After you submit your transaction details, the request remains
                pending until an administrator reviews it. Funds are not
                credited on submission.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="button primary full"
            disabled={
              busy ||
              (kind === "topup" && (!details.data || details.isLoading || !availableNetworks.length)) ||
              (kind === "withdrawal" && payoutBalance < MIN_WITHDRAWAL)
            }
          >
            {busy ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <ArrowRight size={17} />
            )}
            {busy ? "Submitting…" : "Submit for manual review"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
