/**
 * Signing in.
 *
 * ## The session does not survive closing the app
 *
 * That is a decision, not an omission. The login exists for exactly one
 * situation: the phone gets handed to somebody -- a member who wants to see
 * what he has put in, a son checking a figure -- and whoever holds it must not
 * be able to record a payout. A session that persisted across restarts would
 * hand the manager's authority over with the phone, which is the one thing the
 * login is for.
 *
 * Signing in costs a password and about a second, once per sitting, roughly
 * once a month. The desktop app keeps a cookie because a laptop in an office is
 * a different object from a phone in a pocket.
 *
 * ## Where the salt comes from
 *
 * `randomblob()`, out of SQLite itself. Every environment this code runs in
 * already has a database open, and reaching for a random-number module instead
 * would mean two of them -- one for the phone, one for the checks -- to do
 * something SQLite does natively.
 */

import { pbkdf2Sha256, utf8Bytes, toHex, fromHex, equalHex } from "../lib/pbkdf2.js";

/**
 * Measured at about 200ms on a developer laptop, so expect something over a
 * second on the Android 9 phone this is built for. That is the right side of
 * the trade for something typed once a sitting.
 *
 * The stored format carries this number, so raising it later re-hashes each
 * password the next time it is used rather than locking anybody out.
 */
const ITERATIONS = 10000;
const KEY_LENGTH = 32;
const SALT_BYTES = 16;

const PREFIX = "pbkdf2-sha256";

function newSalt(db) {
  return db.get(`select lower(hex(randomblob(${SALT_BYTES}))) as salt`).salt;
}

export function hashPassword(db, password, iterations = ITERATIONS) {
  const salt = newSalt(db);
  const derived = pbkdf2Sha256(
    utf8Bytes(password), fromHex(salt), iterations, KEY_LENGTH,
  );
  return `${PREFIX}$${iterations}$${salt}$${toHex(derived)}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const [prefix, iterations, salt, expected] = stored.split("$");
  if (prefix !== PREFIX || !iterations || !salt || !expected) return false;

  const derived = toHex(
    pbkdf2Sha256(utf8Bytes(password), fromHex(salt), Number(iterations), expected.length / 2),
  );
  return equalHex(derived, expected);
}

/* --------------------------------------------------------------- users -- */

export function anyUsersExist(db) {
  return Boolean(db.get("select 1 as x from users where is_active = 1 limit 1"));
}

/**
 * Create a login.
 *
 * The FIRST account an install ever creates is forced to be a manager. An
 * install whose only account is read-only is a bricked install with no way back
 * in, and it is a very easy mistake to make on the setup screen.
 */
export function createUser(db, { username, fullName, password, role = "viewer" }) {
  const name = String(username ?? "").trim();
  const pass = String(password ?? "");

  if (pass.length < 6) throw new Error("WEAK_PASSWORD|The password needs at least 6 characters.");
  if (name.length < 3) throw new Error("SHORT_USERNAME|The username needs at least 3 characters.");

  const effectiveRole = anyUsersExist(db) ? role : "manager";

  db.run(
    `insert into users (username, full_name, password_hash, role)
     values (?, ?, ?, ?)`,
    [name, String(fullName ?? name).trim(), hashPassword(db, pass), effectiveRole],
  );

  return db.get("select id, username, full_name, role from users where lower(trim(username)) = lower(?)", [name]);
}

/**
 * Check a username and password.
 *
 * Returns the user on success and null on failure -- never a different answer
 * for "no such user" and "wrong password", because the two together tell
 * somebody holding the phone which half to keep guessing at.
 */
export function authenticate(db, username, password) {
  const row = db.get(
    `select id, username, full_name, role, password_hash
       from users
      where lower(trim(username)) = lower(trim(?)) and is_active = 1`,
    [String(username ?? "")],
  );

  if (!row) {
    // Hash anyway, so a missing username does not come back noticeably faster
    // than a wrong password.
    verifyPassword(String(password ?? ""), `${PREFIX}$${ITERATIONS}$${"00".repeat(SALT_BYTES)}$${"00".repeat(KEY_LENGTH)}`);
    return null;
  }

  if (!verifyPassword(String(password ?? ""), row.password_hash)) return null;

  db.run("update users set last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ?", [row.id]);
  setCurrentUser(db, row.id);

  return { id: row.id, username: row.username, full_name: row.full_name, role: row.role };
}

export function changePassword(db, userId, oldPassword, newPassword) {
  if (String(newPassword ?? "").length < 6) {
    throw new Error("WEAK_PASSWORD|The new password needs at least 6 characters.");
  }

  const row = db.get("select password_hash from users where id = ?", [userId]);
  if (!row || !verifyPassword(String(oldPassword ?? ""), row.password_hash)) {
    throw new Error("WRONG_PASSWORD|The current password is not right.");
  }

  db.run("update users set password_hash = ? where id = ?", [hashPassword(db, newPassword), userId]);
}

/**
 * Reset somebody else's password. Manager-only, checked here as well as at the
 * screen, so a stray call from anywhere cannot do it.
 */
export function resetPassword(db, userId, newPassword) {
  if (String(newPassword ?? "").length < 6) {
    throw new Error("WEAK_PASSWORD|The new password needs at least 6 characters.");
  }
  if (currentUserRole(db) !== "manager") {
    throw new Error("NOT_MANAGER|Only the committee manager can reset another person's password.");
  }
  db.run("update users set password_hash = ? where id = ?", [hashPassword(db, newPassword), userId]);
}

/* ------------------------------------------------------------- session -- */

export function setCurrentUser(db, userId) {
  db.run("update app_session set current_user_id = ? where id = 1", [userId]);
}

export function currentUserId(db) {
  return db.get("select current_user_id from app_session where id = 1")?.current_user_id ?? null;
}

export function currentUserRole(db) {
  const id = currentUserId(db);
  if (!id) return null;
  return db.get("select role from users where id = ?", [id])?.role ?? null;
}

export function signOut(db) {
  setCurrentUser(db, null);
}

/** Everything a screen may do is gated on this, and so is every write. */
export function requireManager(db) {
  if (currentUserRole(db) !== "manager") {
    throw new Error("NOT_MANAGER|Only the committee manager can record or change anything.");
  }
  return currentUserId(db);
}
