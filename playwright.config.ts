import { defineConfig, devices } from "@playwright/test";

// Tests build dates in Node and read them back in the browser, so both must
// share a timezone. The browser uses timezoneId below; pin Node (and the
// workers, which inherit this environment) to the same zone so results don't
// depend on the machine, e.g. UTC on CI runners.
const TIMEZONE = "America/New_York";
process.env.TZ = TIMEZONE;

// Tests run against the static export in out/ (run `npm run build` first;
// `npm run e2e` does both), served the way GitHub Pages serves it.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:4321",
    trace: "retain-on-failure",
    viewport: { width: 1280, height: 800 },
    timezoneId: TIMEZONE,
    locale: "en-US",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: "node scripts/serve-out.mjs 4321",
    url: "http://localhost:4321",
    reuseExistingServer: !process.env.CI,
  },
});
