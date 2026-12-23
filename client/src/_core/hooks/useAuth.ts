import { trpc } from "@/lib/trpc";
import { useCallback, useEffect, useState } from "react";

type Credentials = { identifier: string; password: string };
type Signup = Credentials & { name: string };
type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};
async function accountRequest(path: string, body: unknown) {
  const response = await fetch(`/api/account/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await response.text();
  let data: any = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message =
      data?.error?.message ??
      data?.message ??
      (raw.trim() && raw.length <= 300 ? raw.trim() : "") ??
      `Account request failed (${response.status} ${response.statusText}).`;
    throw new Error(message || `Account request failed (${response.status} ${response.statusText}).`);
  }
  return data;
}
export function useAuth(options: UseAuthOptions = {}) {
  const utils = trpc.useUtils();
  const me = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: true,
  });
  const [busy, setBusy] = useState(false);
  async function refreshIdentity() {
    await utils.invalidate();
    return me.refetch();
  }
  const login = useCallback(
    async (credentials: Credentials) => {
      setBusy(true);
      try {
        await accountRequest("sign-in", { ...credentials, rememberMe: true });
        await refreshIdentity();
      } finally {
        setBusy(false);
      }
    },
    [utils, me.refetch]
  );
  const signup = useCallback(
    async (credentials: Signup) => {
      setBusy(true);
      try {
        await accountRequest("sign-up", credentials);
        await refreshIdentity();
      } finally {
        setBusy(false);
      }
    },
    [utils, me.refetch]
  );
  const logout = useCallback(async () => {
    setBusy(true);
    try {
      await accountRequest("sign-out", {});
      utils.auth.me.setData(undefined, null);
      utils.vault.account.reset();
      await utils.auth.me.invalidate();
    } finally {
      setBusy(false);
    }
  }, [utils]);
  useEffect(() => {
    if (options.redirectOnUnauthenticated && !me.isLoading && !me.data)
      window.location.assign(options.redirectPath ?? "/account?auth=login");
  }, [
    me.data,
    me.isLoading,
    options.redirectOnUnauthenticated,
    options.redirectPath,
  ]);
  return {
    user: me.data ?? null,
    loading: me.isLoading,
    authBusy: busy,
    error: me.error,
    isAuthenticated: !!me.data,
    refresh: () => me.refetch(),
    login,
    signup,
    logout,
  };
}
