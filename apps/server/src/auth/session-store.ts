import type { SessionStore } from "@fastify/session";
import { eq } from "drizzle-orm";
import type { AppDatabase } from "../db/client.js";
import { sessions } from "../db/schema.js";

type Session = Parameters<SessionStore["set"]>[1];

function deserialize(value: string): Session | null {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Session;
  } catch {
    return null;
  }
}

export class SqliteSessionStore implements SessionStore {
  constructor(private readonly database: AppDatabase) {}

  set(sessionStoreId: string, session: Session, callback: (error?: Error) => void): void {
    try {
      const maxAge = session.cookie?.maxAge;
      const expiresAt =
        session.cookie?.expires instanceof Date
          ? session.cookie.expires.getTime()
          : Date.now() + (typeof maxAge === "number" ? maxAge * 1000 : 7 * 24 * 60 * 60 * 1000);
      this.database.db
        .insert(sessions)
        .values({
          id: sessionStoreId,
          userId: "local",
          data: JSON.stringify(session),
          expiresAt: new Date(expiresAt),
        })
        .onConflictDoUpdate({
          target: sessions.id,
          set: { data: JSON.stringify(session), expiresAt: new Date(expiresAt) },
        })
        .run();
      callback();
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }

  get(
    sessionStoreId: string,
    callback: (error: Error | null, session?: Session | null) => void,
  ): void {
    try {
      const row = this.database.db
        .select({ data: sessions.data, expiresAt: sessions.expiresAt })
        .from(sessions)
        .where(eq(sessions.id, sessionStoreId))
        .get();
      if (!row) {
        callback(null, null);
        return;
      }
      if (row.expiresAt.getTime() <= Date.now()) {
        this.database.db.delete(sessions).where(eq(sessions.id, sessionStoreId)).run();
        callback(null, null);
        return;
      }
      callback(null, deserialize(row.data));
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)), null);
    }
  }

  compareAndSet(
    sessionStoreId: string,
    _expectedGeneration: string,
    session: Session,
    callback: (error?: Error) => void,
  ): void {
    this.set(sessionStoreId, session, callback);
  }

  destroy(sessionStoreId: string, callback: (error?: Error) => void): void {
    try {
      this.database.db.delete(sessions).where(eq(sessions.id, sessionStoreId)).run();
      callback();
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
