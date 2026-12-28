import { reconcileMaturedVaults } from "./vault.service";

// Reconcile once on startup. Individual account/admin reads also reconcile due
// vaults, so no recurring timer is needed to keep Railway Free awake.
export function startMaturityWorker(reconcile = reconcileMaturedVaults) {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try { await reconcile(); }
    catch { console.error("[Vault worker] Startup reconciliation failed"); }
  };
  void tick();
  return () => { stopped = true; };
}
