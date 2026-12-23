import { describe, expect, it } from "vitest";
import { initialDemo, settleDemo } from "../client/src/lib/demo";
import { calculateTracking } from "../shared/vault";

describe("local sample portfolio", () => {
  it("shows an active principal total matching the sample vaults", () => {
    const data = initialDemo();
    expect(data.mode).toBe("sandbox");
    expect(data.wallet.totalLocked).toBe(
      data.vaults
        .filter(v => v.status === "active")
        .reduce((s, v) => s + v.amount, 0)
    );
    expect(data.wallet.totalUnlocked).toBe(
      data.vaults
        .filter(v => v.status === "completed")
        .reduce((s, v) => s + v.payout, 0)
    );
  });
  it("does not expose an active payout before its exact maturity", () => {
    const data = initialDemo();
    expect(settleDemo(data, data.vaults[0]!.unlockTime - 1)).toBe(data);
  });
  it("settles the full payout once and removes released principal from total locked", () => {
    const data = initialDemo();
    const vault = data.vaults[0]!;
    const settled = settleDemo(data, vault.unlockTime);
    expect(settled.wallet.payoutBalance).toBe(
      data.wallet.payoutBalance + vault.payout
    );
    expect(settled.wallet.totalLocked).toBe(
      data.wallet.totalLocked - vault.amount
    );
    expect(settled.wallet.fundingBalance).toBe(data.wallet.fundingBalance);
    expect(settled.vaults[0]!.status).toBe("completed");
    expect(settleDemo(settled, vault.unlockTime)).toBe(settled);
  });
  it("converts fractional progress to the displayed percentage without granting spendable credit", () => {
    const data = initialDemo();
    const vault = data.vaults[0]!;
    const before = data.wallet.payoutBalance;
    const tracking = calculateTracking(
      vault,
      vault.startTime + (vault.unlockTime - vault.startTime) / 2
    );
    expect(tracking.progress * 100).toBe(50);
    expect(tracking.accrued).toBe(vault.payout / 2);
    expect(data.wallet.payoutBalance).toBe(before);
  });
});
