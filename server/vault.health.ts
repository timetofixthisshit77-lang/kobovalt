import type { Express } from "express";
import { sql } from "drizzle-orm";
import { authAccounts, authRuntimeSecrets, authSessions, authUserPhones, authUsers, authVerifications, vaultLedger, vaultSettings, vaults, vaultWallets } from "../drizzle/schema";
import { paymentMode } from "./vault.mode";
import { requireDb } from "./vault.service";

export const REQUIRED_VAULT_MIGRATION = "206091c6e44b85e9a4e089aba0f21da2a71ceab0b50152156bac7c373fadf390";
export async function databaseHealth() {
  const db = await requireDb();
  await db.execute(sql`SELECT 1 AS connected`);
  const result = await db.execute(sql`SELECT hash FROM __drizzle_migrations WHERE hash = ${REQUIRED_VAULT_MIGRATION} LIMIT 1`);
  const rows = result[0] as unknown as { hash: string }[];
  if (!Array.isArray(rows) || rows[0]?.hash !== REQUIRED_VAULT_MIGRATION) throw new Error("Required vault migration has not been applied");
  // Probe the actual columns as well as migration history; missing tables fail closed.
  await Promise.all([
    db.select().from(vaultWallets).limit(1),
    db.select().from(vaults).limit(1),
    db.select().from(vaultLedger).limit(1),
    db.select().from(vaultSettings).limit(1),
    db.select().from(authUsers).limit(1),
    db.select().from(authSessions).limit(1),
    db.select().from(authAccounts).limit(1),
    db.select().from(authVerifications).limit(1),
    db.select().from(authUserPhones).limit(1),
    db.select().from(authRuntimeSecrets).limit(1),
  ]);
  return { status: "healthy" as const, database: "connected" as const, paymentMode: paymentMode() };
}
export function registerHealth(app: Express) {
  app.get("/api/health", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try { res.status(200).json(await databaseHealth()); }
    catch { res.status(503).json({ status: "unhealthy", database: "unavailable", paymentMode: paymentMode() }); }
  });
}
