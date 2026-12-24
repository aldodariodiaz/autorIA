import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["packages/contracts/**/*.test.ts", "packages/core/test/revision.test.ts", "packages/core/test/calendario.test.ts", "packages/core/test/linkedin.test.ts", "packages/core/test/instagram.test.ts", "packages/media/test/**/*.test.ts", "packages/ai/test/**/*.test.ts"] } },
      {
        test: {
          name: "integracion",
          include: ["packages/db/**/*.test.ts", "packages/core/test/procesar.test.ts", "packages/core/test/aprobacion.test.ts", "packages/core/test/telegram.test.ts", "packages/core/test/publicaciones.test.ts", "packages/core/test/publicador.test.ts", "packages/core/test/reagendar.test.ts", "packages/core/test/horarios.test.ts", "apps/web/**/*.test.ts"],
          globalSetup: ["packages/db/test/global-setup.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
});
