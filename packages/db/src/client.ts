import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { z } from "zod";
import * as schema from "./schema.ts";

export type Db = NodePgDatabase<typeof schema>;

const UrlSchema = z.string().regex(/^postgres(ql)?:\/\//, "DATABASE_URL debe ser una URL postgres://");

export function crearDb(url: string | undefined): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: UrlSchema.parse(url), max: 10 });
  return { db: drizzle(pool, { schema }), pool };
}
