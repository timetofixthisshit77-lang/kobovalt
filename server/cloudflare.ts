import express from "express";
import { httpServerHandler } from "cloudflare:node";
import { createServer } from "node:http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerKoboAuthRoutes } from "./kobo-auth";
import { publicPlatformScript } from "./_core/publicConfig";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { registerHealth } from "./vault.health";
import { registerPaymentWebhook } from "./vault.webhook";
import { reconcileMaturedVaults } from "./vault.service";

interface CloudflareExecutionContext { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void; }
interface CloudflareScheduledController { scheduledTime: number; cron: string; }

interface CloudflareEnv {
  DATABASE_URL: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

function configureDatabase(env: CloudflareEnv) {
  // TiDB Cloud's serverless driver communicates over HTTPS from Workers.
  process.env.DATABASE_URL = env.DATABASE_URL;
  process.env.DB_DRIVER = "tidb-serverless";
}

const app = express();
registerPaymentWebhook(app);
registerHealth(app);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.get("/api/platform/config.js", (_req, res) => {
  res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
});
registerKoboAuthRoutes(app);
app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

const server = createServer(app);
server.listen(3000);
const expressWorker = httpServerHandler(server);

export default {
  async fetch(request: Request, env: CloudflareEnv, ctx: CloudflareExecutionContext): Promise<Response> {
    configureDatabase(env);
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/") || path === "/api") {
      return expressWorker.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller: CloudflareScheduledController, env: CloudflareEnv, _ctx: CloudflareExecutionContext) {
    configureDatabase(env);
    await reconcileMaturedVaults();
  },
};
