import { expect, signIn, test } from "./fixtures";

test("Equipment manager checks out and returns an asset", async ({
  page,
  live,
}) => {
  const { admin, member, org, other } = live;
  const manager = await member("EQUIPMENT_MANAGER");
  const asset = await manager.post(`${org}/equipment`, {
    assetTag: "KIT-01",
    name: "Test projector",
    condition: "GOOD",
  });
  const path = `${org}/equipment/${asset.id}`;
  await signIn(page, manager);
  await page.goto(path);
  await page.getByRole("button", { name: "Check out", exact: true }).click();
  await page.getByLabel("External borrower name").fill("Fixture Borrower");
  await page.getByLabel("Due in your local time").fill("2099-06-01T14:00");
  await page.getByRole("button", { name: "Confirm checkout" }).click();
  await expect(
    page.getByText("CHECKED OUT", { exact: true }).first(),
  ).toBeVisible();
  expect((await manager.get(path)).status).toBe("CHECKED_OUT");
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.getByText(/Borrower: Fixture Borrower/)).toBeVisible();
  await page.getByLabel("Return condition").selectOption("FAIR");
  await page.getByRole("button", { name: "Complete check-in" }).click();
  await expect(page.getByText("AVAILABLE", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("table", { name: "Checkout history" }),
  ).toContainText("RETURNED");
  expect(await manager.get(path)).toMatchObject({
    condition: "FAIR",
    status: "AVAILABLE",
  });
  expect(
    (await admin.raw("GET", `${other}/equipment/${asset.id}`)).status(),
  ).toBe(404);
});

test("Facility manager approves one reservation and rejects an overlapping request", async ({
  page,
  live,
}) => {
  const { member, org, admin, other } = live;
  const manager = await member("FACILITY_MANAGER");
  const facility = await manager.post(`${org}/facilities`, {
    name: "Test center",
    facilityType: "COMMUNITY_CENTER",
    timezone: "UTC",
  });
  const site = `${org}/facilities/${facility.id}`;
  const space = await manager.post(`${site}/spaces`, {
    name: "Hall",
    reservable: true,
  });
  await manager.put(`${site}/operating-hours`, [
    {
      dayOfWeek: "MONDAY",
      openTime: "08:00",
      closeTime: "18:00",
      closed: false,
    },
  ]);
  const reserve = (title: string, hour: string) =>
    manager.post(`${org}/facility-reservations`, {
      title,
      facilitySpaceId: space.id,
      startDateTime: `2035-01-01T${hour}:00:00Z`,
      endDateTime: "2035-01-01T12:00:00Z",
    });
  const first = await reserve("Morning meeting", "10");
  const second = await reserve("Overlapping meeting", "11");
  await signIn(page, manager);
  await page.goto(`${org}/facilities/reservations/${first.id}`);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("APPROVED", { exact: true })).toBeVisible();
  await page.goto(`${org}/facilities/reservations/${second.id}`);
  const attempt = page.waitForResponse(
    `**/facility-reservations/${second.id}/approve`,
  );
  await page.getByRole("button", { name: "Approve" }).click();
  expect((await attempt).status()).toBe(422);
  await expect(page.getByRole("alert")).toContainText("RESERVATION_CONFLICT");
  await expect(page.getByText("PENDING", { exact: true })).toBeVisible();
  await page.getByLabel("Rejection reason").fill("Hall already reserved");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("REJECTED", { exact: true })).toBeVisible();
  expect(
    (await manager.get(`${org}/facility-reservations/${first.id}`)).status,
  ).toBe("APPROVED");
  expect(
    (await manager.get(`${org}/facility-reservations/${second.id}`)).status,
  ).toBe("REJECTED");
  expect(
    (
      await admin.raw("GET", `${other}/facility-reservations/${first.id}`)
    ).status(),
  ).toBe(404);
});
