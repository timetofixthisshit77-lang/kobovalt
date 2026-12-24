import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { users, vaultLedger, vaultSettings, vaults, vaultWallets } from "../drizzle/schema";
import { calculatePayout, calculateTracking, DEFAULT_PLANS, MAX_PACKAGE_AMOUNT, tierForDays, type Plan } from "../shared/vault";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";
import { bootstrapPackages, normalizePackages, requireDb } from "./vault.service";

const custom: Plan = { id: "custom-same-28", name: "Custom Saver", tagline: "A separate same-duration package", tier: "medium", days: 28, amount: 10001, interestRate: 5.25, payout: 10526, enabled: true };
const reviewed = (plan: Plan, requestId = randomUUID()) => ({ packageId: plan.id, days: plan.days, expectedAmount: plan.amount, expectedPayout: plan.payout, requestId });
const legacy = [
  { days: 28, name: "Edited legacy name", amount: 25000, payout: 27000, enabled: true },
  { days: 45, name: "Configured forty five", amount: 50000, payout: 55000, enabled: false },
];

describe("package payout math and legacy read compatibility", () => {
  it("calculates full-term returns, converts decimal rates to basis points and rounds UGX only once", () => {
    expect(calculatePayout(10001, 5.25)).toBe(10526);
    expect(calculatePayout(50, 1)).toBe(51);
    expect(calculatePayout(1234567, 0.29)).toBe(1238147);
    expect(calculatePayout(MAX_PACKAGE_AMOUNT, 1000)).toBe(1_100_000_000);
    expect(calculatePayout(25000, 0)).toBe(25000);
    for (const plan of DEFAULT_PLANS) expect(calculatePayout(plan.amount, plan.interestRate)).toBe(plan.payout);
  });
  it("safely clamps invalid draft values without permitting non-finite previews", () => {
    for (const amount of [-1, NaN, Infinity, -Infinity]) expect(calculatePayout(amount, 5)).toBe(0);
    for (const interestRate of [-1, NaN, Infinity, -Infinity]) expect(calculatePayout(25000, interestRate)).toBe(25000);
    expect(calculatePayout(MAX_PACKAGE_AMOUNT + 1, 1001)).toBe(1_100_000_000);
    expect(tierForDays(14)).toBe("short");
    expect(tierForDays(90)).toBe("medium");
    expect(tierForDays(365)).toBe("long");
  });
  it("normalizes legacy fields with stable IDs and preserves configured names, amounts and quotes", () => {
    expect(normalizePackages(legacy)).toEqual([
      { ...legacy[0], id: "kobo-28", tagline: "28-day sandbox package", tier: "short", interestRate: 8 },
      { ...legacy[1], id: "kobo-45", tagline: "45-day sandbox package", tier: "short", interestRate: 10 },
    ]);
    expect(normalizePackages(legacy).map(plan => plan.days)).toEqual([28, 45]);
    expect(normalizePackages(legacy)).toEqual(normalizePackages(legacy));
    expect(normalizePackages([])).toEqual([]);
    expect(normalizePackages([legacy[0], legacy[0]]).map(plan => plan.id)).toEqual(["kobo-28", "kobo-28-2"]);
  });
  it("preserves a non-representable legacy quote on reads, but recomputes modern payout authority", () => {
    const old = { days: 28, name: "Old exact quote", amount: 12345, payout: 12789, enabled: true };
    expect(normalizePackages([old])[0]!.payout).toBe(12789);
    expect(normalizePackages([{ ...custom, payout: 999999 }])[0]!.payout).toBe(10526);
    expect(() => normalizePackages([{ ...custom, interestRate: 5.255 }])).toThrow("Invalid saved package settings");
  });
});

