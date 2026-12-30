import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username } from "better-auth/plugins";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getAuthDatabase } from "./db";
import {
  authRuntimeSecrets,
  authUserPhones,
  authUsers,
} from "../drizzle/schema";
import type { Express, Request, Response } from "express";

const PHONE_EMAIL = "@phone.kobovalt.invalid";
export const PERMANENT_ADMIN_EMAIL = "brightreachstudio7@gmail.com";
export function isPermanentAdminEmail(email?: string | null): boolean {
  return email?.trim().toLowerCase() === PERMANENT_ADMIN_EMAIL;
}
const PREVIEW_HOSTS = [
  "8328-is3l1z6h78r893sac28a4-180d8e89.us5.manus.computer",
  "3000-is3l1z6h78r893sac28a4-180d8e89.us5.manus.computer",
];
function allowHosts() {
  const configuredOrigins = [
    "https://kobovalt-production.up.railway.app",
    process.env.BETTER_AUTH_URL,
    process.env.APP_URL,
  ].filter((value): value is string => Boolean(value?.trim()));
  return [
    ...PREVIEW_HOSTS,
    "localhost:*",
    "127.0.0.1:*",
    "*.up.railway.app",
    ...configuredOrigins,
    ...(process.env.KOBO_AUTH_ALLOWED_HOSTS ?? "")
      .split(",")
      .map(s => s.trim())
      .filter(Boolean),
  ];
}
let secretPromise: Promise<string> | undefined;
async function durableSecret(): Promise<string> {
  if (process.env.KOBO_AUTH_SECRET) return process.env.KOBO_AUTH_SECRET;
  if (!secretPromise)
    secretPromise = (async () => {
      const db = await getAuthDatabase();
      if (!db) throw new Error("Auth database unavailable");
      const existing = await db
        .select()
        .from(authRuntimeSecrets)
        .where(eq(authRuntimeSecrets.name, "better-auth"))
        .limit(1);
      if (existing[0]) return existing[0].value;
      const generated = randomBytes(48).toString("base64url");
      try {
        await db
          .insert(authRuntimeSecrets)
          .values({ name: "better-auth", value: generated });
        return generated;
      } catch {
        const raced = await db
          .select()
          .from(authRuntimeSecrets)
          .where(eq(authRuntimeSecrets.name, "better-auth"))
          .limit(1);
        if (!raced[0]) throw new Error("Auth secret persistence failed");
        return raced[0].value;
      }
    })();
  return secretPromise;
}
let authPromise: ReturnType<typeof makeAuth> | undefined;
function makeAuth() {
  return (async () => {
    const db = await getAuthDatabase();
    if (!db) throw new Error("Auth database unavailable");
    return betterAuth({
      database: drizzleAdapter(db, {
        provider: "mysql",
        schema: {
          user: authUsers,
          session: (await import("../drizzle/schema")).authSessions,
          account: (await import("../drizzle/schema")).authAccounts,
          verification: (await import("../drizzle/schema")).authVerifications,
        },
      }),
      secret: await durableSecret(),
      baseURL: process.env.KOBO_AUTH_BASE_URL || { allowedHosts: allowHosts() },
      trustedOrigins: allowHosts().map(h =>
        h.includes("://") ? h : `https://${h}`
      ),
      advanced: {
        trustedProxyHeaders: true,
        useSecureCookies: true,
        cookiePrefix: "kobovalt",
        ipAddress: { ipAddressHeaders: ["x-kobovalt-client-ip"] },
        defaultCookieAttributes: {
          sameSite: "none",
          secure: true,
          httpOnly: true,
        },
      },
      rateLimit: { enabled: true, window: 60, max: 10 },
      emailAndPassword: {
        enabled: true,
        minPasswordLength: 10,
        maxPasswordLength: 128,
        requireEmailVerification: false,
      },
      session: {
        expiresIn: 60 * 60 * 24 * 7,
        updateAge: 60 * 60 * 24,
        cookieCache: { enabled: false },
      },
      user: {
        additionalFields: {
          role: {
            type: "string",
            required: false,
            defaultValue: "user",
            input: false,
          },
        },
      },
      databaseHooks: {
        user: {
          create: {
            before: async user => {
              return {
                data: {
                  ...user,
                  role: isPermanentAdminEmail(user.email) ? "admin" : "user",
                },
              };
            },
          },
        },
      },
      plugins: [username({ minUsernameLength: 4, maxUsernameLength: 16 })],
    });
  })();
}
export async function getKoboAuth() {
  return (authPromise ??= makeAuth());
}

