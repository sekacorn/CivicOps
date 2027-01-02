import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { type Account, expect, signIn, test } from "./fixtures";

async function openEvent(
  admin: Account,
  org: string,
  options: { name?: string; registrationDeadline?: string } = {},
) {
  const start = Date.now() + 86_400_000;
  const event = await admin.post(`${org}/events`, {
    name: "Community cleanup",
    eventType: "COMMUNITY_OUTREACH",
    registrationRequired: true,
    startDateTime: new Date(start).toISOString(),
    endDateTime: new Date(start + 3_600_000).toISOString(),
    capacity: 1,
    waitlistEnabled: true,
    ...options,
  });
  const path = `${org}/events/${event.id}`;
  await admin.post(`${path}/publish`);
  await admin.post(`${path}/open-registration`);
  return path;
}

async function confirmCancellation(page: Page) {
  const dialog = page.getByRole("alertdialog", { name: "Cancel registration" });
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Confirm cancellation" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
}

async function checkMobileView(page: Page) {
  await page.setViewportSize({ width: 320, height: 760 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  const result = await new AxeBuilder({ page })
    .include("cop-event-detail")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((issue) => issue.id)).toEqual([]);
}

test("a coordinator's dashboard matches the event report and clears on switching organizations", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const user = await member("EVENT_COORDINATOR");
  await admin.post(`${other}/memberships`, {
    userId: user.id,
    role: "EVENT_COORDINATOR",
  });
  const event = await openEvent(admin, org);
  for (const name of ["first", "waiting"]) {
    await admin.post(`${event}/registrations`, {
      attendeeName: name,
      attendeeEmail: `${name}@example.invalid`,
    });
  }
  await openEvent(admin, org, {
    name: "Closed to new signups",
    registrationDeadline: new Date(Date.now() - 86_400_000).toISOString(),
  });
  const cancelled = await openEvent(admin, org, { name: "Cancelled cleanup" });
  await admin.post(`${cancelled}/cancel`);
  const summary = await user.get(`${org}/event-reports/summary`);
  expect(summary).toMatchObject({
    totalEvents: 3,
    upcomingEvents: 2,
    openRegistrationEvents: 1,
    availableSeats: 0,
  });
  const report = await user.get(`${event}/report`);
  expect(report.waitlisted).toBe(1);
  await signIn(page, user);
  const organization = page.getByRole("combobox", { name: "Organization" });
  await organization.selectOption(org.split("/").at(-1)!);
  const events = page.getByRole("article", { name: "Events from today (UTC)" });
  await expect(
    events.getByText("Upcoming events").locator("..").locator("dd"),
  ).toHaveText(String(summary.upcomingEvents));
  await expect(
    events.getByText("Registration open").locator("..").locator("dd"),
  ).toHaveText(String(summary.openRegistrationEvents));
  await expect(
    events.getByText("Waitlisted attendees").locator("..").locator("dd"),
  ).toHaveText(String(report.waitlisted));
  await expect(
    events.getByText("Seats available").locator("..").locator("dd"),
  ).toHaveText(String(report.remainingCapacity));
  await organization.selectOption(other.split("/").at(-1)!);
  await expect(events).toContainText("No open registrations");
  await expect(events.getByText("Waitlisted attendees")).toHaveCount(0);
  await expect(events.getByRole("link")).toHaveAttribute(
    "href",
    `${other}/events`,
  );
});

test("concurrent capacity edits and signups cannot oversell or skip an existing waitlist", async ({
  live,
}) => {
  const { admin, org, member } = live;
  const user = await member("VOLUNTEER");
  const event = await openEvent(admin, org);
  const guest = (name: string) =>
    admin.post(`${event}/registrations`, {
      attendeeName: name,
      attendeeEmail: `${name}@example.invalid`,
    });
  await guest("first");
  const waiting = await guest("waiting");
  const [, newcomer] = await Promise.all([
    admin.patch(event, { capacity: 2 }),
    user.post(`${event}/registrations/me`, {}),
  ]);
  expect(newcomer.status).toBe("WAITLISTED");
  expect(
    (await admin.get(`${org}/event-registrations/${waiting.id}`)).status,
  ).toBe("REGISTERED");
  expect(await admin.get(`${event}/report`)).toMatchObject({
    registered: 2,
    waitlisted: 1,
    remainingCapacity: 0,
  });

  const race = await openEvent(admin, org);
  await admin.patch(race, { capacity: 2, waitlistEnabled: false });
  await admin.post(`${race}/registrations`, {
    attendeeName: "First",
    attendeeEmail: "first@example.invalid",
  });
  const results = await Promise.all([
    admin.raw("PATCH", race, { capacity: 1 }),
    user.raw("POST", `${race}/registrations/me`, {}),
  ]);
  expect(results.filter((result) => result.ok())).toHaveLength(1);
  expect(results.filter((result) => result.status() === 422)).toHaveLength(1);
  const report = await admin.get(`${race}/report`);
  expect(report.registered).toBe(report.capacity);
});

