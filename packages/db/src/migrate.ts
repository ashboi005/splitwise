import { migrate } from "drizzle-orm/node-postgres/migrator";

import type { Database } from ".";

/** Brings the database up to date. Safe to call on every start. */
export async function runMigrations(db: Database, migrationsFolder: string) {
  await migrate(db, { migrationsFolder });
}
