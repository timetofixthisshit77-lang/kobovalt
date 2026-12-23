import { test, expect } from "@playwright/test";
import { request as httpRequest } from "node:http";

const testPassword = "Test-Only-KoboValt-2026!";
const adminEmail = "brightreachstudio7@gmail.com";
test.describe.configure({ mode: "serial" });
async function login(
  page: import("@playwright/test").Page,
  identifier: string,
  password: string
) {
  await page.goto("/account?auth=login");
  await page.getByLabel("Email or phone", { exact: true }).fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  for (let attempt = 0; attempt < 2; attempt++) {
    const [response] = await Promise.all([
      page.waitForResponse(
        r =>
          r.url().endsWith("/api/account/sign-in") &&
          r.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Log in", exact: true }).click(),
    ]);
    if (response.status() !== 429) break;
    // Respect actual backend throttling shared by these isolated users' IP.
    const seconds = Number(response.headers()["retry-after"] || 10);
    await new Promise(resolve => setTimeout(resolve, seconds * 1000 + 100));
  }
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true })
  ).toBeVisible();
}

async function savePackages(page: import("@playwright/test").Page) {
  const [response] = await Promise.all([
    page.waitForResponse(
      r =>
        r.url().includes("vault.saveSettings") &&
        r.request().method() === "POST"
    ),
    page.getByTestId("admin-save-settings").click(),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.getByTestId("admin-settings-status")).toContainText(
    "All settings saved."
  );
}

test("manual Mobile Money deposit is credited only after permanent-admin approval", async ({ page }) => {
  const txId = `E2E-MOMO-${Date.now()}`;
  await page.goto("/account?auth=signup");
  await page.getByLabel("Full name").fill("KoboValt Permanent Admin");
  await page.getByLabel("Email or phone", { exact: true }).fill(adminEmail);
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirm password").fill(testPassword);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Bottom navigation" }).getByRole("link", { name: "Admin Control", exact: true })).toBeVisible();

  await page.goto("/admin");
  await page.getByLabel("MTN receiving number").fill("+256700000007");
  await page.getByLabel("MTN registered name").fill("KoboValt Test Receiver");
  await page.getByLabel("Airtel receiving number").fill("+256750000007");
  await page.getByLabel("Airtel registered name").fill("KoboValt Test Airtel");
  await page.getByLabel("Customer payment instructions").fill("Send Mobile Money and submit its transaction ID for manual review.");
  const [settingsResponse] = await Promise.all([
    page.waitForResponse(r => r.url().includes("vault.savePaymentDetails") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Save receiving details" }).click(),
  ]);
  expect(settingsResponse.status()).toBe(200);
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();

  await page.goto("/account?auth=signup");
  await page.getByLabel("Full name").fill("E2E Savings User");
  await page.getByLabel("Email or phone", { exact: true }).fill("saver-e2e@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirm password").fill(testPassword);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Admin Control", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Top up", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("KoboValt Test Receiver · +256700000007", { exact: true })).toBeVisible();
  await expect(dialog.getByText("KoboValt Test Airtel · +256750000007", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy Number" })).toHaveCount(2);
  await dialog.getByRole("button", { name: "Copy Number" }).first().click();
  await expect(page.getByText("Copied!", { exact: true })).toBeVisible();
  await dialog.getByLabel("Network").selectOption("mtn");
  await dialog.getByLabel("Amount (UGX)").fill("25000");
  await dialog.getByLabel("Sender Mobile Money phone").fill("+256700123456");
  await dialog.getByLabel("Mobile Money transaction ID").fill(txId);
  await dialog.getByRole("button", { name: "Submit for manual review" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/pending admin review; your balance has not been credited/i)).toBeVisible();
  await expect(page.locator(".transaction-status.status-pending").first()).toBeVisible();
  const beforeApproval = await page.request.get("/api/trpc/vault.account?input=%7B%22json%22%3Anull%7D");
  expect(beforeApproval.status()).toBe(200);
  expect((await beforeApproval.json()).result.data.json.wallet.fundingBalance).toBe(0);

  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await login(page, adminEmail, testPassword);
  const adminTab = page.getByRole("navigation", { name: "Bottom navigation" }).getByRole("link", { name: /Admin Control/ });
  await expect(adminTab.locator(".nav-pending-badge")).toHaveText("1");
  await page.goto("/admin");
  const deposit = page.locator(".activity-row").filter({ hasText: txId });
  await expect(deposit).toBeVisible();
  await deposit.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(deposit.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
  await expect(deposit).toContainText("approved");
  await expect(page.getByRole("navigation", { name: "Bottom navigation" }).locator(".nav-pending-badge")).toHaveCount(0);

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await login(page, "saver-e2e@example.invalid", testPassword);
  await page.reload();
  const afterApproval = await page.request.get("/api/trpc/vault.account?input=%7B%22json%22%3Anull%7D");
  expect((await afterApproval.json()).result.data.json.wallet.fundingBalance).toBe(25000);
  await page.goto("/");
  await page.getByTestId("home-package-kobo-14").getByRole("button", { name: "Lock now" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm & lock funds" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/active-plans");
  await expect(page.getByRole("heading", { name: "Spark", exact: true })).toBeVisible();
});

test("phone signup and password login persist an ordinary user session", async ({
  page,
}) => {
  await page.goto("/account?auth=signup");
  await page.getByLabel("Full name").fill("Phone Saver");
  await page.getByLabel("Email or phone", { exact: true }).fill("0700111222");
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByLabel("Confirm password").fill(testPassword);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true })
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await login(page, "+256700111222", testPassword);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Admin Control", exact: true })
  ).toHaveCount(0);
});

