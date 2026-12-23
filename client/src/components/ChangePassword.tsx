import { useState } from "react";
import { KeyRound, LoaderCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
export default function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (next !== confirm) {
      setError("Your new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/change-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: current,
          newPassword: next,
          revokeOtherSessions: true,
        }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok)
        throw new Error(
          j?.message ?? j?.error?.message ?? "Could not update your password."
        );
      setOpen(false);
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password updated. Other sessions have been signed out.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update your password."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="button secondary" onClick={() => setOpen(true)}>
        <KeyRound size={14} />
        Change password
      </button>
      <Dialog
        open={open}
        onOpenChange={value => {
          if (!busy) {
            setOpen(value);
            setError("");
          }
        }}
      >
        <DialogContent className="kobo-dialog">
          <DialogHeader>
            <DialogTitle>Keep your account yours.</DialogTitle>
            <DialogDescription>
              Choose a strong new password. Other sessions will be revoked.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit}>
            <label className="field-label">
              Current password
              <input
                required
                autoComplete="current-password"
                type="password"
                value={current}
                onChange={e => setCurrent(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="field-label">
              New password
              <input
                required
                autoComplete="new-password"
                type="password"
                minLength={10}
                maxLength={128}
                value={next}
                onChange={e => setNext(e.target.value)}
                disabled={busy}
              />
            </label>
            <label className="field-label">
              Confirm new password
              <input
                required
                autoComplete="new-password"
                type="password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                disabled={busy}
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="button primary full"
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle className="spin" size={15} />
              ) : (
                <KeyRound size={15} />
              )}
              Update password
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
