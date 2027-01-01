import { defineConfig } from "@playwright/test";

// These tests write to a disposable local database through the real API.
const baseURL = process.env["CIVICOPS_WEB_URL"] || "http://localhost:4200";
for (const url of [baseURL, process.env["CIVICOPS_API_URL"]]) {
  if (
    url &&
    !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)
  ) {
    throw new Error("Run the live suite only against local test services");
  }
}

export default defineConfig({
  testDir: "./e2e-live",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    actionTimeout: 10_000,
    channel: process.env["CIVICOPS_BROWSER_CHANNEL"] || undefined,
    timezoneId: "UTC",
    trace: "off",
  },
});
