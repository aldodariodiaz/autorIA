import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { crearDb } from "./client.ts";

export const carpetaMigraciones = fileURLToPath(new URL("../drizzle", import.meta.url));

export async function migrar(url: string | undefined): Promise<void> {
  const { db, pool } = crearDb(url);
  try {
    await migrate(db, { migrationsFolder: carpetaMigraciones });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await migrar(process.env.DATABASE_URL);
  console.log("Migraciones aplicadas.");
}
