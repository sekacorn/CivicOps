import AxeBuilder from "@axe-core/playwright";
import { expect, Page, test } from "@playwright/test";
import type { PreviewServer } from "vite";

// Serve only the built web application. The preview never proxies to an operator's API.
let server: PreviewServer;
test.beforeAll(async () => {
  const { preview } = await import("vite");
  server = await preview({
    configFile: false,
    build: { outDir: "dist/civicops-web/browser" },
    preview: { host: "127.0.0.1", port: 45139, strictPort: true },
  });
});
test.afterAll(async () => {
  await server?.close();
});

async function checkPage(page: Page) {
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

// Synthetic records only. Every API request in the signed-in tests stays in this browser context.
async function signIn(page: Page, failFirstEventReport = false) {
  const organizations = [
    { id: "first", name: "Harbor Community Network", active: true },
    { id: "second", name: "Second organization", active: true },
  ];
  const endpoints: Record<string, unknown> = {
    "auth/login": {
      accessToken: "fixture-access",
      refreshToken: "fixture-refresh",
    },
    "auth/me": { id: "user", firstName: "Avery", lastName: "Morgan" },
    "auth/me/memberships": organizations.map((o) => ({
      organizationId: o.id,
      role: "ORG_ADMIN",
      active: true,
    })),
    organizations,
    "auth/logout": {},
    "organizations/first/events/meeting": {
      id: "meeting",
      name: "Community meeting",
      status: "DRAFT",
      startDateTime: "2030-06-01T08:30:00Z",
      endDateTime: "2030-06-01T09:30:00Z",
    },
    "organizations/first/events/meeting/report": { capacity: 24 },
    "organizations/first/events/meeting/registrations": {
      content: [],
      totalElements: 0,
    },
  };
  for (const org of organizations) {
    const scope = "organizations/" + org.id + "/";
    endpoints[scope + "event-reports/summary"] = {
      totalEvents: 7,
      upcomingEvents: 4,
      openRegistrationEvents: 2,
      availableSeats: 12,
      unlimitedEvents: 1,
      activeWaitlist: 3,
    };
    endpoints[scope + "volunteer-reports/summary"] = {
      upcomingShifts: 1,
      openShiftCapacity: 3,
      approvedHours: 26,
      pendingHourEntries: 2,
    };
    endpoints[scope + "food-pantry-reports/inventory-summary"] = {
      lowStockItemCount: 0,
      expiredLotCount: 1,
      expiringSoonLotCount: 0,
    };
    endpoints[scope + "equipment-reports/summary"] = {
      overdueCheckouts: 0,
      checkedOutAssets: 2,
      maintenanceAssets: 0,
    };
    endpoints[scope + "facility-reports/summary"] = {
      pendingReservations: 0,
      approvedReservations: 0,
    };
    endpoints[scope + "donation-reports/summary"] = {
      activeCampaigns: 1,
      totalDonations: 8,
    };
    endpoints[scope + "case-reports/summary"] = {
      overdueTasks: 0,
      openCases: 0,
      inProgressCases: 0,
      onHoldCases: 0,
    };
    endpoints[scope + "scholarship-reports/summary"] = {
      activePrograms: 1,
      applicationsSubmitted: 0,
      applicationsUnderReview: 2,
    };
    endpoints[scope + "board-reports/summary"] = {
      activeBoardMembers: 3,
      activeCommittees: 1,
      quorumFailures: 0,
    };
    endpoints["organizations/" + org.id + "/grant-reports/summary"] = {
      totalGrants: 4,
      activeGrants: 3,
      totalAwarded: org.id === "first" ? 180000 : 98000,
      totalSpent: 12000,
      remainingBalance: org.id === "first" ? 168000 : 86000,
      reportsDueSoon: 2,
    };
  }
  await page.route("**/api/v1/**", async (route) => {
    const key = new URL(route.request().url()).pathname.slice(
      "/api/v1/".length,
    );
    if (failFirstEventReport && key.endsWith("/event-reports/summary")) {
      failFirstEventReport = false;
      await route.fulfill({ status: 503, json: {} });
      return;
    }
    if (!(key in endpoints)) throw Error("Unexpected request " + key);
    await route.fulfill({ json: endpoints[key] });
  });
  await page.goto("/login");
  await page.getByLabel("Email address").fill("avery@example.org");
  await page.getByLabel("Password", { exact: true }).fill("demo-only-input");
  await page.getByRole("button", { name: "Sign in" }).press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByText("Grant spending")).toBeVisible();
}