test("permanent admin login returns admin role, shows four tabs and manages packages", async ({
  page,
}) => {
  await login(page, adminEmail, testPassword);
  const me = await page.request.get(
    "/api/trpc/auth.me?input=%7B%22json%22%3Anull%7D"
  );
  expect(me.status()).toBe(200);
  expect((await me.json()).result.data.json).toMatchObject({
    email: adminEmail,
    role: "admin",
  });
  const bottomNav = page.getByRole("navigation", { name: "Bottom navigation" });
  await expect(bottomNav.getByRole("link")).toHaveCount(4);
  await expect(bottomNav.getByRole("link")).toHaveText([
    "Home",
    "Active Plans",
    "Account",
    "Admin Control",
  ]);
  await expect(
    bottomNav.getByRole("link", { name: "Admin Control", exact: true })
  ).toBeVisible();
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Vault package settings" })
  ).toBeVisible();
  await expect(page.getByTestId("admin-add-package")).toBeVisible();
  await page.getByTestId("admin-add-package").click();
  const cards = page.locator('[data-testid^="package-card-"]');
  const card = cards.last();
  const id = (await card.getAttribute("data-testid"))!.slice(
    "package-card-".length
  );
  await page.getByTestId(`package-${id}-name`).fill("E2E Custom Vault");
  await page
    .getByTestId(`package-${id}-tagline`)
    .fill("A custom package for a specific goal");
  await page.getByTestId(`package-${id}-tier`).selectOption("medium");
  await page.getByTestId(`package-${id}-days`).fill("21");
  await page.getByTestId(`package-${id}-amount`).fill("20000");
  await page.getByTestId(`package-${id}-interest-rate`).fill("10");
  await expect(page.getByTestId(`package-${id}-payout`)).toHaveValue(/22,000/);
  await expect(page.getByTestId(`package-${id}-daily-accrual`)).toHaveValue(
    /1,047\.62/
  );
  await savePackages(page);
  await page.goto("/");
  await expect(page.getByTestId(`home-package-${id}`)).toContainText(
    "E2E Custom Vault"
  );
  await expect(page.getByTestId(`home-package-${id}`)).toContainText(
    "UGX 22,000"
  );
  await page.goto("/admin");
  await page.getByTestId(`package-${id}-interest-rate`).fill("12.5");
  await expect(page.getByTestId(`package-${id}-payout`)).toHaveValue(/22,500/);
  await savePackages(page);
  await page.goto("/");
  await expect(page.getByTestId(`home-package-${id}`)).toContainText(
    "UGX 22,500"
  );
  await page.goto("/admin");
  await page.getByTestId(`package-${id}-enabled`).uncheck();
  await savePackages(page);
  await page.goto("/");
  await expect(page.getByTestId(`home-package-${id}`)).toHaveCount(0);
  await page.goto("/admin");
  await page.getByTestId(`package-${id}-delete`).click();
  await page.getByTestId(`package-${id}-confirm-delete`).click();
  await expect(page.getByTestId(`package-card-${id}`)).toHaveCount(0);
  await savePackages(page);
  await page.reload();
  await expect(page.getByTestId(`package-card-${id}`)).toHaveCount(0);
  await page.goto("/account");
  await page
    .getByRole("button", { name: "Change password", exact: true })
    .click();
  const security = page.getByRole("dialog");
  await security
    .getByLabel("Current password", { exact: true })
    .fill(testPassword);
  const rotated = "Rotated-Admin-Test-Password-2026!";
  await security.getByLabel("New password", { exact: true }).fill(rotated);
  await security
    .getByLabel("Confirm new password", { exact: true })
    .fill(rotated);
  await security
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(security).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await login(page, adminEmail, rotated);
});

