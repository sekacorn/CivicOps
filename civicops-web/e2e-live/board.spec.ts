import { expect, signIn, test } from "./fixtures";

test("Member establishes quorum and votes once, then the manager approves minutes", async ({
  page,
  live,
}) => {
  const { admin, org, other, member } = live;
  const manager = await member("BOARD_MANAGER");
  const voter = await member("BOARD_MEMBER");
  const staff = await page.context().newPage();
  await signIn(staff, manager);
  async function director(firstName: string, userId?: string) {
    const { id } = await manager.post(`${org}/board-members`, {
      firstName,
      lastName: "Director",
      joinedDate: "2025-01-01",
      userId,
    });
    await staff.goto(`${org}/board/members/${id}`);
    await staff.getByLabel("Term start").fill("2025-01-01");
    await staff.getByLabel("Term end").fill("2027-12-31");
    await staff.getByRole("button", { name: "Add term" }).click();
    await expect(staff.getByText("Board term added.")).toBeVisible();
    await staff.reload();
    await expect(staff.getByText(/2025-01-01 to 2027-12-31/)).toBeVisible();
    return id;
  }
  const mover = await director("Harbor", voter.id);
  const seconder = await director("River");
  const meeting = await manager.post(`${org}/board-meetings`, {
    title: "Test board meeting",
    meetingType: "REGULAR",
    quorumRequired: 2,
    startDateTime: "2026-09-10T16:00:00Z",
    endDateTime: "2026-09-10T17:00:00Z",
  });
  const path = `${org}/board-meetings/${meeting.id}`;
  const view = `${org}/board/meetings/${meeting.id}`;
  await manager.post(`${path}/publish`);
  await staff.goto(view);
  await staff
    .getByRole("combobox", { name: "Board member" })
    .selectOption(seconder);
  await staff.getByRole("combobox", { name: "Status" }).selectOption("REMOTE");
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff.getByText("River Director · REMOTE")).toBeVisible();
  await signIn(page, voter);
  await page.goto(`${org}/board`);
  await page.getByRole("link", { name: "Test board meeting" }).click();
  await expect(page.getByText("Not met", { exact: true })).toBeVisible();
  await expect(page.getByText("River Director · REMOTE")).toHaveCount(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Met", { exact: true })).toBeVisible();
  expect(await manager.get(`${path}/quorum`)).toMatchObject({
    quorumMet: true,
    presentOrRemote: 2,
  });

  await staff.goto(view);
  await expect(staff.getByText("River Director · REMOTE")).toBeVisible();
  await expect(staff.getByText("Harbor Director · PRESENT")).toBeVisible();
  await staff.getByRole("button", { name: "Start", exact: true }).click();
  await expect(staff.getByText("IN PROGRESS", { exact: true })).toBeVisible();
  const motion = await manager.post(`${path}/motions`, {
    movedByBoardMemberId: mover,
    motionText: "Test budget",
  });
  const motionPath = `${org}/board-motions/${motion.id}`;
  await manager.post(`${motionPath}/second`, {
    secondedByBoardMemberId: seconder,
  });
  await manager.post(`${motionPath}/open-voting`);
  await page.goto(view);
  await page.getByRole("link", { name: /Test budget/ }).click();
  const vote = page.getByRole("button", { name: "Vote", exact: true });
  await vote.click();
  await expect(page.getByText("Your vote was recorded.")).toBeVisible();
  await expect(vote).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Motion votes" })).toHaveCount(
    0,
  );
  await page.reload();
  const duplicate = page.waitForResponse(
    `**/board-motions/${motion.id}/votes/me`,
  );
  await vote.click();
  expect((await duplicate).status()).toBe(409);
  await expect(page.getByRole("alert")).toContainText(/already voted/);
  expect(await manager.get(`${motionPath}/votes`)).toHaveLength(1);
  expect((await manager.post(`${motionPath}/close-voting`)).yesVotes).toBe(1);

  await staff.reload();
  const minutes = staff.getByLabel("Minutes");
  await minutes.fill("Budget approved by the test board.");
  await staff.getByRole("button", { name: "Save minutes" }).click();
  await staff.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(staff.getByText("SUBMITTED", { exact: true })).toBeVisible();
  expect((await voter.raw("GET", `${path}/minutes`)).status()).toBe(403);
  await page.goto(view);
  const readMinutes = page.getByRole("button", {
    name: "View approved minutes",
  });
  await readMinutes.click();
  await expect(
    page.getByText("No approved minutes are available."),
  ).toBeVisible();
  await expect(
    page.getByText("Budget approved by the test board."),
  ).toHaveCount(0);
  await staff.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(staff.getByText("APPROVED", { exact: true })).toBeVisible();
  await staff.reload();
  await expect(minutes).toHaveValue("Budget approved by the test board.");
  await expect(minutes).not.toBeEditable();
  await readMinutes.click();
  await expect(
    page.getByText("Budget approved by the test board."),
  ).toBeVisible();
  expect(await voter.get(`${path}/minutes`)).toMatchObject({
    status: "APPROVED",
    approvedByUserId: manager.id,
  });
  expect(
    (
      await admin.raw("GET", `${other}/board-meetings/${meeting.id}/minutes`)
    ).status(),
  ).toBe(404);
});
