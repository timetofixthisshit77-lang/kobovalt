import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { users, vaultMoneyRequests, vaultWallets } from "../drizzle/schema";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { requireDb } from "./vault.service";
import { recordMode } from "./vault.mode";

// This suite can only run against an explicitly provisioned, isolated test DB.
const isolated = process.env.MANUS_WEBDEV_TEST_ACTIVE === "1";
describe.skipIf(!isolated)("manual mobile-money queues (isolated MySQL only)", () => {
  const dbPromise = requireDb();
  let db: Awaited<ReturnType<typeof requireDb>>;
  let user: NonNullable<TrpcContext["user"]>;
  const ctx = (u: TrpcContext["user"] = user): TrpcContext => ({ user: u, req: { headers: {} } as never, res: {} as never });
  const caller = () => appRouter.createCaller(ctx()).vault;
  const admin = () => appRouter.createCaller(ctx({ ...user, role: "admin" })).vault;

  beforeAll(async () => { db = await dbPromise; });
  beforeEach(async () => {
    const openId = `money-test-${randomUUID()}`;
    await db.insert(users).values({ openId, name: "Money Test User", email: "money-test@example.invalid", role: "user" });
    [user] = await db.select().from(users).where(eq(users.openId, openId)) as typeof user[];
  });
  afterAll(async () => { if (db) await db.$client.end(); vi.unstubAllEnvs(); });

  it("deduplicates deposits, credits only on approval once, holds withdrawals, marks paid, refunds once, and enforces admin role", async () => {
    const adminOp = appRouter.createCaller(ctx()).vault;
    await expect(adminOp.adminMoneyRequests()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(adminOp.savePaymentDetails({ mtnNumber: "+256700000000", mtnName: "MTN", airtelNumber: "+256700000001", airtelName: "Airtel", instructions: "Pay" })).rejects.toMatchObject({ code: "FORBIDDEN" });

    const transactionId = `tx-${randomUUID()}`;
    const deposit = { network: "mtn" as const, amount: 12000, phone: "+256700000000", transactionId };
    const first = await caller().submitDeposit(deposit);
    expect(first.status).toBe("pending");
    expect(await caller().submitDeposit(deposit)).toEqual(first);
    const [beforeApproval] = await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, recordMode)));
    expect(beforeApproval?.fundingBalance ?? 0).toBe(0);
    const other = `money-other-${randomUUID()}`;
    await db.insert(users).values({ openId: other, role: "user" });
    const [otherUser] = await db.select().from(users).where(eq(users.openId, other));
    await expect(appRouter.createCaller(ctx(otherUser!)).vault.submitDeposit(deposit)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(admin().approveDeposit({ id: first.id })).resolves.toMatchObject({ status: "approved" });
    await admin().approveDeposit({ id: first.id });
    const [funded] = await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, recordMode)));
    expect(funded!.fundingBalance).toBe(12000);

    await db.insert(vaultWallets).values({ userId: user.id, mode: recordMode, payoutBalance: 20000 }).onDuplicateKeyUpdate({ set: { payoutBalance: 20000 } });
    const withdrawal = await caller().requestWithdrawal({ network: "airtel", amount: 8000, phone: "+256700000002", registeredName: "Test User", requestId: randomUUID() });
    let [held] = await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, recordMode)));
    expect(held!.payoutBalance).toBe(12000);
    await expect(admin().markWithdrawalPaid({ id: withdrawal.id, payoutTransactionId: "payout-ref-1" })).resolves.toMatchObject({ status: "paid" });
    await admin().markWithdrawalPaid({ id: withdrawal.id, payoutTransactionId: "payout-ref-1" });
    held = (await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, recordMode))))[0];
    expect(held!.payoutBalance).toBe(12000);

    const refundable = await caller().requestWithdrawal({ network: "mtn", amount: 5000, phone: "+256700000003", registeredName: "Test User", requestId: randomUUID() });
    await admin().rejectWithdrawal({ id: refundable.id });
    await admin().rejectWithdrawal({ id: refundable.id });
    const [refunded] = await db.select().from(vaultWallets).where(and(eq(vaultWallets.userId, user.id), eq(vaultWallets.mode, recordMode)));
    expect(refunded!.payoutBalance).toBe(12000);
    await expect(admin().markWithdrawalPaid({ id: refundable.id, payoutTransactionId: "payout-ref-2" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
