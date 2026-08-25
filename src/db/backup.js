/**
 * Backing the committee up, and putting it back.
 *
 * ## Why this screen is not optional
 *
 * The database lives in the app's private storage. Android deletes that when
 * the app is uninstalled, and it is not in any photo or document backup the
 * owner would recognise. So: uninstalling this app destroys the committee's
 * books, and nothing in Android's own uninstall dialog will say so. That is the
 * single most likely way this app loses somebody's records, and it is a
 * two-tap accident.
 *
 * The desktop app had a subtler version of the same problem -- its backup was
 * two halves that had to travel together, because Postgres keeps role passwords
 * inside the cluster and `config.json` was the only record of them. Here there
 * is one file and it contains everything, logins included. That is genuinely
 * simpler, and it is worth saying plainly on the screen rather than leaving
 * somebody to wonder whether the passwords came too.
 *
 * ## Why serialize rather than copy the file
 *
 * The database runs in WAL mode, so at any moment the committee's most recent
 * entries may be in `committee.db-wal` and not in `committee.db` at all.
 * Copying just the one file is the classic way to produce a backup that opens
 * cleanly and is quietly a few weeks out of date. `serializeSync()` hands back
 * the whole logical database as bytes, WAL included, with no files to keep in
 * step.
 *
 * ## Restoring is checked before it is destructive
 *
 * A restore overwrites the only copy of the books, from a file chosen out of a
 * file picker. So the bytes are opened as a throwaway in-memory database and
 * interrogated first -- is this a SQLite file at all, does it carry this app's
 * migrations, does it have members in it. Only then is anything overwritten.
 */
import * as SQLite from "expo-sqlite";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";

import { DATABASE_NAME, closeDatabase, openDatabase } from "./connection.js";
import { getDatabase } from "./handle.js";
import { migrationIds } from "./migrate.js";
import { today } from "../lib/date-helpers.js";

/** Where the live database actually sits, for the "where are my books" line. */
export function databasePath() {
  return `${SQLite.defaultDatabaseDirectory}/${DATABASE_NAME}`;
}

export function backupFileName() {
  return `committee-${today()}.db`;
}

/**
 * Write the whole database to a shareable file and open the share sheet.
 *
 * A copy sitting beside the original is lost with the original. The point of
 * sending it somewhere is that it leaves the phone -- which is why this shares
 * rather than saves.
 */
export async function shareBackup() {
  const bytes = getDatabase().native.serializeSync();

  const file = new File(Paths.cache, backupFileName());
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);

  if (!(await Sharing.isAvailableAsync())) {
    return {
      ok: false,
      message: `The backup was written to ${file.uri}, but this phone has nothing to share it with.`,
    };
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: "application/octet-stream",
    dialogTitle: "Send the committee's records somewhere safe",
  });

  return {
    ok: true,
    message:
      "Sent. Keep it somewhere that is not this phone — a copy that stays on the phone is lost " +
      "with the phone.",
    size: bytes.length,
  };
}

/**
 * Is this actually a backup of this app?
 *
 * Opened in memory, so a file that turns out to be a photo, a corrupt download
 * or somebody else's database never touches the real one.
 */
function inspect(bytes) {
  let probe;
  try {
    probe = SQLite.deserializeDatabaseSync(bytes);
  } catch {
    return { valid: false, reason: "That file is not a Committee Manager backup — it is not a database at all." };
  }

  try {
    const applied = probe
      .getAllSync("select id from schema_migrations")
      .map((row) => row.id);

    const expected = migrationIds();
    const missing = expected.filter((id) => !applied.includes(id));
    if (applied.length === 0) {
      return { valid: false, reason: "That file is a database, but not this app's — it has no committee in it." };
    }
    // A backup from a NEWER version knows things this build does not. Opening
    // it would be the app quietly running against a schema it was not written
    // for, which is worse than refusing.
    const unknown = applied.filter((id) => !expected.includes(id));
    if (unknown.length > 0) {
      return {
        valid: false,
        reason:
          "That backup was made by a newer version of this app. Update the app first, then " +
          "restore it — opening it now would risk the figures being read wrongly.",
      };
    }

    const members = probe.getFirstSync("select count(*) as n from members")?.n ?? 0;
    const entries = probe.getFirstSync("select count(*) as n from ledger_entries")?.n ?? 0;
    const balance = probe.getFirstSync("select coalesce(sum(fund_delta), 0) as v from ledger_entries")?.v ?? 0;

    return {
      valid: true,
      members,
      entries,
      balance,
      // Older backups are fine -- the migrations run on open and bring them up.
      needsMigrating: missing.length > 0,
    };
  } catch (error) {
    return {
      valid: false,
      reason: `That file is a database, but not one this app can read (${error.message}).`,
    };
  } finally {
    try { probe.closeSync(); } catch { /* nothing useful to do */ }
  }
}

/** Look at a backup without touching anything. */
export async function examineBackup() {
  const picked = await File.pickFileAsync();
  const file = Array.isArray(picked) ? picked[0] : picked;
  if (!file) return { cancelled: true };

  const bytes = await file.bytes();
  return { cancelled: false, file, bytes, ...inspect(bytes) };
}

/**
 * Replace the committee's records with a backup.
 *
 * The caller must have shown the person what `examineBackup` found and had them
 * confirm it: this is the one action in the app that destroys data, and unlike
 * everything else here it cannot be corrected by writing an opposite entry.
 */
export function restoreBackup(bytes) {
  const check = inspect(bytes);
  if (!check.valid) return { ok: false, message: check.reason };

  closeDatabase();

  const database = new File(databasePath());
  // WAL and shared-memory sidecars belong to the database being replaced. Left
  // behind, SQLite would try to replay them over the restored file.
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = new File(`${databasePath()}${suffix}`);
    if (sidecar.exists) sidecar.delete();
  }

  if (database.exists) database.delete();
  database.create();
  database.write(bytes);

  // Reopening runs the migrations, so a backup from an older version is brought
  // up to date on the way in.
  openDatabase();

  return {
    ok: true,
    message:
      `Restored — ${check.members} members and ${check.entries} entries. ` +
      "The logins are the ones from the backup, not whatever was set up on this phone. " +
      "Sign in again.",
  };
}
