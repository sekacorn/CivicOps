import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:45139";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: {
    baseURL,
    channel: process.env["CIVICOPS_BROWSER_CHANNEL"] || undefined,
  },
});
