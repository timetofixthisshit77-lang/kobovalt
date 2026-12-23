import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { lockInput, settingsInput, topUpInput, withdrawInput } from "./vault.validation";
import { account, adminOverview, lock, readSettings, saveSettings, topUp, withdraw } from "./vault.service";

export const vaultRouter = router({
  catalog: publicProcedure.query(async () => {
    const { plans, mode } = await readSettings();
    return { plans: plans.filter(plan => plan.enabled), mode };
  }),
  account: protectedProcedure.query(({ ctx }) => account(ctx.user.id)),
  lock: protectedProcedure.input(lockInput).mutation(({ ctx, input }) => lock(ctx.user.id, input)),
  topUp: protectedProcedure.input(topUpInput).mutation(({ ctx, input }) => topUp(ctx.user.id, input)),
  withdraw: protectedProcedure.input(withdrawInput).mutation(({ ctx, input }) => withdraw(ctx.user.id, input)),
  paymentDetails: protectedProcedure.query(async () => {
    const { accountName, phone, mode } = await readSettings();
    return { accountName, phone, mode };
  }),
  adminSettings: adminProcedure.query(() => readSettings()),
  saveSettings: adminProcedure.input(settingsInput).mutation(({ input }) => saveSettings(input)),
  adminOverview: adminProcedure.query(() => adminOverview()),
});
