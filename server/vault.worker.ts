import { reconcileMaturedVaults } from "./vault.service";

// Runs once per process start. There is deliberately no timer, so an idle app
// makes no database traffic and can sleep. Due vaults are also settled whenever
// an account is read or spent from, and when the admin overview is opened.
export async function recoverMaturedVaults(reconcile = reconcileMaturedVaults): Promise<void> {
  try { await reconcile(); }
  catch { console.error("[Vault worker] Startup reconciliation failed; vaults will settle on next access"); }
}
