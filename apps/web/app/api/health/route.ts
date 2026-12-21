import { sql } from "drizzle-orm";
import { config } from "@/lib/config";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const checks: Record<string, "ok" | "error"> = { config: "ok", db: "ok" };
  try {
    config();
  } catch {
    checks.config = "error";
    checks.db = "error";
  }
  if (checks.config === "ok") {
    try {
      await db().execute(sql`select 1`);
    } catch {
      checks.db = "error";
    }
  }
  const ok = Object.values(checks).every((v) => v === "ok");
  return Response.json({ status: ok ? "ok" : "error", checks }, { status: ok ? 200 : 503 });
}
