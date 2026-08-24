/**
 * Applying the migrations, once each, in order.
 *
 * Numbered, applied in order, never edited after applying. The desktop app says
 * the same thing about `db/migrations/`, and it matters more here rather than
 * less: a phone that has been running the committee for a year has the only
 * copy of the books on it, and there is no psql session to go and fix a schema
 * by hand.
 */

import { migrations } from "./migrations/index.js";

/**
 * Foreign keys are OFF by default in SQLite, in every binding, forever, for
 * backwards compatibility. Half the referential rules in this schema are
 * foreign keys, and without this line they are decoration -- a `references
 * members (id)` that enforces nothing, silently, with no error to notice.
 *
 * It is per-connection, not stored in the file, so it has to be set every time
 * the app opens the database and not only when it is created.
 */
export function applyPragmas(db) {
  db.exec("pragma foreign_keys = on");
  // The ledger is written in short bursts and read constantly. WAL is the right
  // shape for that, and it survives a process the phone kills mid-write.
  db.exec("pragma journal_mode = wal");
  db.exec("pragma busy_timeout = 5000");
}

export function applyMigrations(db) {
  db.exec(`
    create table if not exists schema_migrations (
      id         text primary key,
      applied_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )
  `);

  const done = new Set(
    db.all("select id from schema_migrations").map((row) => row.id),
  );

  const applied = [];
  for (const migration of migrations) {
    if (done.has(migration.id)) continue;

    // Each migration is one transaction. A half-applied migration is the worst
    // state this app could be in -- the schema would be neither the old one nor
    // the new one, and nothing on screen would say so.
    db.transaction(() => {
      db.exec(migration.sql);
      db.run("insert into schema_migrations (id) values (?)", [migration.id]);
    });
    applied.push(migration.id);
  }

  return applied;
}

export function migrationIds() {
  return migrations.map((m) => m.id);
}
