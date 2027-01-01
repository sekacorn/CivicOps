import AxeBuilder from "@axe-core/playwright";
import { expect, signIn, test } from "./fixtures";

test("link a volunteer, track attendance and keep assignment-backed grant evidence", async ({
  page,
  live,
}) => {
  const { admin, member, org, other } = live;
  const volunteer = await member("VOLUNTEER");
  const coordinator = await member("VOLUNTEER_COORDINATOR");
  const outsider = await member("VOLUNTEER", other);
  const date = new Date().toISOString().slice(0, 10);
  const start = Date.now() + 3600000;
  const at = (hours: number) => new Date(start + hours * 3600000).toISOString();
  const grant = await admin.post(`${org}/grants`, {
    grantName: "Neighborhood service",
    grantorName: "Synthetic foundation",
    awardAmount: 5000,
  });
  const event = await admin.post(`${org}/events`, {
    name: "Supply drive",
    eventType: "VOLUNTEER_ACTIVITY",
    linkedGrantId: grant.id,
    startDateTime: at(0),
    endDateTime: at(6),
  });
  await admin.post(`${org}/events/${event.id}/publish`);
  const opportunity = await admin.post(`${org}/volunteer-opportunities`, {
    title: "Sorting",
    startAt: at(0),
    endAt: at(6),
    eventId: event.id,
  });
  const path = `${org}/volunteer-opportunities/${opportunity.id}`;
  await admin.post(`${path}/open`);
  const create = (firstName: string) =>
    coordinator.post(`${org}/volunteers`, {
      firstName,
      lastName: "Volunteer",
      email: firstName + "@example.invalid",
      status: "ACTIVE",
      notes: "For staff only",
    });
  const profile = await create("Robin");
  const separate = await create("Pat");
  const assign = async (title: string, offset: number, volunteerId: string) => {
    const shift = await coordinator.post(`${path}/shifts`, {
      title,
      startAt: at(offset),
      endAt: at(offset + 2),
      capacity: 2,
    });
    return coordinator.post(`${org}/volunteer-shifts/${shift.id}/assignments`, {
      volunteerId,
    });
  };
  const linked = await assign("Pack boxes", 0, profile.id);
  await assign("Clean up", 2, profile.id);
  const hidden = await assign("Deliver kits", 4, separate.id);
  const profiles = `${org}/volunteers`;
  const link = `${profiles}/${profile.id}/link`;
  expect(
    (await coordinator.raw("POST", link, { userId: volunteer.id })).status(),
  ).toBe(403);
  expect(
    (await coordinator.raw("GET", `${profiles}/linkable-members`)).status(),
  ).toBe(403);
  expect(
    (await admin.raw("POST", link, { userId: outsider.id })).status(),
  ).toBe(422);
  expect(
    (await admin.raw("POST", link, { userId: coordinator.id })).status(),
  ).toBe(422);
  expect((await volunteer.raw("GET", `${profiles}/me`)).status()).toBe(403);
  await signIn(page, admin);
  await page.goto(profiles);
  await page.getByRole("button", { name: "Robin Volunteer" }).press("Enter");
  await page.getByLabel("Member account").selectOption(volunteer.id);
  await page.getByRole("button", { name: "Link member" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Link member" })
    .press("Enter");
  await expect(page.getByText("Member account linked.").first()).toBeVisible();
  expect((await volunteer.get(`${profiles}/me`)).notes).toBeNull();
  expect(
    (
      await volunteer.raw("GET", `${profiles}/${separate.id}/assignments`)
    ).status(),
  ).toBe(403);
  expect(
    (
      await volunteer.raw(
        "POST",
        `${org}/volunteer-assignments/${hidden.id}/cancel`,
      )
    ).status(),
  ).toBe(403);
  expect(
    (
      await volunteer.raw(
        "POST",
        `${org}/volunteer-assignments/${linked.id}/check-in`,
      )
    ).status(),
  ).toBe(403);
  expect(
    (await admin.get(`${other}/volunteers/${profile.id}/assignments`)).content,
  ).toHaveLength(0);

  const staff = await page.context().newPage();
  await signIn(staff, coordinator);
  await staff.goto(profiles);
  await staff.getByRole("button", { name: "Robin Volunteer" }).click();
  const assignment = staff
    .getByRole("article")
    .filter({ hasText: "Pack boxes" });
  await assignment.getByRole("button", { name: "Check in" }).click();
  await assignment.getByRole("button", { name: "Check out" }).click();
  await expect(assignment).toContainText("ATTENDED");

  const personal = await page.context().newPage();
  await signIn(personal, volunteer);
  await expect(
    personal.getByRole("article", { name: "My volunteer work" }),
  ).toContainText("My assignments");
  await expect(
    personal.getByText("Hour entries awaiting approval"),
  ).toHaveCount(0);
  await personal.getByRole("link", { name: "Open My volunteer work" }).click();
  await expect(personal).toHaveURL(new RegExp(profiles + "$"));
  await expect(
    personal.getByRole("heading", { name: "My assignments" }),
  ).toBeVisible();
  await expect(
    personal.getByRole("article").filter({ hasText: "Pack boxes" }),
  ).toContainText("ATTENDED");
  await expect(personal.getByText("Deliver kits")).toHaveCount(0);
  await expect(
    personal.getByRole("heading", { name: "Volunteer directory" }),
  ).toHaveCount(0);
  await personal
    .getByRole("button", { name: "Cancel assignment" })
    .press("Enter");
  await personal
    .getByRole("alertdialog")
    .getByRole("button", { name: "Cancel assignment" })
    .press("Enter");
  await expect(
    personal.getByRole("article").filter({ hasText: "Clean up" }),
  ).toContainText("CANCELLED");
  const selector = personal.getByRole("combobox", { name: "Assignment" });
  await expect(selector.locator("option")).toHaveCount(2);
  await selector.selectOption(linked.id);
  const hours = personal.getByRole("spinbutton", { name: "Hours" });
  await hours.fill("2");
  await personal.getByRole("button", { name: "Record hours" }).press("Enter");
  await expect(personal.getByText("SUBMITTED", { exact: true })).toHaveCount(1);
  await expect(selector).toHaveValue("");
  await hours.fill("1");
  await personal.getByRole("button", { name: "Record hours" }).press("Enter");
  await expect(personal.getByText("SUBMITTED", { exact: true })).toHaveCount(2);
  await personal.setViewportSize({ width: 320, height: 720 });
  expect(
    await personal.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const results = await new AxeBuilder({ page: personal })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);

  await staff.reload();
  const approve = staff.getByRole("button", { name: "Approve", exact: true });
  await expect(approve).toHaveCount(2);
  await approve.first().click();
  await expect(approve).toHaveCount(1);
  await approve.click();
  await expect(staff.getByText("No pending hour entries.")).toBeVisible();
  await admin.post(`${org}/events/${event.id}/cancel`);
  await personal.reload();
  await expect(personal.getByText("APPROVED", { exact: true })).toHaveCount(2);
  await expect(
    personal.getByRole("article").filter({ hasText: "ATTENDED" }),
  ).toContainText("Pack boxes");
  const totals = await coordinator.get(
    `${org}/volunteer-reports/summary?from=${date}&to=${date}`,
  );
  expect(totals.approvedHours).toBe(3);
  expect(totals.pendingHourEntries).toBe(0);
  const template = await admin.post(`${org}/grant-report-templates`, {
    name: "Volunteer outcomes",
  });
  await admin.post(`${org}/grant-report-templates/${template.id}/sections`, {
    sectionKey: "outcomes",
    title: "Outcomes",
    sequenceNumber: 1,
    sectionType: "OUTCOMES",
    required: true,
  });
  const report = await admin.post(`${org}/grants/${grant.id}/reports`, {
    templateId: template.id,
    reportingPeriodStart: date,
    reportingPeriodEnd: date,
    selectedSources: ["GRANT", "VOLUNTEERS"],
  });
  await admin.post(`${org}/grant-reports/${report.id}/generate`);
  const evidence = await admin.get(
    `${org}/grant-reports/${report.id}/evidence`,
  );
  expect(evidence).toContainEqual(
    expect.objectContaining({
      metricKey: "volunteer.approved_hours",
      numericValue: 2,
    }),
  );
});
