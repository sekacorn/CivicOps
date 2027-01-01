import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import type { Page } from "@playwright/test";
import { apiUrl, expect, signIn, test } from "./fixtures";

async function checkAccess(page: Page) {
  const audit = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  await page.setViewportSize({ width: 320, height: 760 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("organization administrators change and remove access and review scoped history", async ({
  live,
  page,
}) => {
  const { org, admin, member, other } = live;
  const user = await member("VIEWER");
  expect((await user.raw("GET", org + "/audit")).status()).toBe(403);
  expect((await admin.raw("GET", "/platform/accounts")).status()).toBe(403);
  const [mine] = (await admin.get(org + "/members")).filter(
    (m: { name: string }) => m.name === "Admin Fixture",
  );
  expect(
    (
      await admin.raw("PATCH", org + "/members/" + mine.id, { active: false })
    ).status(),
  ).toBe(409);
  expect(
    (
      await admin.raw("PATCH", org + "/members/" + mine.id, {
        role: "SYSTEM_ADMIN",
      })
    ).status(),
  ).toBe(422);
  await signIn(page, admin);
  await page.goto(org + "/members");
  const row = page.getByRole("article").filter({ hasText: "Member1 Fixture" });
  await expect(row).toBeVisible();
  await checkAccess(page);
  await row.getByRole("combobox").selectOption("EVENT_COORDINATOR");
  await row.getByRole("button", { name: "Change role" }).press("Enter");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(row.locator("p")).toContainText("EVENT COORDINATOR");
  await row.getByRole("button", { name: "Remove access" }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(row.getByText("Restore")).toBeVisible();
  expect((await user.raw("GET", org)).status()).toBe(403);
  await row.getByText("Restore").click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(row.getByText("Remove access")).toBeVisible();
  expect((await user.raw("GET", org)).status()).toBe(200);
  await page.getByRole("button", { name: "Audit", exact: true }).click();
  await expect(page.getByText("MEMBER ROLE CHANGED · SUCCESS")).toBeVisible();
  await expect(page.getByText("ACCESS DENIED · DENIED").first()).toBeVisible();
  await page
    .getByRole("combobox", { name: "Action", exact: true })
    .selectOption("MEMBER_RESTORED");
  await page.getByRole("button", { name: "Filter history" }).click();
  await expect(page.getByText("1 record · Page 1")).toBeVisible();
  await checkAccess(page);
  expect(
    (await admin.get(other + "/audit?action=MEMBER_RESTORED")).totalElements,
  ).toBe(0);
});

test("promotion and cancellation reach the right inbox once, with preferences and read status", async ({
  live,
  page,
}) => {
  const { admin, org, member } = live;
  const a = await member("VOLUNTEER");
  const b = await member("VOLUNTEER");
  const start = Date.now() + 86400000;
  const e = await admin.post(org + "/events", {
    name: "Outreach",
    eventType: "COMMUNITY_OUTREACH",
    startDateTime: new Date(start).toISOString(),
    endDateTime: new Date(start + 3600000).toISOString(),
    capacity: 1,
    registrationRequired: true,
    waitlistEnabled: true,
  });
  const path = org + "/events/" + e.id;
  await admin.post(path + "/publish");
  await admin.post(path + "/open-registration");
  await a.post(path + "/registrations/me", {});
  await b.post(path + "/registrations/me", {});
  await a.post(path + "/registrations/me/cancel");
  await signIn(page, b);
  await page.goto(org + "/inbox");
  await expect(page.getByText(/seat opened/)).toHaveCount(1);
  await checkAccess(page);
  await page.getByRole("button", { name: "Mark as read" }).click();
  await expect(page.getByText("Marked as read.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/· Read/)).toBeVisible();
  await admin.post(path + "/cancel");
  await page.reload();
  await expect(page.getByText(/event you registered for/)).toHaveCount(1);
  expect((await a.get(org + "/inbox")).items).toHaveLength(0);
  await page
    .getByLabel("Event cancellations and waitlist promotions")
    .uncheck();
  await page.getByRole("button", { name: "Save preferences" }).press("Enter");
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  expect((await b.get(org + "/inbox")).preferences.events).toBe(false);
  expect(
    (await admin.get(org + "/audit?action=WAITLIST_PROMOTED")).totalElements,
  ).toBe(1);
});

test("a password change invalidates both old session credentials", async ({
  live,
  page,
  request,
}) => {
  const user = await live.member("VIEWER");
  const credentials = { email: user.email, password: user.password };
  const before = await (
    await request.post(apiUrl + "/auth/login", { data: credentials })
  ).json();
  await signIn(page, user);
  await page.goto("/account");
  await checkAccess(page);
  const password = randomUUID();
  await page.getByLabel("Current password").fill(user.password);
  await page.getByLabel("New password").fill(password);
  await page
    .getByRole("button", { name: "Change password and sign out" })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await user.raw("GET", "/auth/me")).status()).toBe(401);
  expect(
    (
      await request.post(apiUrl + "/auth/refresh", {
        data: { refreshToken: before.refreshToken },
      })
    ).status(),
  ).toBe(401);
  await signIn(page, { email: user.email, password });
});

test("platform access works without membership and suspension is isolated", async ({
  live,
  page,
  request,
}) => {
  const password = process.env["CIVICOPS_TEST_PLATFORM_PASSWORD"];
  test.skip(!password, "Requires a disposable platform fixture");
  const credentials = {
    email: "platform-test@example.invalid",
    password: password!,
  };
  await signIn(page, credentials);
  await page.getByRole("link", { name: "Platform administration" }).click();
  await expect(
    page.getByRole("heading", { name: "Accounts", exact: true }),
  ).toBeVisible();
  await checkAccess(page);
  const { accessToken } = await (
    await request.post(apiUrl + "/auth/login", { data: credentials })
  ).json();
  const headers = { Authorization: "Bearer " + accessToken };
  const platform = async (path: string, data: object) =>
    request.post(apiUrl + "/platform" + path, { headers, data });
  const self = await (
    await request.get(apiUrl + "/auth/me", { headers })
  ).json();
  expect(
    (
      await platform("/accounts/" + self.id, { action: "REVOKE_ADMIN" })
    ).status(),
  ).toBe(409);
  const user = await live.member("VIEWER");
  const before = await (
    await request.post(apiUrl + "/auth/login", {
      data: { email: user.email, password: user.password },
    })
  ).json();
  for (const action of ["SUSPEND", "RESTORE"]) {
    expect((await platform("/accounts/" + user.id, { action })).ok()).toBe(
      true,
    );
    expect((await user.raw("GET", "/auth/me")).status()).toBe(401);
  }
  expect(
    (
      await request.post(apiUrl + "/auth/refresh", {
        data: { refreshToken: before.refreshToken },
      })
    ).status(),
  ).toBe(401);
  expect((await platform(live.org, { active: false })).ok()).toBe(true);
  expect((await live.admin.raw("GET", live.org)).status()).toBe(403);
  expect((await live.admin.raw("GET", live.other)).status()).toBe(200);
  expect((await platform(live.org, { active: true })).ok()).toBe(true);
  expect((await live.admin.raw("GET", live.org)).status()).toBe(200);
});

// This test-only SMTP sink listens on loopback only while the test is running.
// It never forwards messages, writes credentials to disk or prints tokens.
test("one-time invitation, verification and password recovery links", async ({
  live,
  request,
  page,
}) => {
  test.skip(
    process.env["CIVICOPS_TEST_MAIL"] !== "true",
    "Requires loopback SMTP configuration",
  );
  const mail: string[] = [];
  const smtp = createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 localhost ready\r\n");
    let buffer = "",
      data = false,
      body = "";
    socket.on("data", (part) => {
      buffer += part;
      while (buffer.includes("\r\n")) {
        const end = buffer.indexOf("\r\n");
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data && line !== ".") {
          body += line + "\n";
          continue;
        }
        if (data) {
          mail.push(body);
          body = "";
          data = false;
        }
        if (line === "DATA") {
          data = true;
          socket.write("354 go\r\n");
        } else if (line === "QUIT") {
          socket.end("221 bye\r\n");
        } else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise<void>((resolve, reject) =>
    smtp.once("error", reject).listen(25219, "127.0.0.1", resolve),
  );
  try {
    const token = async (purpose: string) => {
      const extract = () =>
        mail
          .join("")
          .replace(/=\n/g, "")
          .match(
            new RegExp("/complete/" + purpose + "#([A-Za-z0-9_-]{43})"),
          )?.[1];
      await expect.poll(() => Boolean(extract())).toBe(true);
      return extract()!;
    };
    const viewer = await live.member("VIEWER");
    expect((await viewer.raw("POST", "/account/verify", {})).ok()).toBe(true);
    const verify = { purpose: "VERIFY", token: await token("VERIFY") };
    const complete = (data: object) =>
      request.post(apiUrl + "/account/complete", { data });
    expect((await complete(verify)).ok()).toBe(true);
    expect((await complete(verify)).status()).toBe(422);
    expect((await viewer.get("/auth/me")).emailVerified).toBe(true);
    const email = "join-" + randomUUID() + "@example.invalid";
    await signIn(page, live.admin);
    await page.goto(live.org + "/members");
    await page.getByRole("button", { name: "Invitations" }).click();
    await page.getByLabel("Email address").fill(email);
    await page.getByText("Send invitation", { exact: true }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    const invite = await token("INVITE");
    await page.goto("/complete/INVITE#" + invite);
    await page.getByLabel("First name").fill("New");
    await page.getByLabel("Last name").fill("Volunteer");
    const password = randomUUID();
    await page.getByLabel("New password").fill(password);
    await page.getByText("Join organization", { exact: true }).click();
    await expect(page.getByText(/Your account has been updated/)).toBeVisible();
    expect(
      (await complete({ purpose: "INVITE", token: invite, password })).status(),
    ).toBe(422);
    await signIn(page, { email, password });
    for (const address of ["nobody@example.invalid", email]) {
      const response = await request.post(apiUrl + "/account/recover", {
        data: { email: address },
      });
      expect(response.status()).toBe(200);
      expect(await response.text()).toBe("");
    }
    const prior = await (
      await request.post(apiUrl + "/auth/login", { data: { email, password } })
    ).json();
    const reset = {
      purpose: "RESET",
      token: await token("RESET"),
      password: randomUUID(),
    };
    expect((await complete(reset)).ok()).toBe(true);
    expect((await complete(reset)).status()).toBe(422);
    expect(
      (
        await request.get(apiUrl + "/auth/me", {
          headers: { Authorization: "Bearer " + prior.accessToken },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await request.post(apiUrl + "/auth/refresh", {
          data: { refreshToken: prior.refreshToken },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await request.post(apiUrl + "/auth/login", {
          data: { email, password },
        })
      ).status(),
    ).toBe(401);
  } finally {
    smtp.close();
  }
});
