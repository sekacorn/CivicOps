import { expect, signIn, test } from "./fixtures";

test("Pantry manager completes a distribution and reconciles two lots and the stock report", async ({
  page,
  live,
}) => {
  const { admin, org, member, other } = live;
  const manager = await member("FOOD_PANTRY_MANAGER");
  const pantry = await manager.post(`${org}/food-pantries`, {
    name: "Test pantry",
    timezone: "UTC",
  });
  const item = await manager.post(`${org}/pantry-items`, {
    name: "Canned pears",
    category: "CANNED_GOODS",
    unitType: "CAN",
    trackExpiration: true,
    reorderThreshold: 4,
  });
  const path = `${org}/food-pantries/${pantry.id}`;
  const receive = (
    lotNumber: string,
    quantity: number,
    expirationDate: string,
  ) =>
    manager.post(`${path}/inventory-receipts`, {
      itemId: item.id,
      lotNumber,
      quantity,
      expirationDate,
      receivedDate: "2025-01-01",
      sourceType: "DONATION",
    });
  const later = await receive("LATE", 5, "2099-01-01");
  const sooner = await receive("SOON", 2, "2098-01-01");
  const visit = await manager.post(`${path}/distribution-visits`, {
    recipientName: "Test household",
    householdSizeAtVisit: 2,
    visitDateTime: new Date().toISOString(),
  });
  const report = `${org}/food-pantry-reports/inventory-summary?pantryId=${pantry.id}`;
  expect((await manager.get(report)).totalAvailableQuantity).toBe(7);
  const view = `${org}/food-pantry/${pantry.id}`;
  await signIn(page, manager);
  await page.goto(`${view}/distributions/${visit.id}`);
  await page.getByRole("combobox", { name: "Item" }).selectOption(item.id);
  await page.getByLabel("Quantity").fill("4");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByRole("row", { name: /Canned pears 4/ })).toBeVisible();
  await page.getByRole("button", { name: "Complete" }).click();
  await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete" })).toHaveCount(0);
  expect(await manager.get(report)).toMatchObject({
    totalAvailableQuantity: 3,
    lowStockItemCount: 1,
  });
  for (const [id, remaining] of [
    [sooner.id, 0],
    [later.id, 3],
  ]) {
    await page.goto(`${view}/inventory/${id}`);
    await expect(
      page.getByText(`Test pantry · remaining ${remaining}`),
    ).toBeVisible();
    await expect(
      page.getByRole("row", { name: /DISTRIBUTION 2 / }),
    ).toBeVisible();
  }
  expect(
    (await admin.raw("GET", `${other}/pantry-inventory/${later.id}`)).status(),
  ).toBe(404);
});