test("members can re-register and cancel after reload while waiting attendees keep priority", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const event = await openEvent(admin, org);
  const user = await member("VOLUNTEER");
  const second = await member("VOLUNTEER");
  const third = await member("VOLUNTEER");
  await admin.post(`${other}/memberships`, {
    userId: user.id,
    role: "VOLUNTEER",
  });
  const mine = `${event}/registrations/me`;
  await signIn(page, user);
  await page.goto(event);
  const registration = page.getByRole("region", { name: "My registration" });
  const register = registration.getByRole("button", {
    name: "Register myself",
  });
  const cancel = registration.getByRole("button", {
    name: "Cancel my registration",
  });
  await register.press("Enter");
  await expect(registration).toContainText("REGISTERED");
  await expect(
    page.getByRole("status").filter({ hasText: "You are registered." }),
  ).toBeVisible();
  const first = await user.get(mine);
  await expect(
    page.getByRole("table", { name: "Event registrations" }),
  ).toHaveCount(0);
  expect((await user.raw("GET", `${event}/registrations`)).status()).toBe(403);
  expect((await user.raw("GET", mine.replace(org, other))).status()).toBe(404);

  expect((await second.post(mine, {})).status).toBe("WAITLISTED");
  expect((await third.post(mine, {})).status).toBe("WAITLISTED");
  await cancel.press("Enter");
  await confirmCancellation(page);
  await expect(register).toBeEnabled();
  await expect(
    page.getByRole("region", { name: "Event report" }),
  ).toContainText(/Waitlisted\s*1/);
  expect((await second.get(mine)).status).toBe("REGISTERED");
  expect((await third.get(mine)).status).toBe("WAITLISTED");

  await admin.patch(event, { capacity: 2 });
  expect((await third.get(mine)).status).toBe("REGISTERED");
  await register.press("Enter");
  await expect(registration).toContainText("WAITLISTED");
  expect((await user.get(mine)).id).not.toBe(first.id);
  await page.reload();
  await expect(registration).toContainText("WAITLISTED");
  await checkMobileView(page);
  await cancel.press("Enter");
  await confirmCancellation(page);
  await expect(register).toBeEnabled();
  expect((await user.raw("GET", mine)).status()).toBe(404);
  expect(await admin.get(`${event}/report`)).toMatchObject({
    registered: 2,
    waitlisted: 0,
    cancelled: 2,
  });
});

test("a coordinator can cancel a waitlisted registration on page two", async ({
  page,
  live,
}) => {
  const { admin, org, member } = live;
  const coordinator = await member("EVENT_COORDINATOR");
  const event = await openEvent(admin, org);
  for (let n = 1; n <= 51; n++) {
    await coordinator.post(`${event}/registrations`, {
      attendeeName: `Guest ${n}`,
      attendeeEmail: `guest-${n}@example.invalid`,
    });
  }
  await signIn(page, coordinator);
  await page.goto(event);
  await page.getByRole("button", { name: "Next", exact: true }).press("Enter");
  const row = page.getByRole("row", { name: /Guest 51/ });
  await expect(row).toContainText("WAITLISTED");
  await checkMobileView(page);
  await row
    .getByRole("button", { name: "Cancel registration for Guest 51" })
    .press("Enter");
  await confirmCancellation(page);
  await expect(row).toContainText("CANCELLED");
  await expect(
    page.getByRole("status").filter({ hasText: "Page 2 of 2" }),
  ).toBeVisible();
  expect(await admin.get(`${event}/report`)).toMatchObject({
    registered: 1,
    waitlisted: 49,
  });
});

test("a program manager has a read-only roster without private contact details", async ({
  page,
  live,
}) => {
  const { admin, org, member } = live;
  const manager = await member("PROGRAM_MANAGER");
  const event = await openEvent(admin, org);
  const entry = await admin.post(`${event}/registrations`, {
    attendeeName: "Guest",
    attendeeEmail: "guest@example.invalid",
  });
  await signIn(page, manager);
  await page.goto(event);
  await expect(page.getByRole("row", { name: /Guest/ })).toBeVisible();
  const detail = page.locator("cop-event-detail");
  await expect(detail).not.toContainText("guest@example.invalid");
  await expect(detail.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await expect(detail.locator("button:not([disabled])")).toHaveCount(0);
  const resource = `${org}/event-registrations/${entry.id}`;
  expect(
    (await manager.raw("POST", `${event}/registrations/me`, {})).status(),
  ).toBe(403);
  expect((await manager.raw("POST", `${resource}/cancel`)).status()).toBe(403);
  expect((await manager.raw("GET", resource)).status()).toBe(403);
  await page.goto(`${event}/edit`);
  await expect(page).toHaveURL(/\/dashboard$/);
});
