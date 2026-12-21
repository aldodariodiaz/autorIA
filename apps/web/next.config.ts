import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// En el monorepo, el .env vive en la raíz.
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

const config: NextConfig = {
  transpilePackages: ["@autoria/ai", "@autoria/contracts", "@autoria/core", "@autoria/db"],
  serverExternalPackages: ["pg", "@resvg/resvg-js"],
  poweredByHeader: false,
};

export default config;
