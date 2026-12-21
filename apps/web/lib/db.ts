import { crearDb, type Db } from "@autoria/db";
import { config } from "./config";

const g = globalThis as unknown as { __autoriaDb?: Db };

/** Conexión única por proceso (sobrevive al hot reload de dev). */
export function db(): Db {
  g.__autoriaDb ??= crearDb(config().DATABASE_URL).db;
  return g.__autoriaDb;
}