export function normalizePhone(value: string): string | null {
  const s = value.trim().replace(/[\s()-]/g, "");
  if (/^\+256[0-9]{9}$/.test(s)) return s;
  if (/^256[0-9]{9}$/.test(s)) return `+${s}`;
  if (/^0[0-9]{9}$/.test(s)) return `+256${s.slice(1)}`;
  return null;
}
export function normalizeIdentifier(
  value: string
): { email?: string; phone?: string } | null {
  const v = value.trim();
  if (v.includes("@")) {
    const email = v.toLowerCase();
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.endsWith(PHONE_EMAIL)
    )
      return null;
    return { email };
  }
  const phone = normalizePhone(v);
  return phone ? { phone } : null;
}
function safeUser(row: any, phone?: string) {
  return {
    id: row.id,
    name: row.name ?? null,
    email: phone ? null : (row.email ?? null),
    ...(phone ? { phone } : {}),
    role: row.role === "admin" ? "admin" : "user",
  };
}
const buckets = new Map<string, { n: number; start: number }>();
function allowed(req: Request) {
  const ip = (req.ip || "unknown").slice(0, 80);
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || now - b.start > 60_000) {
    if (buckets.size >= 10_000) {
      for (const [key, bucket] of buckets)
        if (now - bucket.start > 60_000) buckets.delete(key);
      if (buckets.size >= 10_000 && !b) return false;
    }
    b = { n: 0, start: now };
    buckets.set(ip, b);
  }
  return ++b.n <= 15;
}
function requestOriginAllowed(req: Request) {
  const origin = req.get("origin");
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    const host = url.host;
    if (
      url.protocol === "http:" &&
      !["localhost", "127.0.0.1"].includes(url.hostname)
    )
      return false;
    return allowHosts().some(x => {
      if (x === "*.up.railway.app") {
        return url.protocol === "https:" &&
          url.hostname.endsWith(".up.railway.app") &&
          url.hostname !== "up.railway.app";
      }
      if (x.includes("://")) {
        try {
          const trusted = new URL(x);
          return trusted.origin === url.origin;
        } catch {
          return false;
        }
      }
      return x.endsWith(":*")
        ? host.startsWith(x.slice(0, -1))
        : host === x;
    });
  } catch {
    return false;
  }
}
function forwardHeaders(source: Headers, target: Response) {
  source.forEach((v, k) => {
    if (
      !["set-cookie", "content-length", "transfer-encoding"].includes(
        k.toLowerCase()
      )
    )
      target.setHeader(k, v);
  });
  const cookies = (
    source as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie?.();
  if (cookies?.length) target.setHeader("Set-Cookie", cookies);
  else {
    const cookie = source.get("set-cookie");
    if (cookie) target.setHeader("Set-Cookie", cookie);
  }
}
export function registerKoboAuthRoutes(app: Express) {
  app.all("/api/auth/*", async (req, res) => {
    if (!requestOriginAllowed(req))
      return res
        .status(403)
        .json({ error: { message: "Untrusted request origin" } });
    try {
      const url = new URL(
        req.originalUrl,
        `${req.protocol}://${req.get("host")}`
      );
      // URL construction canonicalizes encoded dot segments before routing.
      // Signup/login belong exclusively to Account wrappers, which call the
      // library internally and are not subject to this HTTP forwarding guard.
      if (
        ![
          "/api/auth/get-session",
          "/api/auth/sign-out",
          "/api/auth/change-password",
        ].includes(url.pathname.replace(/\/+$/, ""))
      ) {
        return res
          .status(404)
          .json({ error: { message: "Use the Account authentication flow" } });
      }
      const auth = await getKoboAuth();
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers))
        if (typeof v === "string") headers.set(k, v);
      headers.set(
        "x-kobovalt-client-ip",
        req.ip || req.socket.remoteAddress || "127.0.0.1"
      );
      const body = ["GET", "HEAD"].includes(req.method)
        ? undefined
        : JSON.stringify(req.body ?? {});
      const result = await auth.handler(
        new Request(url, { method: req.method, headers, body })
      );
      res.status(result.status);
      forwardHeaders(result.headers, res);
      res.send(Buffer.from(await result.arrayBuffer()));
    } catch {
      res
        .status(500)
        .json({ error: { message: "Authentication service unavailable" } });
    }
  });
  app.post("/api/account/sign-up", async (req: Request, res: Response) => {
    if (!requestOriginAllowed(req))
      return res
        .status(403)
        .json({ error: { message: "Untrusted request origin" } });
    if (!allowed(req))
      return res
        .status(429)
        .json({ error: { message: "Too many attempts; try again later" } });
    const body = req.body ?? {};
    if (
      Object.keys(body).some(
        k => !["name", "identifier", "password"].includes(k)
      ) ||
      typeof body.name !== "string" ||
      !body.name.trim() ||
      typeof body.identifier !== "string" ||
      typeof body.password !== "string"
    )
      return res.status(400).json({
        error: { message: "Name, identifier and password are required" },
      });
    if (body.password.length < 10 || body.password.length > 128)
      return res
        .status(400)
        .json({ error: { message: "Password must be 10–128 characters" } });
    const ident = normalizeIdentifier(body.identifier);
    if (!ident)
      return res.status(400).json({
        error: { message: "Enter a valid email or Uganda phone number" },
      });
    try {
      const auth = await getKoboAuth();
      const email = ident.email ?? `${ident.phone!.slice(1)}${PHONE_EMAIL}`;
      const url = new URL(
        "/api/auth/sign-up/email",
        `https://${req.get("host")}`
      );
      const headers = new Headers({
        "content-type": "application/json",
        origin: req.get("origin")!,
        cookie: req.headers.cookie ?? "",
        "user-agent": req.get("user-agent") ?? "",
        "x-kobovalt-client-ip":
          req.ip || req.socket.remoteAddress || "127.0.0.1",
      });
      const result = await auth.handler(
        new Request(url, {
          method: "POST",
          headers,
          body: JSON.stringify({
            name: body.name.trim().slice(0, 120),
            email,
            password: body.password,
            ...(ident.phone
              ? { username: ident.phone.replace(/\D/g, "").slice(-9) }
              : {}),
          }),
        })
      );
      if (result.status === 429) {
        res.setHeader("Retry-After", result.headers.get("retry-after") || "10");
        return res.status(429).json({
          error: { message: "Too many attempts. Please try again shortly." },
        });
      }
      if (!result.ok) {
        const failure: any = await result.clone().json().catch(() => null);
        const backendMessage =
          failure?.message ?? failure?.error?.message ?? failure?.error;
        const duplicate =
          result.status === 409 ||
          /already exists|user already exists|email.*taken/i.test(
            String(backendMessage ?? "")
          );
        return res.status(result.status).json({
          error: {
            message: duplicate
              ? "An account already exists for this identifier. Log in instead."
              : typeof backendMessage === "string"
                ? backendMessage
                : `Account creation failed (${result.status} ${result.statusText}).`,
          },
        });
      }
      const payload: any = await result.clone().json();
      const authId = payload.user?.id;
      if (!authId)
        return res
          .status(500)
          .json({ error: { message: "Account creation failed" } });
      const db = await getAuthDatabase();
      if (ident.phone)
        await db!
          .insert(authUserPhones)
          .values({ userId: authId, phone: ident.phone });
      const appUser = await mapToAppUser(authId, ident.phone);
      if (!appUser)
        return res
          .status(500)
          .json({ error: { message: "Account mapping failed" } });
      forwardHeaders(result.headers, res);
      return res
        .status(201)
        .json({ success: true, user: safeUser(appUser, ident.phone) });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      console.error("KoboValt signup failed", code ?? "AUTH_ERROR");
      return res
        .status(400)
        .json({ error: { message: code ? `Account creation failed (${code}).` : "Account creation failed. Please try logging in if you already have an account." } });
    }
  });
  app.post("/api/account/sign-in", async (req: Request, res: Response) => {
    if (!requestOriginAllowed(req))
      return res
        .status(403)
        .json({ error: { message: "Untrusted request origin" } });
    if (!allowed(req))
      return res
        .status(429)
        .json({ error: { message: "Too many attempts; try again later" } });
    const body = req.body ?? {};
    if (
      Object.keys(body).some(
        k => !["identifier", "password", "rememberMe"].includes(k)
      ) ||
      typeof body.identifier !== "string" ||
      typeof body.password !== "string" ||
      (body.rememberMe !== undefined && typeof body.rememberMe !== "boolean")
    )
      return res
        .status(400)
        .json({ error: { message: "Invalid login request" } });
    const ident = normalizeIdentifier(body.identifier);
    if (!ident)
      return res.status(400).json({
        error: { message: "Enter a valid email or Uganda phone number" },
      });
    try {
      const auth = await getKoboAuth();
      const db = await getAuthDatabase();
      let email = ident.email;
      if (ident.phone) {
        const found = await db!
          .select()
          .from(authUserPhones)
          .where(eq(authUserPhones.phone, ident.phone))
          .limit(1);
        if (!found[0])
          return res
            .status(401)
            .json({ error: { message: "Invalid identifier or password" } });
        const row = await db!
          .select()
          .from(authUsers)
          .where(eq(authUsers.id, found[0].userId))
          .limit(1);
        email = row[0]?.email;
      }
      if (!email)
        return res
          .status(401)
          .json({ error: { message: "Invalid identifier or password" } });
      const result = await auth.handler(
        new Request(
          new URL("/api/auth/sign-in/email", `https://${req.get("host")}`),
          {
            method: "POST",
            headers: new Headers({
              "content-type": "application/json",
              origin: req.get("origin")!,
              cookie: req.headers.cookie ?? "",
              "x-kobovalt-client-ip":
                req.ip || req.socket.remoteAddress || "127.0.0.1",
            }),
            body: JSON.stringify({
              email,
              password: body.password,
              rememberMe: body.rememberMe !== false,
            }),
          }
        )
      );
      if (result.status === 429) {
        res.setHeader("Retry-After", result.headers.get("retry-after") || "10");
        return res.status(429).json({
          error: { message: "Too many attempts. Please try again shortly." },
        });
      }
      if (!result.ok)
        return res
          .status(401)
          .json({ error: { message: "Invalid identifier or password" } });
      const payload: any = await result.clone().json();
      const appUser = await mapToAppUser(payload.user?.id, ident.phone);
      if (!appUser)
        return res
          .status(401)
          .json({ error: { message: "Invalid identifier or password" } });
      forwardHeaders(result.headers, res);
      return res.json({ success: true, user: safeUser(appUser, ident.phone) });
    } catch {
      return res
        .status(500)
        .json({ error: { message: "Authentication service unavailable" } });
    }
  });
  app.post("/api/account/sign-out", async (req, res) => {
    if (!requestOriginAllowed(req))
      return res
        .status(403)
        .json({ error: { message: "Untrusted request origin" } });
    try {
      const auth = await getKoboAuth();
      const result = await auth.handler(
        new Request(
          new URL("/api/auth/sign-out", `https://${req.get("host")}`),
          {
            method: "POST",
            headers: new Headers({
              origin: req.get("origin")!,
              cookie: req.headers.cookie ?? "",
            }),
          }
        )
      );
      if (!result.ok)
        return res
          .status(result.status)
          .json({ error: { message: "Unable to sign out" } });
      forwardHeaders(result.headers, res);
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: { message: "Unable to sign out" } });
    }
  });
}
export async function mapToAppUser(authId: string, phone?: string) {
  if (!authId) return null;
  const db = await getAuthDatabase();
  if (!db) return null;
  const authRow = (
    await db.select().from(authUsers).where(eq(authUsers.id, authId)).limit(1)
  )[0];
  if (!authRow) return null;
  if (!phone)
    phone = (
      await db
        .select()
        .from(authUserPhones)
        .where(eq(authUserPhones.userId, authId))
        .limit(1)
    )[0]?.phone;
  const { users } = await import("../drizzle/schema");
  const { upsertUser, getUserByOpenId } = await import("./db");
  const openId = `local:${authId}`.slice(0, 64);
  const permanentAdmin = isPermanentAdminEmail(authRow.email);
  if (permanentAdmin && authRow.role !== "admin") {
    await db
      .update(authUsers)
      .set({ role: "admin" })
      .where(eq(authUsers.id, authId));
  }
  await upsertUser({
    openId,
    name: authRow.name,
    email: phone ? null : authRow.email,
    loginMethod: phone ? "phone" : "email",
    ...(permanentAdmin ? { role: "admin" as const } : {}),
    lastSignedIn: new Date(),
  });
  return getUserByOpenId(openId);
}