test("keyboard access, route focus and sign-in validation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await checkPage(page);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to main content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Sign in to CivicOps" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle(/Sign in/);
  await expect(page.getByRole("main")).toBeFocused();
  await checkPage(page);
  await page.getByRole("button", { name: "Sign in" }).press("Enter");
  await expect(page.getByLabel("Email address")).toBeFocused();
  await expect(page.getByLabel("Email address")).toHaveAccessibleDescription(
    /email address such as name@example\.org/,
  );
  await checkPage(page);
});

test("organization switch clears old totals and logout clears tab data", async ({
  page,
}) => {
  await signIn(page);
  await checkPage(page);
  await page
    .getByRole("combobox", { name: "Organization" })
    .selectOption("second");
  await expect(page.getByText("$98,000.00", { exact: true })).toBeVisible();
  await expect(page.getByText("$180,000.00", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate(() =>
      [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(
        (k) => k.startsWith("civicops."),
      ),
    ),
  ).toEqual([]);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("narrow screens reflow, menu supports Escape and required fields explain errors", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/");
  await checkPage(page);
  await signIn(page);
  await checkPage(page);
  const trigger = page.getByRole("button", { name: "Navigation menu" });
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav).toBeHidden();
  await trigger.press("Enter");
  await expect(nav.getByRole("link", { name: "Dashboard" })).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await checkPage(page);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(nav).toBeHidden();
  await page.goto("/organizations/first/grants/new");
  const field = page.getByLabel(/Grant name/);
  await field.focus();
  await page.keyboard.press("Tab");
  await expect(field).toHaveAccessibleDescription(/required/);
  await checkPage(page);
});

test("dismissing an event confirmation restores keyboard focus", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/organizations/first/events/meeting");
  const trigger = page.getByRole("button", { name: "Cancel event" });
  await trigger.press("Enter");
  const dialog = page.getByRole("alertdialog", {
    name: "Confirm event change",
  });
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    dialog.getByRole("button", { name: "Cancel event" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

for (const [timezoneId, expectedTime] of [
  ["America/New_York", /1:30:00\s*AM GMT-05:00/],
  ["Asia/Kathmandu", /12:15:00\s*PM GMT\+05:45/],
] as const) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId, locale: "en-US" });
    test("registration cutoff announces the local offset and preserves focus", async ({
      page,
    }) => {
      // The second occurrence of 1:30 am on the New York fall-back day.
      const deadline = "2030-11-03T06:30:00Z";
      await page.clock.install({ time: new Date("2030-11-03T06:00:00Z") });
      await signIn(page);
      await page.route(
        "**/api/v1/organizations/first/events/meeting",
        (route) =>
          route.fulfill({
            json: {
              id: "meeting",
              name: "Community meeting",
              status: "REGISTRATION_OPEN",
              registrationRequired: true,
              registrationDeadline: deadline,
              startDateTime: "2030-11-03T07:00:00Z",
              endDateTime: "2030-11-03T09:00:00Z",
            },
          }),
      );
      await page.goto("/organizations/first/events/meeting");
      const cutoff = page
        .getByRole("status")
        .filter({ has: page.locator("time") });
      await expect(cutoff.locator("time")).toHaveAttribute(
        "datetime",
        deadline,
      );
      await expect(cutoff).toContainText(expectedTime);
      const field = page.getByRole("textbox", { name: "Name" });
      await field.focus();
      await expect(field).toBeFocused();
      await page.clock.fastForward(31 * 60 * 1000);
      await expect(field).toHaveCount(0);
      await expect(cutoff).toContainText("Registration has ended.");
      await expect(cutoff).toBeFocused();
      await checkPage(page);
    });
  });
}

