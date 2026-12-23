import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCheck,
  Copy,
  Info,
  LoaderCircle,
  LockKeyhole,
  Smartphone,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { Plan } from "@shared/vault";
import type { KoboState } from "@/hooks/useKobo";
import { trpc } from "@/lib/trpc";
import { ugx } from "@/lib/demo";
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
            unlocks automatically at maturity.
            {k.mode === "sandbox" &&
              " This is a sandbox vault using sample funds."}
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    requestId.current = crypto.randomUUID();
    setError("");
  }, [kind, amount, phone]);
  const details = trpc.vault.paymentDetails.useQuery(undefined, {
    enabled: kind === "topup" && !!k.user && !k.isDemo,
    retry: false,
  });
  const payment = k.isDemo
    ? {
        accountName: "KoboValt Sandbox",
        phone: "+256 700 000 000",
        mode: "sandbox",
      }
    : details.data;
  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (kind === "topup") {
        const status = await k.topUp(Number(amount), phone, requestId.current);
        toast.success(
          status === "pending"
            ? "Payment initiated. Your balance updates after provider confirmation."
            : "Sandbox top-up credited automatically. No real payment was made."
        );
      } else {
        await k.withdraw(Number(amount), phone, requestId.current);
        toast.success(
          "Sandbox withdrawal completed. No real payment was sent."
        );
      }
      close();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not process this transaction."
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
            {kind === "topup"
              ? "Add a little possibility."
              : "Your unlocked payout."}
          </DialogTitle>
          <DialogDescription>
            {kind === "topup"
              ? "Top up your funding balance with Mobile Money."
              : "Withdraw from your matured vault payouts."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={e => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="field-label">
            Amount (UGX)
            <input
              required
              type="number"
              min="5000"
              max="100000000"
              step="1"
              value={amount}
              disabled={busy}
              onChange={e => setAmount(e.target.value)}
            />
          </label>
          {kind === "topup" && (
            <>
              <div className="payment-card">
                <div className="payment-heading">
                  <Smartphone size={16} />
                  <strong>Mobile Money</strong>
                  <span className="small-tag">
                    {k.mode === "sandbox" ? "SANDBOX" : "VERIFIED"}
                  </span>
                </div>
                {details.isLoading && !k.isDemo ? (
                  <p>Loading payment details…</p>
                ) : payment ? (
                  <>
                    <div>
                      <span>Account name</span>
                      <strong>{payment.accountName}</strong>
                    </div>
                    <div>
                      <span>Phone number</span>
                      <strong>
                        {payment.phone}
                        <button
                          type="button"
                          className="icon-button"
                          aria-label="Copy payment phone number"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(
                                payment.phone
                              );
                              setCopied(true);
                              setTimeout(() => setCopied(false), 2000);
                            } catch {
                              toast.error(
                                "Copy unavailable. Select the number to copy it."
                              );
                            }
                          }}
                        >
                          {copied ? (
                            <CheckCheck size={15} />
                          ) : (
                            <Copy size={15} />
                          )}
                        </button>
                      </strong>
                    </div>
                    <div>
                      <span>
                        {k.mode === "sandbox"
                          ? "Demo amount"
                          : "Amount to send"}
                      </span>
                      <strong className="emerald">
                        {ugx(Number(amount) || 0)}
                      </strong>
                    </div>
                  </>
                ) : (
                  <p className="form-error">
                    Payment details are unavailable. Please try again.
                  </p>
                )}
              </div>
              <div className="info-note">
                <Info size={16} />
                <p>
                  {k.mode === "sandbox"
                    ? "Test mode only. Do not send money to this sample number. Demo top-ups credit automatically; real Mobile Money requires a connected payment provider."
                    : "Your balance is updated only after verified payment-provider confirmation."}
                </p>
              </div>
            </>
          )}
          <label className="field-label">
            Your Mobile Money number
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
          {kind === "withdrawal" && (
            <p className="fine-print left">
              {ugx(k.data?.wallet.payoutBalance ?? 0)} withdrawable · minimum
              UGX 5,000. Sandbox payouts do not send real money.
            </p>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="button primary full"
            disabled={busy || (kind === "topup" && !payment)}
          >
            {busy ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <ArrowRight size={17} />
            )}
            {busy
              ? "Processing…"
              : kind === "topup"
                ? k.mode === "sandbox"
                  ? "Simulate verified top-up"
                  : "Initiate payment"
                : "Simulate withdrawal"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
