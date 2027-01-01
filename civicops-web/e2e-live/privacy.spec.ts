import { expect, signIn, test } from "./fixtures";

test("Only the assigned case worker can open the case and its notes", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const worker = await member("CASE_WORKER");
  const unrelated = await member("CASE_WORKER");
  const client = await admin.post(`${org}/clients`, {
    firstName: "Synthetic",
    lastName: "Client",
  });
  const record = await admin.post(`${org}/cases`, {
    clientId: client.id,
    caseNumber: "TEST-01",
    title: "Fixture intake",
    caseType: "GENERAL_ASSISTANCE",
    priority: "NORMAL",
  });
  const path = `${org}/cases/${record.id}`;
  await admin.post(`${path}/assign`, { userId: worker.id });
  await signIn(page, worker);
  await page.getByRole("link", { name: "Cases", exact: true }).click();
  await page.getByRole("link", { name: /Fixture intake/ }).click();
  await expect(
    page.getByRole("heading", { name: "Fixture intake" }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: /^Note/ })
    .fill("Synthetic confidential note");
  await page.getByLabel("Private internal note").check();
  await page.getByRole("button", { name: "Add immutable note" }).click();
  await expect(page.getByText("Synthetic confidential note")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Synthetic confidential note")).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, unrelated);
  await page.goto(path);
  await expect(page.getByRole("alert")).toContainText("Access restricted");
  await expect(page.getByRole("main")).not.toContainText(
    /Fixture intake|Synthetic confidential note/,
  );
  for (const target of [path, `${path}/notes`, `${org}/clients/${client.id}`]) {
    const response = await unrelated.raw("GET", target);
    expect(response.status()).toBe(403);
    expect(await response.text()).not.toMatch(
      /Fixture intake|Synthetic confidential note/,
    );
  }
  expect((await unrelated.get(`${org}/cases`)).totalElements).toBe(0);
  expect(
    (await admin.raw("GET", `${other}/cases/${record.id}/notes`)).status(),
  ).toBe(404);
});

test("Only the assigned scholarship reviewer can see review materials, without financial or contact records", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const reviewer = await member("SCHOLARSHIP_REVIEWER");
  const unrelated = await member("SCHOLARSHIP_REVIEWER");
  const manager = await member("SCHOLARSHIP_MANAGER");
  const program = await admin.post(`${org}/scholarship-programs`, {
    name: "Test bursary",
    applicationOpenDate: "2020-01-01",
    applicationDeadline: "2099-05-01",
  });
  const path = `${org}/scholarship-programs/${program.id}`;
  await admin.post(`${path}/open`);
  const applicant = await admin.post(`${org}/scholarship-applicants`, {
    firstName: "Synthetic",
    lastName: "Applicant",
    email: "student@example.invalid",
  });
  const application = await admin.post(`${path}/applications`, {
    applicantId: applicant.id,
    personalStatement: "Synthetic review statement",
    eligibilityConfirmed: true,
    householdIncome: 12345,
  });
  const file = `${org}/scholarship-applications/${application.id}`;
  await admin.post(`${file}/submit`);
  await admin.post(`${path}/close`);
  await admin.post(`${path}/start-review`);
  const staff = await page.context().newPage();
  await signIn(staff, manager);
  await staff.goto(`${org}/scholarships/applications/${application.id}`);
  await staff.getByLabel("Reviewer user ID").fill(reviewer.id);
  await staff.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(staff.getByText("ASSIGNED", { exact: true })).toBeVisible();
  const [assignment] = await manager.get(`${file}/reviewers`);
  expect(assignment.reviewerUserId).toBe(reviewer.id);
  const review = `${org}/scholarships/reviews/${assignment.id}`;
  const material = `/scholarship-review-assignments/${assignment.id}/application`;
  await signIn(page, reviewer);
  await page.getByRole("link", { name: "Scholarships", exact: true }).click();
  await page.getByRole("link", { name: /ASSIGNED/ }).click();
  await expect(page.getByRole("main")).toContainText(
    "Synthetic review statement",
  );
  await expect(page.getByRole("main")).not.toContainText(
    /student@example.invalid|householdIncome/,
  );
  expect(
    (
      await reviewer.raw("GET", `${org}/scholarship-applicants/${applicant.id}`)
    ).status(),
  ).toBe(403);
  await page.getByRole("button", { name: "Start review" }).click();
  await expect(page.getByText("IN PROGRESS", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, unrelated);
  await page.goto(review);
  await expect(page.getByRole("alert")).toContainText("Access restricted");
  await expect(page.getByRole("button", { name: "Start review" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("main")).not.toContainText(
    /Synthetic review statement|Synthetic Applicant/,
  );
  const denied = await unrelated.raw("GET", org + material);
  expect(denied.status()).toBe(403);
  expect(await denied.text()).not.toContain("Synthetic review statement");
  expect(
    (await unrelated.get(`${org}/scholarship-reviews/me`)).totalElements,
  ).toBe(0);
  expect((await admin.raw("GET", other + material)).status()).toBe(404);
});