test("inbox read actions describe their notice and preserve keyboard position", async ({
  page,
}) => {
  await signIn(page);
  const inbox = "/organizations/first/inbox";
  await page.route("**/api/v1" + inbox + "?*", (route) =>
    route.fulfill({
      json: {
        items: ["EVENT_CANCELLED", "WAITLIST_PROMOTED"].map((kind, id) => ({
          id,
          kind,
          targetId: "event-" + id,
          createdAt: "2030-05-01T12:00:00Z",
          read: false,
        })),
        more: false,
        preferences: {
          events: true,
          deadlines: true,
          email: false,
          emailAvailable: false,
        },
      },
    }),
  );
  await page.route("**/api/v1" + inbox + "/0/read", (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.goto(inbox);
  const buttons = page.getByRole("button", { name: "Mark as read" });
  await expect(buttons).toHaveCount(2);
  await expect(buttons.first()).toHaveAccessibleDescription(/cancelled.*2030/);
  await expect(buttons.last()).toHaveAccessibleDescription(/seat opened.*2030/);
  await checkPage(page);
  await buttons.first().press("Enter");
  await expect(buttons).toHaveCount(1);
  await expect(page.getByRole("link", { name: /cancelled/ })).toBeFocused();

  // Moving away before the reply must not pull focus back to the notice.
  const preferences = page.getByLabel(
    "Event cancellations and waitlist promotions",
  );
  await page.route("**/api/v1" + inbox + "/1/read", async (route) => {
    await preferences.focus();
    await route.fulfill({ status: 204 });
  });
  await buttons.press("Enter");
  await expect(buttons).toHaveCount(0);
  await expect(preferences).toBeFocused();
});

test("blocked browser storage still permits a temporary session", async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      });
    }
  });
  await signIn(page);
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
});

test("landing page links work in forced colors with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy & access" }).press("Enter");
  await expect(
    page.getByRole("region", { name: "Privacy & access" }),
  ).toBeFocused();
  await expect(
    page.getByRole("region", { name: "Privacy & access" }),
  ).toBeInViewport();
});

const assertReadable = async (page: Page) => {
  const issues = await page.evaluate(() => {
    const failures: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1)
      failures.push("page overflow");
    for (const node of document.querySelectorAll<HTMLElement>(
      "button, a[href], h1, h2, label, [role=button]",
    )) {
      if (node.offsetWidth < 2 || !node.innerText.trim()) continue;
      const style = getComputedStyle(node);
      if (style.display === "inline" || style.visibility === "hidden") continue;
      if (
        node.scrollWidth > node.clientWidth + 2 ||
        (node.scrollHeight > node.clientHeight + 2 &&
          style.overflowY === "hidden")
      ) {
        failures.push(node.tagName + " " + node.innerText.slice(0, 50));
      }
    }
    return failures;
  });
  expect(issues).toEqual([]);
};

test("increased spacing at 320 pixels keeps the dashboard, grant and confirmation usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const spacing = `* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }
p { margin-block-end: 2em !important; }`;
  await signIn(page);
  await page.addStyleTag({ content: spacing });
  await assertReadable(page);
  const switcher = page.getByRole("combobox", { name: "Organization" });
  await switcher.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByText("$98,000.00", { exact: true })).toBeVisible();
  await expect(switcher).toBeFocused();
  await page.goto("/organizations/first/grants/new");
  await expect(page.getByLabel(/Grant name/)).toBeVisible();
  await page.addStyleTag({ content: spacing });
  await assertReadable(page);
  await page.goto("/organizations/first/events/meeting");
  const cancel = page.getByRole("button", { name: "Cancel event" });
  await cancel.press("Enter");
  await page.addStyleTag({ content: spacing });
  const dialog = page.getByRole("alertdialog", {
    name: "Confirm event change",
  });
  await expect(dialog).toBeVisible();
  await assertReadable(page);
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(cancel).toBeFocused();
});

test("double root text size preserves landing and login actions", async ({
  page,
}) => {
  for (const route of ["/", "/login"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await assertReadable(page);
    await checkPage(page);
  }
});

test("dashboard retry keeps keyboard focus with the failed report", async ({
  page,
}) => {
  await signIn(page, true);
  const card = page.getByRole("article", { name: /Events from today/ });
  await expect(card.getByRole("alert")).toContainText("Could not load");
  await card.getByRole("button", { name: /Retry Events/ }).press("Enter");
  await expect(card.getByText("Upcoming events")).toBeVisible();
  await expect(card.getByRole("heading")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(card.getByRole("link")).toBeFocused();
});
