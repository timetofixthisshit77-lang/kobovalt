import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { users, vaultLedger, vaultMoneyRequests, vaultPaymentDetails, vaultSettings, vaults, vaultWallets } from "../drizzle/schema";
import { calculateInterestRate, DEFAULT_PLANS, tierForDays, type AccountResponse, type AdminOverviewResponse, type AdminSettingsResponse, type PaymentMode, type Plan, type Transaction, type Vault } from "../shared/vault";
import { getDb } from "./db";
import { paymentMode } from "./vault.mode";
import { lockInput, MAX_BALANCE, MAX_MONEY, paymentDetailsInput, planInput, requestWithdrawalInput, settingsInput, submitDepositInput, type LockInput, type SettingsInput } from "./vault.validation";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type VaultRow = typeof vaults.$inferSelect;
type LedgerRow = typeof vaultLedger.$inferSelect;
const DAY_MS = 86_400_000;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const keyFor = (userId: number, mode: PaymentMode, type: string, requestId: string) => `${mode}:${userId}:${type}:${hash(requestId)}`;
const conflict = () => new TRPCError({ code: "CONFLICT", message: "This requestId was already used for a different request" });
function affected(result: unknown): number {
  const header = Array.isArray(result) ? result[0] : result;
  return Number((header as { affectedRows?: number })?.affectedRows ?? 0);
}
function isDeadlock(error: unknown): boolean {
  let current = error;
  for (let i = 0; i < 5 && current && typeof current === "object"; i++) {
    const entry = current as { code?: string; errno?: number; cause?: unknown };
    if (entry.code === "ER_LOCK_DEADLOCK" || entry.errno === 1213) return true;
    current = entry.cause;
  }
  return false;
}
export async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Database unavailable" });
  return db;
}
async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await requireDb();
  for (let attempt = 0; ; attempt++) {
    try { return await db.transaction(work); }
    catch (error) {
      // Deadlock victims are rolled back by MySQL. Never retry ambiguous writes/connection loss.
      if (attempt >= 2 || !isDeadlock(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}
const owner = (userId: number, mode: PaymentMode) => and(eq(vaultWallets.userId, userId), eq(vaultWallets.mode, mode));
async function lockedWallet(tx: Tx, userId: number, mode: PaymentMode) {
  await tx.insert(vaultWallets).values({ userId, mode }).onDuplicateKeyUpdate({ set: { userId: sql`${vaultWallets.userId}` } });
  const [wallet] = await tx.select().from(vaultWallets).where(owner(userId, mode)).for("update");
  if (!wallet) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Wallet missing" });
  return wallet;
}
export function toVault(row: VaultRow): Vault {
  return { id: row.id, packageId: row.packageId ?? null, days: row.days, amount: row.amount, payout: row.payout, startTime: row.startTime, unlockTime: row.unlockTime, status: row.status, name: row.name };
}
function toTransaction(row: LedgerRow): Transaction {
  return { id: row.id, type: row.type, amount: row.amount, createdAt: row.createdAt, status: row.status };
}
async function previous(tx: Tx, ledgerKey: string, requestHash: string) {
  // Locking reads see the latest committed row, not a snapshot established before
  // this transaction waited for the wallet lock (MySQL/TiDB repeatable-read).
  const [entry] = await tx.select().from(vaultLedger).where(eq(vaultLedger.ledgerKey, ledgerKey)).limit(1).for("update");
  if (entry && entry.requestHash !== requestHash) throw conflict();
  return entry;
}
async function credit(tx: Tx, userId: number, mode: PaymentMode, field: "fundingBalance" | "payoutBalance", amount: number) {
  const column = vaultWallets[field];
  const result = await tx.update(vaultWallets).set({ [field]: sql`${column} + ${amount}` }).where(and(owner(userId, mode), lte(column, MAX_BALANCE - amount)));
  if (affected(result) !== 1) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Wallet balance limit exceeded" });
}
async function debit(tx: Tx, userId: number, mode: PaymentMode, field: "fundingBalance" | "payoutBalance", amount: number) {
  const column = vaultWallets[field];
  const result = await tx.update(vaultWallets).set({ [field]: sql`${column} - ${amount}` }).where(and(owner(userId, mode), gte(column, amount)));
  if (affected(result) !== 1) throw new TRPCError({ code: "BAD_REQUEST", message: field === "fundingBalance" ? "Insufficient funding balance. Payouts cannot be reinvested." : "Insufficient payout balance. Active vaults cannot be accessed early." });
}
// Called only AFTER locking the same wallet row used by all spending paths.
async function matureLocked(tx: Tx, userId: number, mode: PaymentMode, now: number) {
  const [wallet] = await tx.select().from(vaultWallets).where(owner(userId, mode)).for("update");
  if (!wallet) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Wallet missing" });
  let headroom = MAX_BALANCE - wallet.payoutBalance;
  let completed = 0;
  const due = await tx.select().from(vaults).where(and(eq(vaults.userId, userId), eq(vaults.mode, mode), eq(vaults.status, "active"), lte(vaults.unlockTime, now))).orderBy(asc(vaults.id)).for("update");
  for (const vault of due) {
    // Leave the snapshot and ledger untouched until existing payouts free room.
    // A large deferred payout must not block smaller due vaults for this owner.
    if (vault.payout > headroom) continue;
    const ledgerKey = `${mode}:${userId}:maturity:${vault.id}`;
    const result = await tx.update(vaults).set({ status: "completed", completedAt: now }).where(and(eq(vaults.id, vault.id), eq(vaults.status, "active"), lte(vaults.unlockTime, now)));
    if (affected(result) !== 1) continue;
    // Unique ledger key + status guard + wallet lock + atomic transaction: exactly once.
    await tx.insert(vaultLedger).values({
      id: hash(ledgerKey), ledgerKey, userId, mode, type: "maturity", amount: vault.payout,
      currency: "UGX", createdAt: vault.unlockTime, status: mode === "sandbox" ? "sandbox_credited" : "credited",
      reference: `maturity-${vault.id}`, requestHash: hash(vault.id), vaultId: vault.id,
    });
    await credit(tx, userId, mode, "payoutBalance", vault.payout);
    headroom -= vault.payout;
    completed++;
  }
  return completed;
}

function isLegacyPackage(value: unknown): boolean {
  if (!value || typeof value !== "object") return true;
  const plan = value as Record<string, unknown>;
  return plan.id == null || plan.tagline == null || plan.tier == null || plan.interestRate == null;
}

// Read compatibility only: never append defaults here, so deleting even every
// package stays deleted. Legacy configured amounts and payouts remain visible.
export function normalizePackages(values: unknown): Plan[] {
  if (!Array.isArray(values) || values.length > 100) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Invalid saved package settings" });
  const ids = new Set<string>();
  return values.map((value: unknown) => {
    if (!value || typeof value !== "object") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Invalid saved package settings" });
    const raw = value as Record<string, unknown>;
    const legacy = isLegacyPackage(raw);
    const days = raw.days as number;
    const defaultPlan = DEFAULT_PLANS.find(plan => plan.days === days);
    let id = typeof raw.id === "string" ? raw.id : `kobo-${days}`;
    if (raw.id == null) {
      const base = id;
      for (let suffix = 2; ids.has(id); suffix++) id = `${base}-${suffix}`;
    }
    const amount = raw.amount as number;
    const payout = raw.payout as number;
    const interestRate = Number.isSafeInteger(payout) && payout >= amount
      ? calculateInterestRate(amount, payout)
      : raw.interestRate;
    const parsed = planInput.safeParse({
      id, name: raw.name ?? defaultPlan?.name ?? `${days}-day package`,
      tagline: raw.tagline ?? `${days}-day sandbox package`, tier: raw.tier ?? tierForDays(days),
      days, amount, payout, interestRate, enabled: raw.enabled,
    });
    if (!parsed.success || ids.has(id)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Invalid saved package settings" });
    ids.add(id);
    // Preserve stored maturity payout exactly and derive the legacy rate internally.
    if (Number.isSafeInteger(payout) && payout >= amount && payout <= MAX_MONEY && payout <= MAX_BALANCE) {
      return { ...parsed.data, payout, interestRate: calculateInterestRate(amount, payout) };
    }
    return parsed.data;
  }).sort((a, b) => a.days - b.days || a.id.localeCompare(b.id));
}

// Explicit, finite migration for EXISTING settings only, in both payment modes.
// No wallet, vault, ledger, recipient or absent settings row is created/modified.
// A modern array (including []) is never extended after the first legacy upgrade.
export async function bootstrapPackages(): Promise<{ upgradedModes: PaymentMode[] }> {
  return transaction(async tx => {
    const upgradedModes: PaymentMode[] = [];
    for (const mode of ["sandbox", "live"] as const) {
      const [saved] = await tx.select().from(vaultSettings).where(eq(vaultSettings.mode, mode)).limit(1).for("update");
      if (!saved || !saved.plans.some(isLegacyPackage)) continue;
      const normalized = normalizePackages(saved.plans);
      for (const days of [14, 150]) {
        if (!normalized.some(plan => plan.days === days)) {
          const plan = DEFAULT_PLANS.find(plan => plan.days === days)!;
          if (!normalized.some(existing => existing.id === plan.id)) normalized.push({ ...plan, enabled: mode === "sandbox" });
        }
      }
      // Fresh settings always use exact canonical amount/rate math. For legacy
      // quotes not expressible with two decimals, this rounds the derived rate.
      const plans = normalized.map(plan => planInput.parse(plan)).sort((a, b) => a.days - b.days || a.id.localeCompare(b.id));
      await tx.update(vaultSettings).set({ plans }).where(eq(vaultSettings.mode, mode));
      upgradedModes.push(mode);
    }
    return { upgradedModes };
  });
}

export async function readSettings(mode: PaymentMode = paymentMode(), connection?: Tx | Db): Promise<AdminSettingsResponse> {
  const db = connection ?? await requireDb();
  const query = db.select().from(vaultSettings).where(eq(vaultSettings.mode, mode)).limit(1);
  // Locks fresh settings against concurrent admin edits. This is a current read
  // even if a wallet lock established an earlier repeatable-read snapshot.
  const [saved] = await (connection ? query.for("update") : query);
  if (saved) return { plans: normalizePackages(saved.plans), accountName: saved.accountName, phone: saved.phone, mode };
  return {
    plans: DEFAULT_PLANS.map(plan => ({ ...plan, enabled: mode === "sandbox" && plan.enabled })),
    accountName: mode === "sandbox" ? "KoboValt Sandbox" : "Live payments unavailable",
    phone: mode === "sandbox" ? "+256 700 000 000" : "",
    mode,
  };
}
export async function saveSettings(input: unknown): Promise<AdminSettingsResponse> {
  const parsed = settingsInput.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new TRPCError({ code: "BAD_REQUEST", message: details || "Invalid package settings" });
  }
  const mode = paymentMode();
  const values = {
    ...parsed.data,
    plans: [...parsed.data.plans].map(plan => ({
      ...plan,
      amount: plan.amount,
      payout: plan.payout,
      interestRate: calculateInterestRate(plan.amount, plan.payout),
    })).sort((a, b) => a.days - b.days || a.id.localeCompare(b.id)),
    mode,
  };
  const db = await requireDb();
  try {
    await db.insert(vaultSettings).values(values).onDuplicateKeyUpdate({
      set: { plans: values.plans, accountName: values.accountName, phone: values.phone },
    });
  } catch (error) {
    console.error("[Vault] Package settings save failed", {
      mode,
      code: (error as { code?: string })?.code ?? "UNKNOWN",
    });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "MySQL could not save package settings. Please retry." });
  }
  return values;
}

  const parsed = settingsInput.safeParse(input);
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid package settings" });
  const mode = paymentMode();
  const values = { ...parsed.data, plans: [...parsed.data.plans].sort((a, b) => a.days - b.days || a.id.localeCompare(b.id)), mode };
  const db = await requireDb();
  await db.insert(vaultSettings).values(values).onDuplicateKeyUpdate({ set: { plans: values.plans, accountName: values.accountName, phone: values.phone } });
  return values;
}
export async function account(userId: number): Promise<AccountResponse> {
  const mode = paymentMode();
  return transaction(async tx => {
    await lockedWallet(tx, userId, mode);
    const serverTime = Date.now();
    await matureLocked(tx, userId, mode, serverTime);
    const [wallet] = await tx.select().from(vaultWallets).where(owner(userId, mode)).for("update");
    const rows = await tx.select().from(vaults).where(and(eq(vaults.userId, userId), eq(vaults.mode, mode))).orderBy(desc(vaults.startTime), asc(vaults.id)).for("update");
    const entries = await tx.select().from(vaultLedger).where(and(eq(vaultLedger.userId, userId), eq(vaultLedger.mode, mode))).orderBy(desc(vaultLedger.createdAt), asc(vaultLedger.id)).for("update");
    const moneyRequests = await tx.select().from(vaultMoneyRequests)
      .where(and(eq(vaultMoneyRequests.userId, userId), eq(vaultMoneyRequests.mode, mode)))
      .orderBy(desc(vaultMoneyRequests.createdAt)).for("update");
    const transactions = [
      ...entries.map(toTransaction),
      ...moneyRequests.map(request => ({
        id: request.id,
        type: request.type === "deposit" ? "topup" as const : "withdrawal" as const,
        amount: request.amount,
        createdAt: request.createdAt.getTime(),
        status: request.status,
      })),
    ].sort((a, b) => b.createdAt - a.createdAt);
    const totalLocked = rows.filter(vault => vault.status === "active").reduce((sum, vault) => sum + vault.amount, 0);
    const totalUnlocked = rows.filter(vault => vault.status === "completed").reduce((sum, vault) => sum + vault.payout, 0);
    if (![totalLocked, totalUnlocked].every(Number.isSafeInteger)) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Account totals exceed safe integer range" });
    return { wallet: { fundingBalance: wallet!.fundingBalance, payoutBalance: wallet!.payoutBalance, totalLocked, totalUnlocked }, vaults: rows.map(toVault), transactions, mode, serverTime };
  });
}
export async function lock(userId: number, input: LockInput): Promise<Vault> {
  const parsed = lockInput.safeParse(input);
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid lock terms" });
  input = parsed.data;
  const mode = paymentMode();
  return transaction(async tx => {
    await lockedWallet(tx, userId, mode);
    const now = Date.now();
    const ledgerKey = keyFor(userId, mode, "lock", input.requestId);
    const requestHash = hash(JSON.stringify({ packageId: input.packageId, days: input.days, expectedAmount: input.expectedAmount, expectedPayout: input.expectedPayout }));
    const existing = await previous(tx, ledgerKey, requestHash);
    if (existing) {
      const [vault] = await tx.select().from(vaults).where(eq(vaults.id, existing.vaultId!)).for("update");
      if (!vault) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Vault snapshot missing" });
      return toVault(vault);
    }
    await matureLocked(tx, userId, mode, now);
    const settings = await readSettings(mode, tx);
    const plan = settings.plans.find(plan => plan.id === input.packageId && plan.enabled);
    if (!plan) throw new TRPCError({ code: "BAD_REQUEST", message: "This plan is unavailable" });
    if (plan.days !== input.days || plan.amount !== input.expectedAmount || plan.payout !== input.expectedPayout) {
      throw new TRPCError({ code: "CONFLICT", message: "This plan changed. Close the dialog, refresh the terms, and confirm again." });
    }
    await debit(tx, userId, mode, "fundingBalance", plan.amount);
    const vault = { id: randomUUID(), packageId: plan.id, userId, mode, days: plan.days, name: plan.name, amount: plan.amount, payout: plan.payout, startTime: now, unlockTime: now + plan.days * DAY_MS, status: "active" as const };
    await tx.insert(vaults).values(vault);
    await tx.insert(vaultLedger).values({ id: hash(ledgerKey), ledgerKey, userId, mode, type: "lock", amount: plan.amount, currency: "UGX", createdAt: now, status: mode === "sandbox" ? "sandbox_locked" : "locked", reference: `lock-${vault.id}`, requestHash, vaultId: vault.id });
    return toVault({ ...vault, completedAt: null });
  });
}
export async function reconcileMaturedVaults(): Promise<number> {
  const db = await requireDb();
  // Each tick recovers due snapshots in BOTH modes, without ever mixing their wallets.
  const due = await db.select({ userId: vaults.userId, mode: vaults.mode }).from(vaults).where(and(eq(vaults.status, "active"), lte(vaults.unlockTime, Date.now()))).orderBy(asc(vaults.unlockTime)).limit(200);
  const owners = new Map(due.map(row => [`${row.mode}:${row.userId}`, row]));
  let completed = 0;
  for (const row of owners.values()) {
    try {
      completed += await transaction(async tx => {
        await lockedWallet(tx, row.userId, row.mode);
        return matureLocked(tx, row.userId, row.mode, Date.now());
      });
    } catch (error) {
      // Never log raw database errors, SQL, payment details or request payloads.
      const allowedCodes = ["BAD_REQUEST", "CONFLICT", "PRECONDITION_FAILED", "SERVICE_UNAVAILABLE", "INTERNAL_SERVER_ERROR"];
      const code = error instanceof TRPCError && allowedCodes.includes(error.code) ? error.code : "INTERNAL_SERVER_ERROR";
      console.error("Vault maturity reconciliation failed", { userId: row.userId, mode: row.mode, code });
    }
  }
  return completed;
}
export async function adminOverview(): Promise<AdminOverviewResponse> {
  await reconcileMaturedVaults();
  const db = await requireDb();
  const mode = paymentMode();
  const [userCount] = await db.select({ value: sql<number>`count(*)` }).from(users);
  const [totals] = await db.select({
    activeVaults: sql<number>`coalesce(sum(case when ${vaults.status} = 'active' then 1 else 0 end), 0)`,
    completedVaults: sql<number>`coalesce(sum(case when ${vaults.status} = 'completed' then 1 else 0 end), 0)`,
    totalLocked: sql<number>`coalesce(sum(case when ${vaults.status} = 'active' then ${vaults.amount} else 0 end), 0)`,
  }).from(vaults).where(eq(vaults.mode, mode));
  const result = { users: Number(userCount!.value), activeVaults: Number(totals!.activeVaults), totalLocked: Number(totals!.totalLocked), completedVaults: Number(totals!.completedVaults) };
  if (!Object.values(result).every(Number.isSafeInteger)) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Overview totals exceed safe integer range" });
  return result;
}

