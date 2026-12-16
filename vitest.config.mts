import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Some tests check times with a fixed offset (for example -05:00), so pin the
// zone the same way playwright.config.ts does. Without this, results depend on
// the machine, e.g. UTC on CI runners. Workers inherit this environment.
process.env.TZ = "America/New_York";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
