import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getKoboAuth, mapToAppUser } from "../server/kobo-auth";
import { authUsers, users } from "../drizzle/schema";
import { getAuthDatabase } from "../server/db";
import { mkdir, writeFile, chmod, access } from "node:fs/promises";
import { dirname } from "node:path";

const EMAIL = process.env.KOBO_ADMIN_SEED_EMAIL ?? "brightreachstudio7@gmail.com";
const OUT =
  process.env.KOBO_ADMIN_SEED_OUT ?? "/tmp/kobovalt-admin-credentials.json";
async function main() {
  const db = await getAuthDatabase();
  if (!db) throw new Error("Database unavailable");
  try {
    const existing = await db
      .select()
      .from(authUsers)
      .where(eq(authUsers.email, EMAIL))
      .limit(1);
    if (existing[0]) {
      const mapped = await mapToAppUser(existing[0].id);
      if (!mapped) throw new Error("Existing admin mapping failed");
      await db.update(authUsers).set({ role: "admin" }).where(eq(authUsers.id, existing[0].id));
      await db.update(users).set({ role: "admin" }).where(eq(users.id, mapped.id));
      console.log("Permanent admin role ensured; existing password was preserved.");
      return;
    }
    let outputExists = true;
    try {
      await access(OUT);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        outputExists = false;
      else throw error;
    }
    if (outputExists)
      throw Object.assign(
        new Error("Private credentials file already exists"),
        { code: "CREDENTIALS_EXIST" }
      );
    const password = `Kobo-${randomBytes(24).toString("base64url")}!`;
    const auth = await getKoboAuth();
    const result = await auth.api.signUpEmail({
      body: { name: "KoboValt Admin", email: EMAIL, password },
      headers: new Headers({
        host: "localhost:3000",
        origin: "http://localhost:3000",
      }),
    });
    await mkdir(dirname(OUT), { recursive: true });
    await writeFile(
      OUT,
      JSON.stringify({ email: EMAIL, password }, null, 2) + "\n",
      { mode: 0o600, flag: "wx" }
    );
    await chmod(OUT, 0o600);
    const mapped = await mapToAppUser(result.user.id);
    if (!mapped) throw new Error("Admin mapping failed");
    console.log(
      "Permanent admin seeded. Credentials were saved to the private output file."
    );
  } finally {
    await db.$client.end();
  }
}
main().catch(error => {
  const code = ["CREDENTIALS_EXIST"].includes(error?.code)
    ? error.code
    : "unknown";
  console.error(`Admin seed failed (${code})`);
  process.exitCode = 1;
});
