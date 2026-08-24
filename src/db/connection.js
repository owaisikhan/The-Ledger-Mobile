/**
 * The phone's database: one SQLite file in the app's private storage.
 *
 * `committee.db` lives in expo-sqlite's directory inside the app sandbox, which
 * means no other app can read it, and it is removed when the app is
 * uninstalled. That second part is why Settings has a backup screen and says so
 * in as many words -- uninstalling this app deletes the committee's books, and
 * an Android user does not expect that of a "document".
 */

import * as SQLite from "expo-sqlite";
import { setDatabase } from "./handle.js";
import { applyMigrations, applyPragmas } from "./migrate.js";

export const DATABASE_NAME = "committee.db";

function adapt(native) {
  return {
    native,

    exec(sql) {
      native.execSync(sql);
    },

    all(sql, params = []) {
      return native.getAllSync(sql, params);
    },

    get(sql, params = []) {
      return native.getFirstSync(sql, params) ?? null;
    },

    run(sql, params = []) {
      const result = native.runSync(sql, params);
      return { changes: result?.changes ?? 0, lastInsertRowId: result?.lastInsertRowId };
    },

    /**
     * A transaction, and the reason several writes are one call.
     *
     * Recording a withdrawal is two writes -- the loan and the ledger entry --
     * and the solvency trigger fires on the second. If it refuses, the loan row
     * has to go with it, or the books grow a withdrawal that never happened.
     * Repayments are the same shape: one entry per withdrawal being cleared,
     * and half of them landing is worse than none.
     */
    transaction(fn) {
      let result;
      native.execSync("begin immediate");
      try {
        result = fn();
        native.execSync("commit");
      } catch (error) {
        try {
          native.execSync("rollback");
        } catch {
          // A failed rollback means the transaction was already unwound by
          // SQLite. The original error is the one worth reporting.
        }
        throw error;
      }
      return result;
    },
  };
}

let opened = null;

export function openDatabase() {
  if (opened) return opened;

  const native = SQLite.openDatabaseSync(DATABASE_NAME);
  const db = adapt(native);

  applyPragmas(db);
  applyMigrations(db);

  setDatabase(db);
  opened = db;
  return db;
}

/** Used by restore-from-backup, which has to put a different file in place. */
export function closeDatabase() {
  if (!opened) return;
  try {
    opened.native.closeSync();
  } finally {
    opened = null;
    setDatabase(null);
  }
}

export function reopenDatabase() {
  closeDatabase();
  return openDatabase();
}
