import { randomUUID } from "node:crypto";
import {
  APIRequestContext,
  expect,
  Page,
  test as base,
} from "@playwright/test";

export { expect };
export const apiUrl = (
  process.env["CIVICOPS_API_URL"] || "http://localhost:8080/api/v1"
).replace(/\/$/, "");

// Keep credentials and request/response bodies out of failure messages.
async function account(request: APIRequestContext, firstName: string) {
  const credentials = {
    email: `synthetic-${randomUUID()}@example.invalid`,
    password: `Test!${randomUUID()}`,
  };
  const lastName = "Fixture";
  const created = await request.post(`${apiUrl}/users`, {
    data: { firstName, lastName, ...credentials },
  });
  expect(created.status(), "Create synthetic account").toBe(201);
  const { id } = await created.json();
  const login = await request.post(`${apiUrl}/auth/login`, {
    data: credentials,
  });
  expect(login.status(), "Authenticate synthetic account").toBe(200);
  const { accessToken: token } = await login.json();
  const raw = (method: string, path: string, data?: unknown) =>
    request.fetch(apiUrl + path, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      data,
    });
  const send = (method: string) => async (path: string, data?: unknown) => {
    const response = await raw(method, path, data);
    expect(
      response.ok(),
      `${method} ${path} returned ${response.status()}`,
    ).toBe(true);
    return response.status() === 204 ? undefined : response.json();
  };
  return {
    id: id as string,
    firstName,
    lastName,
    ...credentials,
    token: token as string,
    raw,
    get: send("GET"),
    post: send("POST"),
    put: send("PUT"),
    patch: send("PATCH"),
  };
}

export type Account = Awaited<ReturnType<typeof account>>;

async function nonprofits(request: APIRequestContext) {
  const admin = await account(request, "Admin");
  async function create(name: string) {
    const { id } = await admin.post("/organizations", {
      name,
      organizationType: "NONPROFIT",
    });
    return `/organizations/${id}`;
  }
  const org = await create("Harbor Test Nonprofit");
  const other = await create("Upland Test Nonprofit");
  let serial = 0;
  async function member(role: string, tenant = org) {
    const user = await account(request, `Member${++serial}`);
    await admin.post(`${tenant}/memberships`, { userId: user.id, role });
    return user;
  }
  return { admin, org, other, member };
}

export const test = base.extend<{
  live: Awaited<ReturnType<typeof nonprofits>>;
}>({
  live: async ({ request }, use) => {
    await use(await nonprofits(request));
  },
});

export async function signIn(
  page: Page,
  user: Pick<Account, "email" | "password">,
) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).press("Enter");
  await expect(page).toHaveURL(/\/dashboard$/);
}
