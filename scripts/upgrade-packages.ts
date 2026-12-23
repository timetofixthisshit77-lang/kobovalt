import "dotenv/config";
import { bootstrapPackages, requireDb } from "../server/vault.service";

// Explicitly run with: pnpm exec tsx scripts/upgrade-packages.ts
// Upgrades existing sandbox/live package JSON only. Does not seed absent rows,
// recipients, accounts, wallets, transactions, vaults, or production test data.
async function main() {
  const db = await requireDb();
  try {
    const result = await bootstrapPackages();
    console.log(JSON.stringify(result));
  } finally {
    await db.$client.end();
  }
}
main().catch(() => {
  console.error("Package settings upgrade failed; no sensitive database details logged.");
  process.exitCode = 1;
});
