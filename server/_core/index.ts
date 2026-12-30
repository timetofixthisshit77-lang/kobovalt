import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerKoboAuthRoutes } from "../kobo-auth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { registerHealth } from "../vault.health";
import { registerPaymentWebhook } from "../vault.webhook";
import { startMaturityWorker } from "../vault.worker";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { getDb } from "../db";

async function startServer() {
  // Apply tracked Drizzle migrations before accepting requests. This safely
  // creates missing tables and applies pending schema changes on Railway.
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL is required for startup migrations");
  await migrate(db, { migrationsFolder: "./drizzle" });
  const app = express();
  const server = createServer(app);
  registerPaymentWebhook(app);
  registerHealth(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerKoboAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  const stopWorker = startMaturityWorker();
  server.on("close", stopWorker);
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      stopWorker();
      server.close(() => process.exit(0));
    });
  }
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
