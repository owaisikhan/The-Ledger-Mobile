/**
 * The database handle, and the small interface everything else is written
 * against.
 *
 * There are two implementations of it: `connection.js` wraps expo-sqlite for
 * the phone, and `scripts/check-sql.js` wraps Node's built-in `node:sqlite` for
 * the checks. Because `data-service.js` and `actions.js` only ever see this
 * interface, the checks exercise the real reads and the real writes rather than
 * a re-typed approximation of them -- which is the only way a rule that refuses
 * gets tested at all.
 *
 * Everything is synchronous. expo-sqlite offers a synchronous API, the whole
 * database is a few thousand rows on one phone, and every query in this app is
 * an aggregate over that. Making them async would put a loading state on every
 * figure on every screen and buy nothing.
 *
 *   exec(sql)                 -- run a script of statements, no results
 *   all(sql, params)          -- array of rows
 *   get(sql, params)          -- first row or null
 *   run(sql, params)          -- write; returns { changes }
 *   transaction(fn)           -- run fn, commit, or roll back if it throws
 */

let current = null;

export function setDatabase(adapter) {
  current = adapter;
}

export function getDatabase() {
  if (!current) {
    throw new Error(
      "The database has not been opened yet. openDatabase() runs in app/_layout.js before anything reads.",
    );
  }
  return current;
}

export function hasDatabase() {
  return current !== null;
}
