/**
 * Dates.
 *
 * Everything here takes a plain 'YYYY-MM-DD' string, because that is what every
 * date column in this schema holds. A calendar month with no time and no zone
 * should never become a JavaScript Date on the way to a screen -- that is how
 * "August 2026" turns into "July 2026" for anyone east of Greenwich, which is
 * everybody who will ever use this.
 *
 * The desktop app had to configure its Postgres driver to stop that happening.
 * Here there is no driver to configure and no other type for a date to become,
 * which removes the hazard rather than defending against it -- but only as long
 * as nothing in this file reaches for `new Date()` on a date string.
 */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const SHORT = MONTHS.map((m) => m.slice(0, 3));

function parts(isoDate) {
  if (!isoDate) return null;
  const [y, m, d] = String(isoDate).slice(0, 10).split("-").map(Number);
  if (!y || !m) return null;
  return { y, m, d: d || 1 };
}

/** '2026-08-01' -> 'August 2026' */
export function monthName(isoDate) {
  const p = parts(isoDate);
  return p ? `${MONTHS[p.m - 1]} ${p.y}` : "—";
}

/** '2026-08-01' -> 'Aug 2026' */
export function monthShort(isoDate) {
  const p = parts(isoDate);
  return p ? `${SHORT[p.m - 1]} ${p.y}` : "—";
}

/** '2026-08-21' -> '21 Aug 2026' */
export function dayMonth(isoDate) {
  const p = parts(isoDate);
  return p ? `${p.d} ${SHORT[p.m - 1]} ${p.y}` : "—";
}

const pad = (n) => String(n).padStart(2, "0");

/** Today, as the string the database accepts. Local time, deliberately. */
export function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The first of this month, same format. */
export function thisMonthStart() {
  return `${today().slice(0, 7)}-01`;
}

/** Steps a 'YYYY-MM-01' string by whole months without going near a Date. */
export function addMonths(isoDate, count) {
  const p = parts(isoDate);
  if (!p) return null;
  const zero = p.y * 12 + (p.m - 1) + count;
  const y = Math.floor(zero / 12);
  const m = (zero % 12) + 1;
  return `${y}-${pad(m)}-01`;
}

/**
 * A stored timestamp -- an instant, not a calendar day, so there is no midnight
 * to lose and turning it into a Date is safe. '2026-08-23T20:24:11.402Z' ->
 * '23 Aug 2026, 8:24 pm'.
 */
export function dateTime(value) {
  if (!value) return "—";
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return "—";

  const hours = at.getHours();
  const suffix = hours >= 12 ? "pm" : "am";
  const twelve = hours % 12 === 0 ? 12 : hours % 12;

  return `${at.getDate()} ${SHORT[at.getMonth()]} ${at.getFullYear()}, ` +
    `${twelve}:${pad(at.getMinutes())} ${suffix}`;
}

/** Is this a date the database will take? */
export function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""));
}