export async function paymentDetails() {
  const db = await requireDb();
  const [row] = await db.select().from(vaultPaymentDetails).where(eq(vaultPaymentDetails.id, 1)).limit(1);
  return row
    ? { mtnNumber: row.mtnNumber, mtnName: row.mtnName, airtelNumber: row.airtelNumber, airtelName: row.airtelName, instructions: row.instructions }
    : { mtnNumber: "", mtnName: "", airtelNumber: "", airtelName: "", instructions: "" };
}
export async function savePaymentDetails(input: unknown) {
  const parsed = paymentDetailsInput.safeParse(input);
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid payment details" });
  const db = await requireDb();
  await db.insert(vaultPaymentDetails).values({ id: 1, ...parsed.data }).onDuplicateKeyUpdate({ set: parsed.data });
  return parsed.data;
}
function duplicateKey(error: unknown): boolean {
  let current = error;
  for (let attempt = 0; attempt < 4 && current; attempt++) {
    const item = current as { code?: string; errno?: number; cause?: unknown };
    if (item.code === "ER_DUP_ENTRY" || item.errno === 1062) return true;
    current = item.cause;
  }
  return false;
}
export async function submitDeposit(userId: number, input: unknown) {
  const parsed = submitDepositInput.safeParse(input);
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid deposit request" });
  const id = randomUUID();
  const db = await requireDb();
  try {
    await db.insert(vaultMoneyRequests).values({
      id, userId, type: "deposit", mode: paymentMode(), ...parsed.data,
      requestId: parsed.data.transactionId, status: "pending",
    });
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    const [prior] = await db.select().from(vaultMoneyRequests)
      .where(eq(vaultMoneyRequests.transactionId, parsed.data.transactionId)).limit(1);
    if (prior && prior.userId === userId && prior.amount === parsed.data.amount &&
      prior.phone === parsed.data.phone && prior.network === parsed.data.network) {
      return { id: prior.id, status: prior.status };
    }
    throw new TRPCError({ code: "CONFLICT", message: "Transaction ID already submitted" });
  }
  return { id, status: "pending" as const };
}
export async function requestWithdrawal(userId: number, input: unknown) {
  const parsed = requestWithdrawalInput.safeParse(input);
  if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid withdrawal request" });
  const mode = paymentMode();
  const id = randomUUID();
  return transaction(async tx => {
    await lockedWallet(tx, userId, mode);
    await matureLocked(tx, userId, mode, Date.now());
    const [prior] = await tx.select().from(vaultMoneyRequests)
      .where(and(eq(vaultMoneyRequests.userId, userId), eq(vaultMoneyRequests.type, "withdrawal"), eq(vaultMoneyRequests.requestId, parsed.data.requestId)))
      .limit(1).for("update");
    if (prior) {
      if (prior.amount !== parsed.data.amount || prior.phone !== parsed.data.phone ||
        prior.network !== parsed.data.network || prior.registeredName !== parsed.data.registeredName) throw conflict();
      return { id: prior.id, status: prior.status };
    }
    await debit(tx, userId, mode, "payoutBalance", parsed.data.amount);
    await tx.insert(vaultMoneyRequests).values({ id, userId, type: "withdrawal", mode, ...parsed.data, status: "pending" });
    return { id, status: "pending" as const };
  });
}
export async function adminMoneyRequests() {
  const db = await requireDb();
  const rows = await db.select({ request: vaultMoneyRequests, name: users.name, email: users.email })
    .from(vaultMoneyRequests).innerJoin(users, eq(users.id, vaultMoneyRequests.userId))
    .orderBy(desc(vaultMoneyRequests.createdAt));
  const all = rows.map(row => ({ ...row.request, requester: { name: row.name, email: row.email } }));
  return {
    pendingDeposits: all.filter(row => row.type === "deposit" && row.status === "pending"),
    pendingWithdrawals: all.filter(row => row.type === "withdrawal" && row.status === "pending"),
    history: all.filter(row => row.status !== "pending"),
  };
}
async function transitionRequest(
  id: string,
  type: "deposit" | "withdrawal",
  status: "approved" | "rejected" | "paid",
  payoutTransactionId?: string,
) {
  return transaction(async tx => {
    const [request] = await tx.select().from(vaultMoneyRequests)
      .where(and(eq(vaultMoneyRequests.id, id), eq(vaultMoneyRequests.type, type)))
      .limit(1).for("update");
    if (!request) throw new TRPCError({ code: "NOT_FOUND", message: "Money request not found" });
    if (request.status !== "pending") {
      const sameTransition = request.status === status &&
        (status !== "paid" || request.payoutTransactionId === payoutTransactionId);
      if (sameTransition) return request;
      throw new TRPCError({ code: "CONFLICT", message: "Request is no longer pending" });
    }
    if (status === "paid" && !payoutTransactionId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Payout transaction reference is required" });
    }
    await lockedWallet(tx, request.userId, request.mode);
    if (type === "deposit" && status === "approved") {
      await credit(tx, request.userId, request.mode, "fundingBalance", request.amount);
    }
    if (type === "withdrawal" && status === "rejected") {
      await credit(tx, request.userId, request.mode, "payoutBalance", request.amount);
    }
    try {
      const result = await tx.update(vaultMoneyRequests)
        .set({ status, ...(payoutTransactionId ? { payoutTransactionId } : {}) })
        .where(and(eq(vaultMoneyRequests.id, id), eq(vaultMoneyRequests.status, "pending")));
      if (affected(result) !== 1) throw new TRPCError({ code: "CONFLICT", message: "Request is no longer pending" });
    } catch (error) {
      if (duplicateKey(error)) throw new TRPCError({ code: "CONFLICT", message: "Payout transaction ID already recorded" });
      throw error;
    }
    return { ...request, status, payoutTransactionId: payoutTransactionId ?? request.payoutTransactionId };
  });
}
export const approveDeposit = (id: string) => transitionRequest(id, "deposit", "approved");
export const rejectDeposit = (id: string) => transitionRequest(id, "deposit", "rejected");
export const markWithdrawalPaid = (id: string, payoutTransactionId: string) => transitionRequest(id, "withdrawal", "paid", payoutTransactionId);
export const rejectWithdrawal = (id: string) => transitionRequest(id, "withdrawal", "rejected");