test("unauthenticated APIs and forged signup roles are rejected", async ({
  request,
}) => {
  const origin = process.env.MANUS_WEBDEV_TEST_BASE_URL!;
  const adminResponse = await request.get(
    "/api/trpc/vault.adminSettings?input=%7B%22json%22%3Anull%7D"
  );
  expect(adminResponse.status()).toBe(403);
  const role = await request.post("/api/account/sign-up", {
    headers: { Origin: origin },
    data: {
      name: "Role Injection",
      identifier: "role-injection@example.invalid",
      password: testPassword,
      role: "admin",
    },
  });
  expect(role.status()).toBe(400);
  const badOrigin = await request.post("/api/account/sign-in", {
    headers: { Origin: "https://attacker.example" },
    data: { identifier: "admin@kobovalt.local", password: testPassword },
  });
  expect(badOrigin.status()).toBe(403);
});

test("HTTP sessions persist, prevent duplicate signup, and revoke on logout", async ({
  request,
}) => {
  const origin = process.env.MANUS_WEBDEV_TEST_BASE_URL!;
  const signup = {
    name: "HTTP Saver",
    identifier: "http-saver@example.invalid",
    password: testPassword,
  };
  const created = await request.post("/api/account/sign-up", {
    headers: { Origin: origin },
    data: signup,
  });
  expect(created.status()).toBe(201);
  expect((await created.json()).user.role).toBe("user");
  const cookies = created
    .headersArray()
    .filter(h => h.name.toLowerCase() === "set-cookie");
  expect(
    cookies.some(
      h =>
        h.value.includes("HttpOnly") &&
        h.value.includes("Secure") &&
        h.value.includes("SameSite=None")
    )
  ).toBe(true);
  const cookie = cookies.map(h => h.value.split(";")[0]).join("; ");
  const identity = "/api/trpc/auth.me?input=%7B%22json%22%3Anull%7D";
  const me = await request.get(identity, { headers: { Cookie: cookie } });
  expect((await me.json()).result.data.json.role).toBe("user");
  const duplicate = await request.post("/api/account/sign-up", {
    headers: { Origin: origin },
    data: signup,
  });
  expect([400, 409, 422]).toContain(duplicate.status());
  const native = await request.post("/api/auth/sign-up/email", {
    headers: { Origin: origin },
    data: {
      name: "Bypass",
      email: "bypass@example.invalid",
      password: testPassword,
      role: "admin",
    },
  });
  expect(native.status()).toBe(404);
  for (const path of [
    "/api/auth/sign-up/%2e/email",
    "/api/auth/sign-up/unused/../email",
    "/api/auth/sign-up/email/",
  ]) {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        new URL(origin),
        {
          method: "POST",
          path,
          headers: { Origin: origin, "Content-Type": "application/json" },
        },
        res => {
          res.resume();
          res.on("end", () => resolve(res.statusCode || 0));
        }
      );
      req.on("error", reject);
      req.end(
        JSON.stringify({
          name: "Reserved Phone Attack",
          email: "256700999999@phone.kobovalt.invalid",
          password: testPassword,
        })
      );
    });
    expect(status).toBe(404);
  }
  const logout = await request.post("/api/account/sign-out", {
    headers: { Origin: origin, Cookie: cookie },
    data: {},
  });
  expect(logout.status()).toBe(200);
  const replay = await request.get(identity, { headers: { Cookie: cookie } });
  expect((await replay.json()).result.data.json).toBeNull();
});
