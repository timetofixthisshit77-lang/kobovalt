import { reconcileMaturedVaults } from "./vault.service";

export const MATURITY_INTERVAL_MS = 15_000;
export function startMaturityWorker(reconcile = reconcileMaturedVaults) {
  let running = false;
  let stopped = false;
  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try { await reconcile(); }
    catch { console.error("[Vault worker] Reconciliation failed; retrying on the next tick"); }
    finally { running = false; }
  };
  // Immediate recovery after every application restart; no external scheduler.
  void tick();
  const timer = setInterval(() => { void tick(); }, MATURITY_INTERVAL_MS);
  timer.unref();
  return () => { stopped = true; clearInterval(timer); };
}
