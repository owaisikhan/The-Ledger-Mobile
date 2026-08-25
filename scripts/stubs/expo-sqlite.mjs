import { DatabaseSync } from "node:sqlite";

/**
 * The one stub that is not a stub.
 *
 * A screen checked against a fake database would prove nothing about a screen
 * reading a real one, so this is the real engine, through the real migrations.
 */
export function openDatabaseSync() {
  const native = new DatabaseSync(":memory:");
  return {
    execSync: (sql) => native.exec(sql),
    getAllSync: (sql, params = []) => native.prepare(sql).all(...params),
    getFirstSync: (sql, params = []) => native.prepare(sql).get(...params) ?? null,
    runSync: (sql, params = []) => {
      const r = native.prepare(sql).run(...params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowid };
    },
    closeSync: () => native.close(),
    serializeSync: () => new Uint8Array(0),
  };
}

export const defaultDatabaseDirectory = "/stub/databases";
export const deserializeDatabaseSync = () => {
  throw new Error("deserializing is not exercised by the screen check");
};

export default { openDatabaseSync, defaultDatabaseDirectory, deserializeDatabaseSync };
