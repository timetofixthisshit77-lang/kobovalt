import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { lockInput, settingsInput, paymentDetailsInput, submitDepositInput, requestWithdrawalInput, requestIdOnly, markPaidInput } from "./vault.validation";
import { account, adminOverview, readSettings, saveSettings, lock, paymentDetails, savePaymentDetails, submitDeposit, requestWithdrawal, adminMoneyRequests, approveDeposit, rejectDeposit, markWithdrawalPaid, rejectWithdrawal } from "./vault.service";

export const vaultRouter = router({
  catalog: publicProcedure.query(async () => { const { plans, mode } = await readSettings(); return { plans: plans.filter(plan => plan.enabled), mode }; }),
  account: protectedProcedure.query(({ ctx }) => account(ctx.user.id)),
  lock: protectedProcedure.input(lockInput).mutation(({ ctx, input }) => lock(ctx.user.id, input)),
  paymentDetails: protectedProcedure.query(() => paymentDetails()),
  adminSettings: adminProcedure.query(() => readSettings()),
  saveSettings: adminProcedure.input(settingsInput).mutation(({ input }) => saveSettings(input)),
  adminOverview: adminProcedure.query(() => adminOverview()),
  savePaymentDetails: adminProcedure.input(paymentDetailsInput).mutation(({ input }) => savePaymentDetails(input)),
  submitDeposit: protectedProcedure.input(submitDepositInput).mutation(({ ctx, input }) => submitDeposit(ctx.user.id, input)),
  requestWithdrawal: protectedProcedure.input(requestWithdrawalInput).mutation(({ ctx, input }) => requestWithdrawal(ctx.user.id, input)),
  adminMoneyRequests: adminProcedure.query(() => adminMoneyRequests()),
  approveDeposit: adminProcedure.input(requestIdOnly).mutation(({ input }) => approveDeposit(input.id)),
  rejectDeposit: adminProcedure.input(requestIdOnly).mutation(({ input }) => rejectDeposit(input.id)),
  markWithdrawalPaid: adminProcedure.input(markPaidInput).mutation(({ input }) => markWithdrawalPaid(input.id, input.payoutTransactionId)),
  rejectWithdrawal: adminProcedure.input(requestIdOnly).mutation(({ input }) => rejectWithdrawal(input.id)),
});
