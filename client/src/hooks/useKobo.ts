import { useEffect, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { loadDemo, type AccountData } from "@/lib/demo";
import { DEFAULT_PLANS, type Plan } from "@shared/vault";
import { toast } from "sonner";

export function useKobo() {
  const auth = useAuth();
  const [demoOverride, setDemoOverride] = useState(false);
  const isDemo = !auth.user;
  const [demo] = useState<AccountData>(loadDemo);
  const [now, setNow] = useState(Date.now());
  const utils = trpc.useUtils();
  const catalog = trpc.vault.catalog.useQuery(undefined, {
    refetchOnWindowFocus: true,
  });
  const account = trpc.vault.account.useQuery(undefined, {
    enabled: !!auth.user,
    refetchInterval: 15000,
  });
  const lockMutation = trpc.vault.lock.useMutation();
  const depositMutation = trpc.vault.submitDeposit.useMutation();
  const withdrawalRequestMutation = trpc.vault.requestWithdrawal.useMutation();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const data = isDemo ? demo : (account.data as AccountData | undefined);
  const plans = (catalog.data?.plans ?? DEFAULT_PLANS).filter(p => p.enabled);
  const serverNow =
    !isDemo && account.data
      ? now + (account.data.serverTime - account.dataUpdatedAt)
      : now;
  async function refresh() {
    await utils.vault.account.invalidate();
  }
  async function refreshAfterSuccess() {
    await refresh().catch(() =>
      toast.info(
        "Transaction saved. Refresh your account to see the latest balance."
      )
    );
  }
  function requireLogin() {
    if (!auth.user)
      throw new Error("Log in to activate a vault or manage your wallet.");
  }
  async function lock(plan: Plan, requestId: string) {
    requireLogin();
    await lockMutation.mutateAsync({
      packageId: plan.id,
      days: plan.days,
      expectedAmount: plan.amount,
      expectedPayout: plan.payout,
      requestId,
    });
    await refreshAfterSuccess();
    toast.success("Vault activated. Your term has started.");
  }
  function validateMoney(amount: number, phone: string) {
    if (!Number.isSafeInteger(amount) || amount < 5000 || amount > 100000000)
      throw new Error(
        "Enter a whole amount between UGX 5,000 and UGX 100,000,000."
      );
    if (!/^\+?256\d{9}$/.test(phone.replace(/[\s-]/g, "")))
      throw new Error(
        "Enter a valid Uganda number, for example +256700123456."
      );
  }
  async function submitDeposit(
    network: "mtn" | "airtel",
    amount: number,
    phone: string,
    transactionId: string
  ) {
    requireLogin();
    validateMoney(amount, phone);
    await depositMutation.mutateAsync({
      network,
      amount,
      phone,
      transactionId,
    });
    await refreshAfterSuccess();
  }
  async function requestWithdrawal(
    network: "mtn" | "airtel",
    amount: number,
    phone: string,
    registeredName: string,
    requestId: string
  ) {
    requireLogin();
    validateMoney(amount, phone);
    await withdrawalRequestMutation.mutateAsync({
      network,
      amount,
      phone,
      registeredName,
      requestId,
    });
    await refreshAfterSuccess();
  }
  return {
    ...auth,
    isDemo,
    demoOverride,
    setDemoOverride,
    now: serverNow,
    data,
    plans,
    mode: catalog.data?.mode ?? "sandbox",
    lock,
    submitDeposit,
    requestWithdrawal,
    loadingAccount: !!auth.user && account.isLoading,
    accountError: account.error,
    retry: account.refetch,
    catalogError: catalog.error,
    refresh,
  };
}
export type KoboState = ReturnType<typeof useKobo>;
