/**
 * 001  Identity, and the one-row table every audit column reads.
 *
 * There is no Supabase Auth here, no `auth.users`, and -- unlike the desktop
 * app this is a port of -- no pgcrypto either. This table IS the identity
 * table: username plus a password hash.
 *
 * ## Where the hashing went
 *
 * The desktop app hashes inside Postgres with `crypt()`/`gen_salt('bf')`, so
 * the hash never leaves the database. SQLite has no such function and no
 * extension mechanism available inside a React Native app, so hashing moves to
 * `src/db/auth.js` -- PBKDF2-HMAC-SHA256, written out by hand so it needs no
 * native module to rebuild against a new React Native ABI.
 *
 * That is a real loss and it is worth naming: the plaintext password now passes
 * through JavaScript on its way to being hashed. What it is NOT is a change to
 * the threat model, which was always "somebody has the device". The phone's own
 * lock screen and app sandbox are what stand between a stranger and this file;
 * the login exists so a member handed the phone to look something up cannot
 * record a payout, and for that a JavaScript hash is exactly as good.
 *
 * The stored format carries its own parameters -- `pbkdf2-sha256$iterations$
 * salt$hash` -- so the iteration count can be raised later without invalidating
 * anybody's password.
 *
 * ## No row-level security, same as the desktop
 *
 * Deliberate, not an oversight. This is one phone, one operating-system user,
 * one process, and a database file inside the app's private sandbox. RLS would
 * protect nothing the lock screen does not already protect, and would make
 * every reporting query harder to read. Role checks live in `actions.js` and in
 * the triggers that name a role directly.
 */

export const id = "001_identity";

// SQLite has no gen_random_uuid(), but it has randomblob(), and a v4 UUID is
// only a particular way of printing sixteen random bytes. Written as a column
// DEFAULT so an id is the database's job, exactly as it is in Postgres --
// nothing in JavaScript has to remember to generate one.
export const UUID_DEFAULT =
  "lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || " +
  "substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || " +
  "substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))";

// Milliseconds, not seconds. Ten contributions marked off in one sitting land
// inside the same second easily, and the statement orders by this.
export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export const sql = `
create table users (
  id             text primary key default (${UUID_DEFAULT}),
  username       text    not null,
  full_name      text    not null,
  password_hash  text    not null,
  role           text    not null default 'viewer' check (role in ('manager', 'viewer')),
  is_active      integer not null default 1 check (is_active in (0, 1)),
  created_at     text    not null default (${NOW}),
  last_login_at  text
);

-- Usernames are compared case-insensitively: nobody should be locked out for
-- typing "Arshad" instead of "arshad" at 11pm, on a phone keyboard that
-- capitalises the first letter of everything by default.
create unique index users_username_lower_idx on users (lower(trim(username)));

/*
 * Who is making this change.
 *
 * Postgres has a session variable for this; SQLite has no session state at all,
 * so it is a one-row table that the sign-in path writes and the audit triggers
 * read. It is deliberately NOT what stamps the ledger -- see migration 005.
 */
create table app_session (
  id              integer primary key check (id = 1),
  current_user_id text references users (id)
);

insert into app_session (id, current_user_id) values (1, null);
`;
