import { useEffect, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  loadDemo,
  saveDemo,
  settleDemo,
  type AccountData,
  demoPlans,
} from "@/lib/demo";
import type { Plan } from "@shared/vault";
import { toast } from "sonner";

export function useKobo() {
  const auth = useAuth();
  const [demoOverride, setDemoOverride] = useState(false);
  const isDemo = !auth.user || demoOverride;
  const [demo, setDemo] = useState<AccountData>(loadDemo);
  const [now, setNow] = useState(Date.now());
  const utils = trpc.useUtils();
  const catalog = trpc.vault.catalog.useQuery();
  const account = trpc.vault.account.useQuery(undefined, {
    enabled: !!auth.user && !isDemo,
    refetchInterval: 15000,
  });
  const lockMutation = trpc.vault.lock.useMutation();
  const topUpMutation = trpc.vault.topUp.useMutation();
  const withdrawMutation = trpc.vault.withdraw.useMutation();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (isDemo) setDemo(d => settleDemo(d, now));
  }, [now, isDemo]);
  useEffect(() => {
    saveDemo(demo);
  }, [demo]);
  const data = isDemo ? demo : (account.data as AccountData | undefined);
  const plans = (isDemo ? demoPlans : (catalog.data?.plans ?? [])).filter(
    p => p.enabled
  );
  const serverNow =
    !isDemo && account.data
      ? now + (account.data.serverTime - account.dataUpdatedAt)
      : now;
  async function refresh() {
    await utils.vault.account.invalidate();
  }
  async function refreshAfterSuccess() {
    // A failed read after a committed write must not be presented as a failed payment.
    await refresh().catch(() =>
      toast.info(
        "Transaction saved. Refresh your account to see the latest balance."
      )
    );
  }
  async function lock(plan: Plan, requestId: string) {
    if (!data)
      throw new Error("Your account is still loading. Please try again.");
    // Only simulate local funds here. The live backend must resolve an existing
    // request BEFORE checking a new balance, so lost-response retries can succeed.
    if (isDemo) {
      if (data.wallet.fundingBalance < plan.amount)
        throw new Error(
          "Your top-up balance is too low. Add funds in Account first."
        );
      const vault = {
        id: requestId,
        name: plan.name,
        days: plan.days,
        amount: plan.amount,
        payout: plan.payout,
        startTime: now,
        unlockTime: now + plan.days * 86400000,
        status: "active" as const,
      };
      setDemo(d => {
        if (
          d.vaults.some(v => v.id === requestId) ||
          d.wallet.fundingBalance < plan.amount
        )
          return d;
        return {
          ...d,
          wallet: {
            ...d.wallet,
            fundingBalance: d.wallet.fundingBalance - plan.amount,
            totalLocked: d.wallet.totalLocked + plan.amount,
          },
          vaults: [vault, ...d.vaults],
          transactions: [
            {
              id: requestId,
              type: "lock",
              amount: plan.amount,
              createdAt: now,
              status: "completed",
            },
            ...d.transactions,
          ],
        };
      });
    } else {
      await lockMutation.mutateAsync({
        days: plan.days,
        expectedAmount: plan.amount,
        expectedPayout: plan.payout,
        requestId,
      });
      await refreshAfterSuccess();
    }
    toast.success(
      isDemo
        ? "Demo vault activated. Your countdown has started."
        : "Vault activated. Your term has started."
    );
  }
  async function topUp(amount: number, phone: string, requestId: string) {
    if (!Number.isSafeInteger(amount) || amount < 5000 || amount > 100000000)
      throw new Error(
        "Enter a whole amount between UGX 5,000 and UGX 100,000,000."
      );
    if (!/^\+?256\d{9}$/.test(phone.replace(/[\s-]/g, "")))
      throw new Error(
        "Enter a valid Uganda number, for example +256700123456."
      );
    if (isDemo) {
      setDemo(d =>
        d.transactions.some(t => t.id === requestId)
          ? d
          : {
              ...d,
              wallet: {
                ...d.wallet,
                fundingBalance: d.wallet.fundingBalance + amount,
              },
              transactions: [
                {
                  id: requestId,
                  type: "topup",
                  amount,
                  createdAt: now,
                  status: "credited",
                },
                ...d.transactions,
              ],
            }
      );
    } else {
      const result = await topUpMutation.mutateAsync({
        amount,
        phone,
        requestId,
      });
      await refreshAfterSuccess();
      if (result.status === "pending") return "pending";
    }
    return "credited";
  }
  async function withdraw(amount: number, phone: string, requestId: string) {
    if (!Number.isSafeInteger(amount) || amount < 5000)
      throw new Error("The minimum withdrawal is UGX 5,000.");
    if (!/^\+?256\d{9}$/.test(phone.replace(/[\s-]/g, "")))
      throw new Error("Enter a valid Uganda Mobile Money number.");
    if (!data)
      throw new Error("Your account is still loading. Please try again.");
    if (isDemo) {
      if (amount > data.wallet.payoutBalance)
        throw new Error("The amount exceeds your unlocked payout balance.");
      setDemo(d =>
        d.transactions.some(t => t.id === requestId) ||
        amount > d.wallet.payoutBalance
          ? d
          : {
              ...d,
              wallet: {
                ...d.wallet,
                payoutBalance: d.wallet.payoutBalance - amount,
              },
              transactions: [
                {
                  id: requestId,
                  type: "withdrawal",
                  amount,
                  createdAt: now,
                  status: "paid",
                },
                ...d.transactions,
              ],
            }
      );
    } else {
      await withdrawMutation.mutateAsync({ amount, phone, requestId });
      await refreshAfterSuccess();
    }
  }
  return {
    ...auth,
    isDemo,
    demoOverride,
    setDemoOverride,
    now: serverNow,
    data,
    plans,
    mode: isDemo ? "sandbox" : (catalog.data?.mode ?? "sandbox"),
    lock,
    topUp,
    withdraw,
    loadingAccount: !isDemo && account.isLoading,
    accountError: account.error,
    retry: account.refetch,
    catalogError: catalog.error,
    refresh,
  };
}
export type KoboState = ReturnType<typeof useKobo>;
