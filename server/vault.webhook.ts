import type { Express, Request, Response } from "express";

// Provider callbacks are intentionally unsupported: KoboValt uses manual review.
export async function paymentWebhook(_req: Request, res: Response) {
  res.status(410).json({ error: "Payment gateway callbacks are not supported; submit a manual deposit request." });
}
export function registerPaymentWebhook(app: Express) {
  app.post("/api/payments/webhook", paymentWebhook);
}
