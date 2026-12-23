import { randomUUID } from "node:crypto";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { users, vaultLedger, vaultSettings, vaults, vaultWallets } from "../drizzle/schema";
import { calculatePayout, DAYS, DEFAULT_PLANS } from "../shared/vault";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { databaseHealth, registerHealth, REQUIRED_VAULT_MIGRATION } from "./vault.health";
import { reconcileMaturedVaults, requireDb } from "./vault.service";
import { registerPaymentWebhook } from "./vault.webhook";
import { MAX_BALANCE } from "./vault.validation";

// NEVER mutate managed data. This suite is enabled only by the isolated runner.
const isolated = process.env.MANUS_WEBDEV_TEST_ACTIVE === "1";
describe.skipIf(!isolated)("vault router with isolated MySQL-compatible database", () => {
  let user: NonNullable<TrpcContext["user"]>;
  let db: Awaited<ReturnType<typeof requireDb>>;
  let http: ReturnType<ReturnType<typeof express>["listen"]>;
  let base: string;
  const context = (account: TrpcContext["user"] = user): TrpcContext => ({ user: account, req: { headers: {} } as never, res: {} as never });
  const caller = () => appRouter.createCaller(context()).vault;
  const admin = () => appRouter.createCaller(context({ ...user, role: "admin" })).vault;
  const topup = async (amount: number, transactionId = randomUUID()) => {
    const request = await caller().submitDeposit({ network: "mtn", amount, phone: "+256700000000", transactionId });
    await admin().approveDeposit({ id: request.id });
    return { status: "approved" as const, reference: request.id };
  };
  const withdraw = async (amount: number, requestId = randomUUID()) => {
    const request = await caller().requestWithdrawal({ network: "mtn", amount, phone: "+256700000000", registeredName: "Isolated User", requestId });
    if (request.status === "pending") await admin().markWithdrawalPaid({ id: request.id, payoutTransactionId: `test-${requestId}` });
    return { status: "paid" as const, reference: request.id };
  };
  const lockTerms = (days: number, requestId = randomUUID()) => {
    const plan = DEFAULT_PLANS.find(plan => plan.days === days) ?? DEFAULT_PLANS[0]!;
    return { packageId: plan.id, days, expectedAmount: plan.amount, expectedPayout: plan.payout, requestId };
  };
  const lockPlan = (days = 28, requestId = randomUUID()) => caller().lock(lockTerms(days, requestId));
  beforeAll(async () => {
    if (!isolated) throw new Error("Isolated runner required");
    db = await requireDb();
    const app = express(); registerPaymentWebhook(app); registerHealth(app);
    http = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => http.once("listening", resolve));
    base = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
  });
  beforeEach(async () => {
    vi.stubEnv("KOBO_PAYMENT_MODE", "sandbox");
    await db.delete(vaultSettings);
    const openId = `isolated-${randomUUID()}`;
    await db.insert(users).values({ openId, name: "Isolated User", role: "user", teamRole: "admin" });
    [user] = await db.select().from(users).where(eq(users.openId, openId)) as typeof user[];
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  afterAll(async () => {
    if (http) await new Promise<void>((resolve, reject) => http.close(error => error ? reject(error) : resolve()));
    // The test process owns this pool; stop it before the runner destroys TiDB.
    if (db) await db.$client.end();
  });

  it("exposes exactly ten sample packages and explicit sandbox mode publicly", async () => {
    const result = await appRouter.createCaller(context(null)).vault.catalog();
    expect(result).toEqual({ plans: DEFAULT_PLANS, mode: "sandbox" });
    expect(result.plans.map(plan => plan.days)).toEqual([...DAYS]);
    expect(await caller().paymentDetails()).toEqual({ mtnNumber: "", mtnName: "", airtelNumber: "", airtelName: "", instructions: "" });
    const resultAccount = await caller().account();
    expect(resultAccount.wallet).toEqual({ fundingBalance: 0, payoutBalance: 0, totalLocked: 0, totalUnlocked: 0 });
    expect(Object.keys(resultAccount).sort()).toEqual(["mode", "serverTime", "transactions", "vaults", "wallet"]);
  });
  it("requires real session context and independent server-owned admin role", async () => {
    const guest = appRouter.createCaller(context(null)).vault;
    await expect(guest.account()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.lock(lockTerms(28))).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.submitDeposit({ network: "mtn", amount: 5000, phone: "+256700000000", transactionId: randomUUID() })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.requestWithdrawal({ network: "mtn", amount: 5000, phone: "+256700000000", registeredName: "Isolated User", requestId: randomUUID() })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.paymentDetails()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller().adminSettings()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller().adminOverview()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller().saveSettings({ plans: DEFAULT_PLANS, accountName: "Not allowed", phone: "+256700000000" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // This user has teamRole=admin, but site role=user: no client/team-role trust.
    expect((await admin().adminSettings()).mode).toBe("sandbox");
  });
  it.each([0, -1, 3651, 28.5])("rejects invalid duration %s", async days => {
    await expect(lockPlan(days)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it.each([27, 29, 44, 46, 59, 61, 89, 91, 119, 121, 179, 181, 269, 271, 364, 366])("rejects stale displayed duration %s for a different ID-selected package", async days => {
    await expect(lockPlan(days)).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("rejects fractional money, negative credits, subminimum withdrawal and extra trust fields", async () => {
    await expect(topup(5000.1)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(topup(-5000)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().requestWithdrawal({ network: "mtn", amount: 4999, phone: "+256700000000", registeredName: "Isolated User", requestId: randomUUID() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().submitDeposit({ network: "mtn", amount: 5000, phone: "+256700000000", transactionId: randomUUID(), txid: "not-proof" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().lock({ ...lockTerms(28), amount: 1, role: "admin" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().lock({ days: 28, requestId: randomUUID() } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().lock({ ...lockTerms(28), expectedAmount: undefined } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().lock({ ...lockTerms(28), expectedPayout: undefined } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("activates all ten durations at fixed configured amounts and timestamps", async () => {
    await topup(DEFAULT_PLANS.reduce((total, plan) => total + plan.amount, 0));
    for (const plan of DEFAULT_PLANS) {
      const vault = await lockPlan(plan.days);
      expect(vault).toMatchObject({ packageId: plan.id, days: plan.days, amount: plan.amount, payout: plan.payout, name: plan.name, status: "active" });
      expect(vault.unlockTime - vault.startTime).toBe(plan.days * 86_400_000);
      expect(Object.keys(vault).sort()).toEqual(["amount", "days", "id", "name", "packageId", "payout", "startTime", "status", "unlockTime"]);
    }
    expect((await caller().account()).wallet.fundingBalance).toBe(0);
  });
  it("submits one unique manual deposit and credits only after idempotent admin approval", async () => {
    const requestId = randomUUID();
    const results = await Promise.all(Array.from({ length: 12 }, () => topup(25000, requestId)));
    expect(new Set(results.map(result => result.reference)).size).toBe(1);
    expect(results.every(result => result.status === "approved")).toBe(true);
    const account = await caller().account();
    expect(account.wallet.fundingBalance).toBe(25000);
    expect(account.transactions.filter(entry => entry.type === "topup")).toHaveLength(1);
    expect(account.transactions[0]!.status).toBe("approved");
    await expect(topup(25001, requestId)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(caller().submitDeposit({ network: "mtn", amount: 25000, phone: "+256700000001", transactionId: requestId })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("prevents concurrent double spending with different lock request IDs", async () => {
    await topup(25000);
    const results = await Promise.allSettled([lockPlan(), lockPlan()]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    const account = await caller().account();
    expect(account.wallet.fundingBalance).toBe(0);
    expect(account.vaults).toHaveLength(1);
    expect(account.wallet.totalLocked).toBe(25000);
  });
  it("makes concurrent duplicate locks idempotent", async () => {
    await topup(25000);
    const requestId = randomUUID();
    const results = await Promise.all(Array.from({ length: 8 }, () => lockPlan(28, requestId)));
    expect(new Set(results.map(vault => vault.id)).size).toBe(1);
    expect((await caller().account()).transactions.filter(entry => entry.type === "lock")).toHaveLength(1);
    await expect(lockPlan(45, requestId)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(caller().lock({ ...lockTerms(28, requestId), expectedAmount: 25001 })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(caller().lock({ ...lockTerms(28, requestId), expectedPayout: 27001 })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it.each([
    { amount: 26000, interestRate: 5 },
    { amount: 24000, interestRate: 5 },
    { amount: 25000, interestRate: 4 },
    { amount: 25000, interestRate: 6 },
  ])("rejects changed displayed terms before any debit: %o", async changed => {
    await topup(60000);
    const settings = await admin().adminSettings();
    const displayed = lockTerms(28);
    try {
      await admin().saveSettings({ plans: settings.plans.map(plan => plan.days === 28 ? { ...plan, ...changed } : plan), accountName: settings.accountName, phone: settings.phone });
      await expect(caller().lock(displayed)).rejects.toMatchObject({
        code: "CONFLICT",
        message: "This plan changed. Close the dialog, refresh the terms, and confirm again.",
      });
      const account = await caller().account();
      expect(account.wallet.fundingBalance).toBe(60000);
      expect(account.vaults).toHaveLength(0);
      expect(account.transactions.filter(entry => entry.type === "lock")).toHaveLength(0);
      // Refreshing the terms allows the same previously uncommitted request ID.
      const payout = calculatePayout(changed.amount, changed.interestRate);
      const vault = await caller().lock({ ...displayed, expectedAmount: changed.amount, expectedPayout: payout });
      expect(vault).toMatchObject({ amount: changed.amount, payout });
      expect((await caller().account()).wallet.fundingBalance).toBe(60000 - changed.amount);
    } finally {
      await admin().saveSettings({ plans: settings.plans, accountName: settings.accountName, phone: settings.phone });
    }
  });
  it("keeps snapshots immutable across admin edits, disallows early access and pays exactly once at maturity", async () => {
    await topup(25000);
    const requestId = randomUUID();
    const vault = await lockPlan(28, requestId);
    const settings = await admin().adminSettings();
    try {
      await admin().saveSettings({ plans: settings.plans.map(plan => plan.days === 28 ? { ...plan, amount: 30000, payout: 40000, name: "Changed Sample", enabled: false } : plan), accountName: "Demo Recipient", phone: "+256700000001" });
      expect(await lockPlan(28, requestId)).toEqual(vault);
      expect((await caller().account()).transactions.filter(entry => entry.type === "lock")).toHaveLength(1);
      vi.spyOn(Date, "now").mockReturnValue(vault.unlockTime - 1);
      expect((await caller().account()).wallet.payoutBalance).toBe(0);
      await expect(caller().withdraw({ amount: 5000, phone: "+256700000000", requestId: randomUUID() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      vi.mocked(Date.now).mockReturnValue(vault.unlockTime);
      await Promise.all([reconcileMaturedVaults(), reconcileMaturedVaults(), ...Array.from({ length: 6 }, () => caller().account())]);
      const account = await caller().account();
      expect(account.vaults[0]).toEqual({ ...vault, status: "completed" });
      expect(account.wallet).toEqual({ fundingBalance: 0, payoutBalance: vault.payout, totalLocked: 0, totalUnlocked: vault.payout });
      expect(account.transactions.filter(entry => entry.type === "maturity")).toHaveLength(1);
      await expect(lockPlan(45)).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect((await caller().account()).wallet.payoutBalance).toBe(vault.payout);
    } finally {
      await admin().saveSettings({ plans: settings.plans, accountName: settings.accountName, phone: settings.phone });
    }
  });
  it("reconciles maturity before spending and withdraws from payouts automatically exactly once", async () => {
    await topup(25000);
    const vault = await lockPlan();
    vi.spyOn(Date, "now").mockReturnValue(vault.unlockTime);
    const requestId = randomUUID();
    const results = await Promise.all(Array.from({ length: 8 }, () => caller().withdraw({ amount: 5000, phone: "+256700000000", requestId })));
    expect(new Set(results.map(result => result.reference)).size).toBe(1);
    expect(results.every(result => result.status === "paid")).toBe(true);
    const account = await caller().account();
    expect(account.wallet.payoutBalance).toBe(vault.payout - 5000);
    expect(account.transactions.filter(entry => entry.type === "withdrawal")).toHaveLength(1);
    await expect(caller().withdraw({ amount: 5001, phone: "+256700000000", requestId })).rejects.toMatchObject({ code: "CONFLICT" });
    const spent = await Promise.allSettled(Array.from({ length: 2 }, () => caller().withdraw({ amount: 15000, phone: "+256700000000", requestId: randomUUID() })));
    expect(spent.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((await caller().account()).wallet.payoutBalance).toBe(vault.payout - 20000);
  });
  it("defers over-cap maturity without a ledger entry, permits existing-payout withdrawal, then settles exactly once", async () => {
    await topup(25000);
    const vault = await lockPlan();
    await db.update(vaultWallets).set({ payoutBalance: MAX_BALANCE - 10000 }).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, "sandbox")));
    await db.update(vaults).set({ unlockTime: Date.now() - 1 }).where(eq(vaults.id, vault.id));
    const deferred = await caller().account();
    expect(deferred.wallet).toEqual({ fundingBalance: 0, payoutBalance: MAX_BALANCE - 10000, totalLocked: 25000, totalUnlocked: 0 });
    expect(deferred.vaults[0]!.status).toBe("active");
    expect(deferred.transactions.filter(entry => entry.type === "maturity")).toHaveLength(0);
    expect(await reconcileMaturedVaults()).toBe(0);
    const [pending] = await db.select().from(vaults).where(eq(vaults.id, vault.id));
    expect(pending).toMatchObject({ status: "active", completedAt: null });
    const requestId = randomUUID();
    expect((await caller().withdraw({ amount: vault.payout, phone: "+256700000000", requestId })).status).toBe("paid");
    const [afterWithdrawal] = await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, "sandbox")));
    expect(afterWithdrawal!.payoutBalance).toBe(MAX_BALANCE - 10000 - vault.payout);
    expect(await db.select().from(vaultLedger).where(and(eq(vaultLedger.vaultId, vault.id), eq(vaultLedger.type, "maturity")))).toHaveLength(0);
    await Promise.all([reconcileMaturedVaults(), reconcileMaturedVaults(), ...Array.from({ length: 4 }, () => caller().account())]);
    const settled = await caller().account();
    expect(settled.wallet).toEqual({ fundingBalance: 0, payoutBalance: MAX_BALANCE - 10000, totalLocked: 0, totalUnlocked: vault.payout });
    expect(settled.vaults[0]!.status).toBe("completed");
    expect(settled.transactions.filter(entry => entry.type === "maturity")).toHaveLength(1);
    expect(settled.transactions.filter(entry => entry.type === "withdrawal")).toHaveLength(1);
    expect(await reconcileMaturedVaults()).toBe(0);
    await caller().withdraw({ amount: vault.payout, phone: "+256700000000", requestId });
    expect((await caller().account()).wallet.payoutBalance).toBe(MAX_BALANCE - 10000);
  });
  it("skips a larger due vault, credits smaller ones that fit, tracks headroom, and returns only completed count", async () => {
    const now = Date.now();
    const suffix = randomUUID().slice(9);
    const snapshots = [55000, 27000, 27000].map((payout, index) => ({ id: `${String(index).padStart(8, "0")}-${suffix}`, userId: user.id, mode: "sandbox" as const, days: 28, name: "Isolated due snapshot", amount: 25000, payout, startTime: now - 28 * 86_400_000, unlockTime: now - 1, status: "active" as const }));
    await db.insert(vaultWallets).values({ userId: user.id, mode: "sandbox", payoutBalance: MAX_BALANCE - 27000 });
    await db.insert(vaults).values(snapshots);
    expect(await reconcileMaturedVaults()).toBe(1);
    const result = await caller().account();
    expect(result.wallet.payoutBalance).toBe(MAX_BALANCE);
    expect(result.vaults.find(vault => vault.id === snapshots[0]!.id)!.status).toBe("active");
    expect(result.vaults.find(vault => vault.id === snapshots[1]!.id)!.status).toBe("completed");
    expect(result.vaults.find(vault => vault.id === snapshots[2]!.id)!.status).toBe("active");
    expect(result.transactions.filter(entry => entry.type === "maturity")).toHaveLength(1);
    expect(await reconcileMaturedVaults()).toBe(0);
    await caller().withdraw({ amount: 82000, phone: "+256700000000", requestId: randomUUID() });
    expect(await reconcileMaturedVaults()).toBe(2);
    expect((await caller().account()).transactions.filter(entry => entry.type === "maturity")).toHaveLength(3);
    expect(await reconcileMaturedVaults()).toBe(0);
  });
  it("rolls back one problematic owner's maturity without blocking another and logs only whitelisted metadata", async () => {
    await topup(25000);
    const bad = await lockPlan();
    const otherOpenId = `isolated-${randomUUID()}`;
    await db.insert(users).values({ openId: otherOpenId, name: "Other isolated owner" });
    const [other] = await db.select().from(users).where(eq(users.openId, otherOpenId));
    const otherCaller = appRouter.createCaller(context(other!)).vault;
    await otherCaller.topUp({ amount: 25000, phone: "+256700000000", requestId: randomUUID() });
    const good = await otherCaller.lock(lockTerms(28));
    const now = Date.now();
    await db.update(vaults).set({ unlockTime: now - 2 }).where(eq(vaults.id, bad.id));
    await db.update(vaults).set({ unlockTime: now - 1 }).where(eq(vaults.id, good.id));
    const corruptId = randomUUID();
    await db.insert(vaultLedger).values({ id: corruptId, ledgerKey: `sandbox:${user.id}:maturity:${bad.id}`, userId: user.id, mode: "sandbox", type: "maturity", amount: 27000, createdAt: now, status: "isolated-corrupt-fixture", reference: `isolated-${corruptId}`, requestHash: corruptId, vaultId: bad.id });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await reconcileMaturedVaults()).toBe(1);
      const [badSnapshot] = await db.select().from(vaults).where(eq(vaults.id, bad.id));
      const [badWallet] = await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, "sandbox")));
      expect(badSnapshot).toMatchObject({ status: "active", completedAt: null });
      expect(badWallet!.payoutBalance).toBe(0);
      const settled = await otherCaller.account();
      expect(settled.wallet.payoutBalance).toBe(good.payout);
      expect(settled.transactions.filter(entry => entry.type === "maturity")).toHaveLength(1);
      expect(log.mock.calls).toEqual([["Vault maturity reconciliation failed", { userId: user.id, mode: "sandbox", code: "INTERNAL_SERVER_ERROR" }]]);
    } finally {
      await db.delete(vaultLedger).where(eq(vaultLedger.id, corruptId));
      await reconcileMaturedVaults();
    }
    expect((await caller().account()).transactions.filter(entry => entry.type === "maturity")).toHaveLength(1);
    expect(await reconcileMaturedVaults()).toBe(0);
  });
  it("keeps a capped sandbox maturity separate from a fitting live maturity for the same owner", async () => {
    const now = Date.now();
    const sandboxId = randomUUID();
    const liveId = randomUUID();
    await db.insert(vaultWallets).values([{ userId: user.id, mode: "sandbox", payoutBalance: MAX_BALANCE }, { userId: user.id, mode: "live", payoutBalance: 0 }]);
    await db.insert(vaults).values(["sandbox", "live"].map(mode => ({ id: mode === "sandbox" ? sandboxId : liveId, userId: user.id, mode: mode as "sandbox" | "live", days: 28, name: "Isolated mode snapshot", amount: 25000, payout: 27000, startTime: now - 28 * 86_400_000, unlockTime: now - 1, status: "active" as const })));
    expect(await reconcileMaturedVaults()).toBe(1);
    const sandbox = await caller().account();
    expect(sandbox.wallet.payoutBalance).toBe(MAX_BALANCE);
    expect(sandbox.vaults[0]!.status).toBe("active");
    expect(sandbox.transactions).toHaveLength(0);
    vi.stubEnv("KOBO_PAYMENT_MODE", "live");
    const live = await caller().account();
    expect(live.wallet.payoutBalance).toBe(27000);
    expect(live.vaults[0]!.status).toBe("completed");
    expect(live.transactions).toHaveLength(1);
    expect(live.transactions[0]!.status).toBe("credited");
    vi.stubEnv("KOBO_PAYMENT_MODE", "sandbox");
    await caller().withdraw({ amount: 27000, phone: "+256700000000", requestId: randomUUID() });
    expect(await reconcileMaturedVaults()).toBe(1);
    expect((await caller().account()).wallet.payoutBalance).toBe(MAX_BALANCE);
    vi.stubEnv("KOBO_PAYMENT_MODE", "live");
    expect((await caller().account()).wallet.payoutBalance).toBe(27000);
  });
  it("never treats funding as withdrawable or payouts as reinvestable", async () => {
    await topup(100000);
    await expect(caller().withdraw({ amount: 5000, phone: "+256700000000", requestId: randomUUID() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await caller().account()).wallet.fundingBalance).toBe(100000);
  });
  it("segregates all money by mode and fails live payments closed even with credentials", async () => {
    await topup(25000);
    await lockPlan();
    vi.stubEnv("KOBO_PAYMENT_MODE", "live"); vi.stubEnv("KOBO_GATEWAY_KEY", "genuine-looking-but-not-an-implementation");
    const live = await caller().account();
    expect(live.mode).toBe("live");
    expect(live.wallet).toEqual({ fundingBalance: 0, payoutBalance: 0, totalLocked: 0, totalUnlocked: 0 });
    expect(live.vaults).toHaveLength(0); expect(live.transactions).toHaveLength(0);
    await expect(topup(25000)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller().withdraw({ amount: 5000, phone: "+256700000000", requestId: randomUUID() })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect((await caller().catalog()).plans).toEqual([]);
    expect((await admin().adminSettings()).plans.every(plan => !plan.enabled)).toBe(true);
    vi.stubEnv("KOBO_PAYMENT_MODE", "sandbox");
    expect((await caller().account()).wallet.totalLocked).toBe(25000);
    const wallets = await db.select().from(vaultWallets).where(eq(vaultWallets.userId, user.id));
    expect(wallets.map(wallet => wallet.mode).sort()).toEqual(["live", "sandbox"]);
  });
  it("isolates account data by authenticated user and returns numerical admin aggregates", async () => {
    await topup(25000); await lockPlan();
    const [other] = await db.select().from(users).where(sql`${users.id} != ${user.id}`).limit(1);
    const ownVaultId = (await caller().account()).vaults[0]!.id;
    if (other) expect((await appRouter.createCaller(context(other)).vault.account()).vaults.every(vault => vault.id !== ownVaultId)).toBe(true);
    const overview = await admin().adminOverview();
    expect(Object.keys(overview).sort()).toEqual(["activeVaults", "completedVaults", "totalLocked", "users"]);
    expect(Object.values(overview).every(Number.isSafeInteger)).toBe(true);
  });
  it("reports healthy only after real database and migration checks, and HTTP503 on missing migration", async () => {
    expect(await databaseHealth()).toEqual({ status: "healthy", database: "connected", paymentMode: "manual" });
    const response = await fetch(`${base}/api/health`);
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ status: "healthy", database: "connected", paymentMode: "manual" });
    await db.execute(sql`UPDATE __drizzle_migrations SET hash = 'isolated-test-missing' WHERE hash = ${REQUIRED_VAULT_MIGRATION}`);
    try {
      const unhealthy = await fetch(`${base}/api/health`);
      expect(unhealthy.status).toBe(503); expect(await unhealthy.json()).toMatchObject({ status: "unhealthy", database: "unavailable" });
    } finally {
      await db.execute(sql`UPDATE __drizzle_migrations SET hash = ${REQUIRED_VAULT_MIGRATION} WHERE hash = 'isolated-test-missing'`);
    }
  });
  it("validates original raw webhook bytes, persisted reference/amount/currency, and rejects txid proof", async () => {
    vi.stubEnv("KOBO_WEBHOOK_SECRET", "isolated-webhook-secret");
    const result = await topup(25000);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const post = async (body: object | string, signBody?: string, stamp = timestamp) => {
      const raw = typeof body === "string" ? body : JSON.stringify(body);
      const signature = createHmac("sha256", "isolated-webhook-secret").update(`${stamp}.`).update(signBody ?? raw).digest("hex");
      return fetch(`${base}/api/payments/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-kobovalt-timestamp": stamp, "x-kobovalt-signature": signature }, body: raw });
    };
    const event = { reference: result.reference, amount: 25000, currency: "UGX", mode: "sandbox", status: "successful" };
    expect((await post(event)).status).toBe(200); expect((await post(event)).status).toBe(200);
    expect((await caller().account()).wallet.fundingBalance).toBe(25000);
    expect((await post({ ...event, amount: 25001 })).status).toBe(400);
    expect((await post({ ...event, reference: "unknown-payment" })).status).toBe(404);
    expect((await post({ ...event, currency: "USD" })).status).toBe(400);
    expect((await post({ ...event, txid: "not-payment-proof" })).status).toBe(400);
    expect((await post({ ...event, mode: "live" })).status).toBe(503);
    expect((await post(JSON.stringify(event) + " ", JSON.stringify(event))).status).toBe(401);
    expect((await post(event, undefined, String(Number(timestamp) - 301))).status).toBe(401);
    vi.stubEnv("KOBO_WEBHOOK_SECRET", "");
    expect((await post(event)).status).toBe(503);
  });
  it("rejects duplicate/missing package IDs without mutating existing settings", async () => {
    await expect(admin().saveSettings({ plans: DEFAULT_PLANS.map(({ id, ...plan }) => plan), accountName: "Sandbox", phone: "+256700000000" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin().saveSettings({ plans: DEFAULT_PLANS.map(() => DEFAULT_PLANS[0]!), accountName: "Sandbox", phone: "+256700000000" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await admin().adminSettings()).plans).toEqual(DEFAULT_PLANS);
  });
});
