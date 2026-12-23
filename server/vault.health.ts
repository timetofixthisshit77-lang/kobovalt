import type { Express } from "express";
import { sql } from "drizzle-orm";
import { authAccounts, authRuntimeSecrets, authSessions, authUserPhones, authUsers, authVerifications, vaultLedger, vaultMoneyRequests, vaultPaymentDetails, vaultSettings, vaults, vaultWallets } from "../drizzle/schema";
import { paymentMode } from "./vault.mode";
import { requireDb } from "./vault.service";

export const REQUIRED_VAULT_MIGRATION = "206091c6e44b85e9a4e089aba0f21da2a71ceab0b50152156bac7c373fadf390";
export const REQUIRED_MANUAL_MONEY_REQUESTS_MIGRATION = "89e60915b6d435da61c6b784727f3f42c3d91e4561085b98426c8a915a85168c";
export async function databaseHealth() {
  const db = await requireDb();
  await db.execute(sql`SELECT 1 AS connected`);
  const result = await db.execute(sql`SELECT hash FROM __drizzle_migrations WHERE hash = ${REQUIRED_VAULT_MIGRATION} OR hash = ${REQUIRED_MANUAL_MONEY_REQUESTS_MIGRATION}`);
  const rows = result[0] as unknown as { hash: string }[];
  const applied = new Set(Array.isArray(rows) ? rows.map(row => row.hash) : []);
  if (![REQUIRED_VAULT_MIGRATION, REQUIRED_MANUAL_MONEY_REQUESTS_MIGRATION].every(hash => applied.has(hash))) throw new Error("Required vault migration has not been applied");
  // Probe the actual columns as well as migration history; missing tables fail closed.
  await Promise.all([
    db.select().from(vaultWallets).limit(1),
    db.select().from(vaults).limit(1),
    db.select().from(vaultLedger).limit(1),
    db.select().from(vaultMoneyRequests).limit(1),
    db.select().from(vaultPaymentDetails).limit(1),
    db.select().from(vaultSettings).limit(1),
    db.select().from(authUsers).limit(1),
    db.select().from(authSessions).limit(1),
    db.select().from(authAccounts).limit(1),
    db.select().from(authVerifications).limit(1),
    db.select().from(authUserPhones).limit(1),
    db.select().from(authRuntimeSecrets).limit(1),
  ]);
  return { status: "healthy" as const, database: "connected" as const, paymentMode: "manual" as const };
}
export function registerHealth(app: Express) {
  app.get("/api/health", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try { res.status(200).json(await databaseHealth()); }
    catch { res.status(503).json({ status: "unhealthy", database: "unavailable", paymentMode: "manual" as const }); }
  });
}
