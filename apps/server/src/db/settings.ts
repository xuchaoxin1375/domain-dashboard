import { eq } from "drizzle-orm";
import type { AppDatabase } from "./client.js";
import { settings } from "./schema.js";

export function getSetting(database: AppDatabase, key: string): string | undefined {
  const row = database.db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .get();
  return row?.value;
}

export function setSetting(database: AppDatabase, key: string, value: string): void {
  database.db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value },
    })
    .run();
}
