/**
 * Money and numbers on screen.
 *
 * The grouping is written out by hand rather than handed to
 * `Intl.NumberFormat`. Hermes ships without the full ICU data on Android unless
 * the build opts in, and the failure mode is not an exception -- it is a
 * silently ungrouped "Rs 1240000" on somebody's phone and nowhere else. Four
 * lines of string work is cheaper than that risk, and this app formats exactly
 * one kind of number.
 */
import { siteConfig } from "./siteConfig.js";

/** 1240000 -> "1,240,000". Western grouping, which is what the members read. */
export function group(value) {
  const n = Math.round(Number(value ?? 0));
  const negative = n < 0;
  const digits = String(Math.abs(n));

  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ",";
    out += digits[i];
  }
  return negative ? `-${out}` : out;
}

/**
 * "Rs 124,000". Always whole rupees, never paisa.
 *
 * Nobody in this committee hands over 67 paisa and nobody wants to read them.
 * That is safe to do here only because the rounding happens at the source --
 * every stored amount and every installment is a whole rupee, held there by a
 * check constraint in migrations 002 and 004. Rounding at the point of display
 * instead would mean ten rows each rounded to the rupee no longer adding up to
 * the rounded total, in an app whose entire job is figures that add up.
 */
export function money(value) {
  const n = Math.round(Number(value ?? 0));
  return n < 0
    ? `-${siteConfig.currency} ${group(Math.abs(n))}`
    : `${siteConfig.currency} ${group(n)}`;
}

/** No currency mark. For a column whose heading already says rupees. */
export function amount(value) {
  return group(value);
}

/** "3 months" / "1 month" / "—". */
export function months(value) {
  const n = Math.round(Number(value ?? 0));
  if (!n) return "—";
  return `${n} ${n === 1 ? "month" : "months"}`;
}

/** Parses what somebody typed into a money field. Null if it is not a number. */
export function parseAmount(input) {
  if (input === null || input === undefined) return null;
  const cleaned = String(input).replace(/[,\s]/g, "").replace(/^Rs\.?/i, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** The same, rounded to a whole rupee, which is all the database will accept. */
export function parseWholeAmount(input) {
  const n = parseAmount(input);
  return n === null ? null : Math.round(n);
}

/** Rounds down to a figure somebody would actually hand over. */
export function roundDownTo(value, step) {
  if (!step || step <= 0) return Math.round(value);
  return Math.floor(Number(value) / step) * step;
}
