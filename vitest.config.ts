import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  test: {
    projects: [
      { test: { name: "contracts", include: ["packages/contracts/**/*.test.ts"] } },
      {
        test: {
          name: "integracion",
          include: ["packages/db/**/*.test.ts", "apps/web/**/*.test.ts"],
          globalSetup: ["packages/db/test/global-setup.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
});
