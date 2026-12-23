import { createHmac, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { moneyInput } from "./vault.validation";
import { verifyPaymentReference } from "./vault.service";

const MAX_AGE_SECONDS = 300;
const bodyInput = z.object({
  reference: z.string().min(1).max(64),
  amount: moneyInput,
  currency: z.literal("UGX"),
  mode: z.enum(["sandbox", "live"]),
  status: z.literal("successful"),
}).strict();

// Sender: x-kobovalt-timestamp = Unix seconds; x-kobovalt-signature = hex
// HMAC-SHA256(secret, ASCII(timestamp + '.') || ORIGINAL raw request bytes).
// Signing the timestamp prevents replay attackers from replacing it with a fresh one.
export function verifyWebhookSignature(raw: Buffer, timestamp: string | undefined, signature: string | undefined, secret: string, now = Date.now()) {
  if (!secret) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Payment webhook is not configured" });
  if (!timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[a-fA-F0-9]{64}$/.test(signature)) throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid webhook authentication" });
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) throw new TRPCError({ code: "UNAUTHORIZED", message: "Webhook timestamp expired" });
  const expected = createHmac("sha256", secret).update(`${timestamp}.`, "utf8").update(raw).digest();
  const supplied = Buffer.from(signature, "hex");
  if (!timingSafeEqual(expected, supplied)) throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid webhook signature" });
}
export async function paymentWebhook(req: Request, res: Response) {
  try {
    if (!Buffer.isBuffer(req.body)) throw new TRPCError({ code: "BAD_REQUEST", message: "Raw JSON body required" });
    verifyWebhookSignature(req.body, req.get("x-kobovalt-timestamp"), req.get("x-kobovalt-signature"), process.env.KOBO_WEBHOOK_SECRET ?? "");
    let json: unknown;
    try { json = JSON.parse(req.body.toString("utf8")); }
    catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid JSON body" }); }
    const parsed = bodyInput.safeParse(json);
    if (!parsed.success) throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid payment event. A transaction ID is not proof of payment." });
    const result = await verifyPaymentReference(parsed.data);
    res.status(200).json(result);
  } catch (error) {
    const code = error instanceof TRPCError ? error.code : "INTERNAL_SERVER_ERROR";
    const status = code === "UNAUTHORIZED" ? 401 : code === "BAD_REQUEST" ? 400 : code === "NOT_FOUND" ? 404 : code === "PRECONDITION_FAILED" || code === "SERVICE_UNAVAILABLE" ? 503 : 500;
    res.status(status).json({ error: error instanceof TRPCError ? error.message : "Payment callback unavailable" });
  }
}
export function registerPaymentWebhook(app: Express) {
  // Must be mounted BEFORE express.json; never reconstruct bytes from parsed JSON.
  app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "64kb" }), paymentWebhook);
}
