import { bigint, index, int, json, mysqlEnum, mysqlTable, primaryKey, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import type { Plan } from "../shared/vault";
export { authUsers, authSessions, authAccounts, authVerifications, authUserPhones, authRuntimeSecrets } from "../server/kobo-auth-schema";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  /** Current Manus team role, separate from this site's role. */
  teamRole: varchar("teamRole", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

const money = (name: string) => bigint(name, { mode: "number", unsigned: true });
const millis = (name: string) => bigint(name, { mode: "number", unsigned: true });

export const vaultWallets = mysqlTable("vault_wallets", {
  userId: int("userId").notNull().references(() => users.id),
  mode: mysqlEnum("mode", ["sandbox", "live"]).notNull(),
  fundingBalance: money("fundingBalance").notNull().default(0),
  payoutBalance: money("payoutBalance").notNull().default(0),
}, table => [primaryKey({ columns: [table.userId, table.mode] })]);

export const vaults = mysqlTable("vaults", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: int("userId").notNull().references(() => users.id),
  packageId: varchar("packageId", { length: 64 }),
  mode: mysqlEnum("mode", ["sandbox", "live"]).notNull(),
  days: int("days").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  amount: money("amount").notNull(),
  payout: money("payout").notNull(),
  startTime: millis("startTime").notNull(),
  unlockTime: millis("unlockTime").notNull(),
  status: mysqlEnum("status", ["active", "completed"]).notNull().default("active"),
  completedAt: millis("completedAt"),
}, table => [
  index("vault_owner_mode").on(table.userId, table.mode),
  index("vault_maturity").on(table.status, table.unlockTime),
]);

export const vaultLedger = mysqlTable("vault_ledger", {
  id: varchar("id", { length: 64 }).primaryKey(),
  ledgerKey: varchar("ledgerKey", { length: 191 }).notNull(),
  userId: int("userId").notNull().references(() => users.id),
  mode: mysqlEnum("mode", ["sandbox", "live"]).notNull(),
  type: mysqlEnum("type", ["topup", "lock", "maturity", "withdrawal"]).notNull(),
  amount: money("amount").notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("UGX"),
  createdAt: millis("createdAt").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  reference: varchar("reference", { length: 64 }).notNull(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  vaultId: varchar("vaultId", { length: 36 }).references(() => vaults.id),
}, table => [
  uniqueIndex("vault_ledger_key").on(table.ledgerKey),
  uniqueIndex("vault_ledger_reference_mode").on(table.reference, table.mode),
  index("vault_ledger_owner_mode").on(table.userId, table.mode),
]);

export const vaultSettings = mysqlTable("vault_settings", {
  mode: mysqlEnum("mode", ["sandbox", "live"]).primaryKey(),
  accountName: varchar("accountName", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  plans: json("plans").$type<Plan[]>().notNull(),
});


export const vaultPaymentDetails = mysqlTable("vault_payment_details", {
  id: int("id").primaryKey(),
  mtnNumber: varchar("mtnNumber", { length: 32 }).notNull().default(""),
  mtnName: varchar("mtnName", { length: 120 }).notNull().default(""),
  airtelNumber: varchar("airtelNumber", { length: 32 }).notNull().default(""),
  airtelName: varchar("airtelName", { length: 120 }).notNull().default(""),
  instructions: text("instructions").notNull().default(""),
});

export const vaultMoneyRequests = mysqlTable("vault_money_requests", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: int("userId").notNull().references(() => users.id),
  type: mysqlEnum("type", ["deposit", "withdrawal"]).notNull(),
  mode: mysqlEnum("mode", ["sandbox", "live"]).notNull(),
  network: mysqlEnum("network", ["mtn", "airtel"]).notNull(),
  amount: money("amount").notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  registeredName: varchar("registeredName", { length: 120 }),
  transactionId: varchar("transactionId", { length: 100 }),
  requestId: varchar("requestId", { length: 100 }).notNull(),
  payoutTransactionId: varchar("payoutTransactionId", { length: 100 }),
  status: mysqlEnum("status", ["pending", "approved", "rejected", "paid"]).notNull().default("pending"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => [
  uniqueIndex("vault_money_incoming_tx_unique").on(table.transactionId),
  uniqueIndex("vault_money_payout_tx_unique").on(table.payoutTransactionId),
  uniqueIndex("vault_money_user_request_unique").on(table.userId, table.type, table.requestId),
  index("vault_money_status_type").on(table.status, table.type),
  index("vault_money_user_created").on(table.userId, table.createdAt),
]);
