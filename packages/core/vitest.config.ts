import { testLimits } from "@homeup/config/vitest-limits.mjs";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["@homeup/config/vitest-unmount.mjs"],
    ...testLimits,
  },
});
