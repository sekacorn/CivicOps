import { expect, signIn, test } from "./fixtures";

test("Grant manager records expenses and finalizes a report that remains unchanged after later spending", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const manager = await member("GRANT_MANAGER");
  const grant = await manager.post(`${org}/grants`, {
    grantName: "Test library",
    grantorName: "Test foundation",
    awardAmount: 1000,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
  });
  const path = `${org}/grants/${grant.id}`;
  for (const stage of [
    "start-application",
    "submit",
    "mark-awarded",
    "activate",
  ]) {
    await manager.post(`${path}/${stage}`);
  }
  const template = await manager.post(`${org}/grant-report-templates`, {
    name: "Test financial report",
    grantId: grant.id,
  });
  await manager.post(`${org}/grant-report-templates/${template.id}/sections`, {
    title: "Financials",
    sequenceNumber: 1,
    sectionKey: "financials",
    sectionType: "FINANCIAL",
    required: true,
  });
  const report = await manager.post(`${path}/reports`, {
    templateId: template.id,
    selectedSources: ["GRANT"],
    reportingPeriodStart: "2026-01-01",
    reportingPeriodEnd: "2026-12-31",
  });
  await signIn(page, manager);
  async function expense(description: string, amount: string) {
    await page.goto(path);
    await page.getByRole("button", { name: "Add expense" }).click();
    await page.getByLabel("Amount").fill(amount);
    await page.getByLabel("Date").fill("2026-07-15");
    await page.getByLabel("Category").selectOption("SUPPLIES");
    await page.getByLabel("Description").fill(description);
    await page.getByRole("button", { name: "Record expense" }).click();
    await expect(
      page.getByRole("rowheader", { name: description }),
    ).toBeVisible();
  }
  await expense("Books", "125.25");
  await expect(page.getByText("$874.75", { exact: true })).toBeVisible();
  const view = `${org}/grant-reporting/reports/${report.id}`;
  const source = `${org}/grant-reports/${report.id}`;
  await page.goto(view);
  await page.getByRole("button", { name: "Generate", exact: true }).click();
  const spent = page.getByRole("row", { name: /Grant total spent/ });
  await expect(spent).toContainText("125.25");
  await expect(page.getByRole("button", { name: "Finalize" })).toBeDisabled();
  await page.getByRole("button", { name: "Approve Financials" }).click();
  await page.getByRole("button", { name: "Finalize" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Finalize" })
    .click();
  await expect(
    page.getByText("FINALIZED", { exact: true }).first(),
  ).toBeVisible();
  const frozen = await manager.get(`${source}/export`);
  expect(frozen.status).toBe("FINALIZED");
  await expense("Folders", "24.75");
  await expect(page.getByText("$850.00", { exact: true })).toBeVisible();
  expect(await manager.get(`${path}/financial-summary`)).toMatchObject({
    totalSpent: 150,
    remainingBalance: 850,
  });
  expect(await manager.get(`${org}/grant-reports/summary`)).toMatchObject({
    totalSpent: 150,
    remainingBalance: 850,
  });
  await page.goto(view);
  await expect(spent).toContainText("125.25");
  await expect(page.getByRole("button", { name: "Regenerate" })).toHaveCount(0);
  expect((await manager.raw("POST", `${source}/regenerate`)).status()).toBe(
    422,
  );
  expect(await manager.get(`${source}/export`)).toEqual(frozen);
  expect(
    (
      await admin.raw("GET", `${other}/grant-reports/${report.id}/export`)
    ).status(),
  ).toBe(404);
});

test("Donation manager reverses a gift and reconciles the remaining total", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const manager = await member("DONATION_MANAGER");
  const donate = (amount: number) =>
    manager.post(`${org}/donations`, {
      amount,
      donationDate: "2026-07-15",
      paymentMethod: "CASH",
      anonymous: true,
    });
  const gift = await donate(75.5);
  await donate(25);
  const summary = `${org}/donation-reports/summary`;
  expect(await manager.get(summary)).toMatchObject({
    totalDonations: 2,
    totalAmount: 100.5,
  });
  await signIn(page, manager);
  await page.goto(`${org}/donations`);
  const totals = page.getByRole("region", { name: "Donation report summary" });
  await expect(totals).toContainText("$100.50");
  await page.getByRole("link", { name: "$75.50" }).click();
  await page.getByLabel("Reversal reason").fill("Synthetic duplicate gift");
  await page.getByRole("button", { name: "Reverse transaction" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Reverse donation" })
    .click();
  await expect(page.getByText("REVERSED", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Synthetic duplicate gift/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reverse transaction" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: /Giving operations/ }).click();
  await expect(totals).toContainText("$25.00");
  expect(await manager.get(summary)).toMatchObject({
    totalDonations: 1,
    totalAmount: 25,
  });
  expect(
    (await admin.raw("GET", `${other}/donations/${gift.id}`)).status(),
  ).toBe(404);
});