// All database mutations below are available ONLY to the isolated test runner.
const isolated = process.env.MANUS_WEBDEV_TEST_ACTIVE === "1";
describe.skipIf(!isolated)("package administration with isolated real database", () => {
  let db: Awaited<ReturnType<typeof requireDb>>;
  let user: NonNullable<TrpcContext["user"]>;
  const context = (account: TrpcContext["user"]): TrpcContext => ({ user: account, req: { headers: {} } as never, res: {} as never });
  const caller = () => appRouter.createCaller(context(user)).vault;
  const admin = () => appRouter.createCaller(context({ ...user, role: "admin" })).vault;
  const guest = () => appRouter.createCaller(context(null)).vault;
  const save = (plans: Plan[]) => admin().saveSettings({ plans, accountName: "Editable Sandbox Recipient", phone: "+256700000007" });
  const fund = async (amount = 100000) => {
    const request = await caller().submitDeposit({ network: "mtn", amount, phone: "+256700000000", transactionId: randomUUID() });
    await admin().approveDeposit({ id: request.id });
    return request;
  };
  beforeAll(async () => {
    if (!isolated) throw new Error("Isolated runner required");
    db = await requireDb();
  });
  beforeEach(async () => {
    vi.stubEnv("KOBO_PAYMENT_MODE", "sandbox");
    await db.delete(vaultSettings);
    const openId = `isolated-package-${randomUUID()}`;
    await db.insert(users).values({ openId, name: "Package user", role: "user", teamRole: "admin" });
    [user] = await db.select().from(users).where(eq(users.openId, openId)) as typeof user[];
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    if (db) await db.delete(vaultSettings);
  });
  afterAll(async () => { if (db) await db.$client.end(); });

  it("persists creation of a distinct ID with the same duration and ignores supplied payout", async () => {
    const saved = await save([...DEFAULT_PLANS, { ...custom, payout: 1 }]);
    expect(saved.plans).toHaveLength(11);
    expect(saved.plans.filter(plan => plan.days === 28)).toHaveLength(2);
    expect(saved.plans.find(plan => plan.id === custom.id)).toEqual(custom);
    const [row] = await db.select().from(vaultSettings).where(eq(vaultSettings.mode, "sandbox"));
    expect(row!.plans.find(plan => plan.id === custom.id)).toEqual(custom);
    expect((await admin().adminSettings())).toMatchObject({ accountName: "Editable Sandbox Recipient", phone: "+256700000007", mode: "sandbox" });
    await fund();
    const vault = await caller().lock(reviewed(custom));
    expect(vault).toMatchObject({ packageId: custom.id, days: 28, name: custom.name, amount: 10001, payout: 10526 });
    const [snapshot] = await db.select().from(vaults).where(eq(vaults.id, vault.id));
    expect(snapshot!.packageId).toBe(custom.id);
    expect((await caller().account()).wallet.fundingBalance).toBe(89999);
    expect(calculateTracking(vault, vault.startTime).dailyRate).toBe(10526 / 28);
  });
  it("persists every edited field including ID and recomputes payout and daily value immediately", async () => {
    await save([custom]);
    const edited = { ...custom, id: "renamed-package", name: "Renamed Saver", tagline: "Edited full-term sandbox quote", tier: "long" as const, days: 43, amount: 20003, interestRate: 12.34, payout: -100, enabled: true };
    const result = await save([edited]);
    const canonical = { ...edited, payout: calculatePayout(20003, 12.34) };
    expect(result.plans).toEqual([canonical]);
    expect((await admin().adminSettings()).plans).toEqual([canonical]);
    expect((await guest().catalog()).plans).toEqual([canonical]);
    await fund();
    await expect(caller().lock(reviewed(custom))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const vault = await caller().lock(reviewed(canonical));
    expect(vault).toMatchObject({ packageId: edited.id, days: 43, amount: 20003, payout: canonical.payout, name: edited.name });
    expect(calculateTracking(vault, vault.startTime).dailyRate).toBe(canonical.payout / 43);
  });
  it("persists toggle, hides disabled packages publicly, and rejects fresh disabled locks", async () => {
    await save([custom]);
    await fund();
    const request = reviewed(custom);
    const original = await caller().lock(request);
    await save([{ ...custom, enabled: false }]);
    expect((await guest().catalog()).plans).toEqual([]);
    expect((await admin().adminSettings()).plans).toEqual([{ ...custom, enabled: false }]);
    await expect(caller().lock(reviewed(custom))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await caller().lock(request)).toEqual(original);
    await save([custom]);
    expect((await guest().catalog()).plans).toEqual([custom]);
    expect((await caller().lock(reviewed(custom))).id).not.toBe(original.id);
  });
  it("persists deletion of all packages, keeps active snapshots immutable and retries after deletion exactly once", async () => {
    await save([custom]);
    await fund();
    const request = reviewed(custom);
    const original = await caller().lock(request);
    await save([{ ...custom, name: "New name", days: 60, amount: 40000, interestRate: 20, payout: 1 }]);
    expect((await caller().account()).vaults[0]).toEqual(original);
    expect(await caller().lock(request)).toEqual(original);
    await save([]);
    expect((await guest().catalog()).plans).toEqual([]);
    expect((await admin().adminSettings()).plans).toEqual([]);
    await expect(caller().lock(reviewed(custom))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const retries = await Promise.all(Array.from({ length: 6 }, () => caller().lock(request)));
    expect(retries.every(vault => vault.id === original.id)).toBe(true);
    expect((await caller().account()).vaults).toEqual([original]);
    expect((await caller().account()).wallet.fundingBalance).toBe(89999);
    expect(await db.select().from(vaultLedger).where(and(eq(vaultLedger.userId, user.id), eq(vaultLedger.type, "lock")))).toHaveLength(1);
    expect(await bootstrapPackages()).toEqual({ upgradedModes: [] });
    expect((await admin().adminSettings()).plans).toEqual([]);
    vi.spyOn(Date, "now").mockReturnValue(original.unlockTime);
    await Promise.all(Array.from({ length: 4 }, () => caller().account()));
    const settled = await caller().account();
    expect(settled.wallet.payoutBalance).toBe(original.payout);
    expect(settled.transactions.filter(entry => entry.type === "maturity")).toHaveLength(1);
    expect(settled.vaults[0]).toEqual({ ...original, status: "completed" });
  });
  it.each(["days", "expectedAmount", "expectedPayout"] as const)("rejects stale reviewed %s before any debit or lock ledger write", async field => {
    await save([custom]);
    await fund();
    const request = reviewed(custom);
    await expect(caller().lock({ ...request, [field]: request[field] + 1 })).rejects.toMatchObject({ code: "CONFLICT" });
    const account = await caller().account();
    expect(account.wallet.fundingBalance).toBe(100000);
    expect(account.vaults).toEqual([]);
    expect(account.transactions.filter(entry => entry.type === "lock")).toEqual([]);
    expect((await caller().lock(request)).packageId).toBe(custom.id);
  });
  it("hashes package ID as well as every reviewed numeric field for successful retry conflicts", async () => {
    const other = { ...custom, id: "other-same-numbers" };
    await save([custom, other]);
    await fund();
    const request = reviewed(custom);
    await caller().lock(request);
    for (const changed of [
      { packageId: other.id }, { days: custom.days + 1 },
      { expectedAmount: custom.amount + 1 }, { expectedPayout: custom.payout + 1 },
    ]) await expect(caller().lock({ ...request, ...changed })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await caller().account()).wallet.fundingBalance).toBe(89999);
  });
  it.each([1, 3650])("creates and locks custom boundary duration %s", async days => {
    const plan = { ...custom, id: `boundary-${days}`, days };
    await save([plan]);
    await fund();
    const vault = await caller().lock(reviewed(plan));
    expect(vault.unlockTime - vault.startTime).toBe(days * 86_400_000);
    expect(vault.days).toBe(days);
  });
  it("rejects non-admin creation/edit/toggle/delete without trusting team role or payload role", async () => {
    await save([custom]);
    const values = { accountName: "Unauthorized", phone: "+256700000008" };
    for (const plans of [[...DEFAULT_PLANS, custom], [{ ...custom, name: "Bad edit" }], [{ ...custom, enabled: false }], []]) {
      await expect(caller().saveSettings({ ...values, plans })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(guest().saveSettings({ ...values, plans })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller().saveSettings({ ...values, plans: [], role: "admin" } as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await admin().adminSettings()).plans).toEqual([custom]);
  });
  it("keeps historical nullable package snapshots readable with their original quote", async () => {
    const now = Date.now();
    const snapshot = { id: randomUUID(), userId: user.id, packageId: null, mode: "sandbox" as const, name: "Original historical name", days: 28, amount: 25000, payout: 27000, startTime: now, unlockTime: now + 28 * 86_400_000, status: "active" as const };
    await db.insert(vaults).values(snapshot);
    await save([]);
    expect((await caller().account()).vaults).toEqual([{ id: snapshot.id, packageId: null, name: snapshot.name, days: 28, amount: 25000, payout: 27000, startTime: snapshot.startTime, unlockTime: snapshot.unlockTime, status: "active" }]);
  });
  it("locks the maximum safe principal/rate and rejects server-invalid edits without changing settings", async () => {
    const maximum = { ...custom, amount: MAX_PACKAGE_AMOUNT, interestRate: 1000, payout: 1_100_000_000 };
    await save([maximum]);
    await fund(MAX_PACKAGE_AMOUNT);
    const vault = await caller().lock(reviewed(maximum));
    expect(vault.payout).toBe(1_100_000_000);
    expect((await caller().account()).wallet.fundingBalance).toBe(0);
    await expect(save([{ ...maximum, amount: MAX_PACKAGE_AMOUNT + 1 }])).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await admin().adminSettings()).plans).toEqual([maximum]);
    const highReturn = { ...custom, amount: 10000, interestRate: 4900, payout: 500000 };
    await save([highReturn]);
    expect((await admin().adminSettings()).plans).toEqual([highReturn]);
  });
  it("reads legacy settings without writes, upgrades existing modes once, preserves recipients and edits", async () => {
    expect(await bootstrapPackages()).toEqual({ upgradedModes: [] });
    await db.insert(vaultSettings).values([
      { mode: "sandbox", accountName: "Saved sandbox recipient", phone: "+256700000011", plans: legacy as unknown as Plan[] },
      { mode: "live", accountName: "Saved live recipient", phone: "+256700000012", plans: legacy as unknown as Plan[] },
    ]);
    expect((await admin().adminSettings()).plans).toEqual(normalizePackages(legacy));
    const [unmodified] = await db.select().from(vaultSettings).where(eq(vaultSettings.mode, "sandbox"));
    expect(unmodified!.plans).toEqual(legacy);
    expect(await bootstrapPackages()).toEqual({ upgradedModes: ["sandbox", "live"] });
    for (const mode of ["sandbox", "live"] as const) {
      vi.stubEnv("KOBO_PAYMENT_MODE", mode);
      const settings = await admin().adminSettings();
      expect(settings.plans.map(plan => plan.days)).toEqual([14, 28, 45, 150]);
      expect(settings.plans.find(plan => plan.id === "kobo-28")).toMatchObject({ name: "Edited legacy name", amount: 25000, payout: 27000, interestRate: 8 });
      expect(settings.plans.filter(plan => [14, 150].includes(plan.days)).every(plan => plan.enabled === (mode === "sandbox"))).toBe(true);
      expect(settings.accountName).toBe(`Saved ${mode} recipient`);
      expect(settings.phone).toBe(mode === "sandbox" ? "+256700000011" : "+256700000012");
    }
    expect(await db.select().from(vaultWallets).where(eq(vaultWallets.userId, user.id))).toEqual([]);
    expect(await bootstrapPackages()).toEqual({ upgradedModes: [] });
    vi.stubEnv("KOBO_PAYMENT_MODE", "sandbox");
    const settings = await admin().adminSettings();
    await save(settings.plans.filter(plan => ![14, 150].includes(plan.days)));
    expect(await bootstrapPackages()).toEqual({ upgradedModes: [] });
    expect((await admin().adminSettings()).plans.map(plan => plan.days)).toEqual([28, 45]);
  });
  it("keeps configured package arrays and funding isolated between sandbox and live modes", async () => {
    await save([custom]);
    await fund();
    vi.stubEnv("KOBO_PAYMENT_MODE", "live");
    expect((await guest().catalog()).plans).toEqual([]);
    await save([{ ...custom, id: "live-custom", enabled: false }]);
    expect((await admin().adminSettings()).plans).toEqual([{ ...custom, id: "live-custom", enabled: false }]);
    expect((await caller().account()).wallet.fundingBalance).toBe(0);
    vi.stubEnv("KOBO_PAYMENT_MODE", "sandbox");
    expect((await guest().catalog()).plans).toEqual([custom]);
    expect((await caller().account()).wallet.fundingBalance).toBe(100000);
  });
});
