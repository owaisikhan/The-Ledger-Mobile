/**
 * The projection, and the questions asked of it.
 *
 * All of these run the statement built by `sql/simulation.js` -- the same one
 * compiled into the solvency trigger in migration 006. The searches below are
 * JavaScript loops around it, and that is the right place for them: a binary
 * search is not a rule, it is a way of asking the same rule forty-four
 * questions. Nothing here decides whether a withdrawal is allowed. The trigger
 * does that, on its own, whatever this file believes.
 *
 * Binary search rather than a formula, on purpose: the closed form for a
 * rotating fund only holds once it has settled down, and this committee is
 * nowhere near one. The binding constraint for the next two years is the trough
 * during the ramp-up, which the steady state cannot see.
 */

import { simulationSql } from "./sql/simulation.js";
import { roundDownTo } from "../lib/format-helpers.js";

const SETTINGS = "select * from committee_settings where id = 1";

function settingsOf(db) {
  const row = db.get(SETTINGS);
  if (!row) throw new Error("SETUP_INCOMPLETE|The committee has not been set up yet.");
  return row;
}

/**
 * The fund rolled forward month by month.
 *
 * `payout` is what is assumed to go out every month from here on. Passing a
 * different figure is how the projection screen answers "what if we lowered it
 * to 120,000" without writing anything down.
 */
export function simulateFund(db, {
  months = null,
  payout = null,
  firstPayout = null,
  contribution = null,
  term = null,
} = {}) {
  const set = settingsOf(db);

  const sql = simulationSql({
    months: "?",
    payout: "?",
    contribution: "?",
    term: "?",
    // Left null, the statement follows the committee's own habit: nothing more
    // goes out this month if the committee has already been handed over.
    firstPayout: firstPayout === null ? null : "?",
  });

  /*
   * Five placeholders either way, and the third is the awkward one.
   *
   * The builder writes months, payout, first_payout, contribution, term in that
   * order. When no first payout is given it substitutes an expression that
   * mentions the recurring payout again -- so the third placeholder is the
   * recurring figure rather than a separate one. It is still bound positionally
   * whichever branch of that CASE ends up being taken.
   *
   * Getting this list out of order does not fail: it silently swaps the term
   * and the contribution, and the projection renders perfectly well with the
   * wrong numbers in it.
   */
  return db.all(sql, [
    Math.round(months ?? set.projection_horizon_months),
    Math.round(payout ?? set.max_payout_amount),
    Math.round(firstPayout ?? payout ?? set.max_payout_amount),
    Math.round(contribution ?? set.contribution_amount),
    Math.round(term ?? set.repayment_term_months),
  ]);
}

/** The lowest the fund gets over the horizon, under some set of terms. */
export function trough(db, options) {
  const rows = simulateFund(db, options);
  if (rows.length === 0) return null;
  return rows.reduce((low, row) => (row.closing < low.closing ? row : low), rows[0]);
}

/** Do these terms keep the account above its cushion throughout? */
export function termsAreSafe(db, { payout, contribution = null, term = null, months = null }) {
  const set = settingsOf(db);
  const low = trough(db, { months, payout, firstPayout: payout, contribution, term });
  return low !== null && low.closing >= set.safety_buffer;
}

/**
 * The largest recurring withdrawal the fund can sustain without ever dropping
 * below its safety buffer, rounded down to something a person would actually
 * hand over.
 */
export function maxSafePayout(db, months = null) {
  const set = settingsOf(db);
  const horizon = Math.round(months ?? set.projection_horizon_months);

  const balance = db.get(
    "select coalesce(sum(fund_delta), 0) as balance from ledger_entries",
  )?.balance ?? 0;

  let lo = 0;
  // Comfortably above anything reachable; the search closes on it fast.
  let hi = Math.max(balance, set.max_payout_amount) * 4 + 1_000_000;

  for (let i = 0; i < 44; i++) {
    const mid = Math.floor((lo + hi) / 2);
    if (mid === lo || mid === hi) break;
    if (termsAreSafe(db, { payout: mid, months: horizon })) lo = mid;
    else hi = mid;
  }

  return Math.max(roundDownTo(lo, set.rounding_step), 0);
}

/**
 * Everything the app needs to decide about one proposed withdrawal, in one
 * place, with the same numbers the refusal uses.
 */
export function payoutSafety(db, amount) {
  const set = settingsOf(db);
  const value = Math.round(amount ?? 0);

  const low = trough(db, {
    months: set.projection_horizon_months,
    payout: value,
    firstPayout: value,
  });

  const balance = db.get(
    "select coalesce(sum(fund_delta), 0) as balance from ledger_entries",
  )?.balance ?? 0;

  return {
    amount: value,
    balance,
    overdrawn: value > balance,
    overCeiling: value > set.max_payout_amount,
    unsafe: low !== null && low.closing < set.safety_buffer,
    trough: low?.closing ?? null,
    troughCycle: low?.cycle_no ?? null,
    troughMonth: low?.period_month ?? null,
    troughStep: low?.step ?? null,
    maxSafe: maxSafePayout(db, set.projection_horizon_months),
    safetyBuffer: set.safety_buffer,
    ceiling: set.max_payout_amount,
  };
}

/**
 * The three levers, sized.
 *
 * Each answers the same question -- what would make the agreed withdrawal
 * affordable -- by changing one thing and leaving the rest alone. Any of them
 * may come back null, which honestly means "this lever alone cannot get there",
 * and the screen says so rather than printing a number that does not work.
 */
export function payoutLevers(db) {
  const set = settingsOf(db);
  const members = db.get(
    "select count(*) as n from members where is_active = 1",
  )?.n ?? 0;

  const ceiling = set.max_payout_amount;
  const maxNow = maxSafePayout(db, set.projection_horizon_months);
  const affordable = termsAreSafe(db, { payout: ceiling });

  let neededTerm = null;
  let neededContribution = null;

  if (!affordable) {
    /*
     * Lever 1: repay it faster.
     *
     * Shorter is always at least as safe -- same principal, bigger installment,
     * money back sooner -- so counting down and stopping at the first term that
     * works gives the LARGEST safe one, which is the smallest change to ask the
     * members for.
     *
     * The floor is 3, not 1. A withdrawal repaid in a single installment is not
     * a committee at all, it is handing the money straight back; the desktop
     * app shipped "repay faster: 1 month" to a real screen before this floor
     * existed. Returning null is what makes the screen say the lever cannot
     * reach on its own.
     */
    if (set.repayment_term_months > 3) {
      for (let t = set.repayment_term_months - 1; t >= 3; t--) {
        if (termsAreSafe(db, { payout: ceiling, term: t })) {
          neededTerm = t;
          break;
        }
      }
    }

    /*
     * Lever 2: everyone puts in more each month. Binary search, then rounded UP
     * to the nearest 50 -- rounding a required minimum down hands back a figure
     * that does not actually work.
     */
    let lo = set.contribution_amount;
    let hi = set.contribution_amount;
    let reachable = false;
    for (let i = 0; i < 12; i++) {
      if (termsAreSafe(db, { payout: ceiling, contribution: hi })) { reachable = true; break; }
      hi *= 2;
    }
    if (!reachable) reachable = termsAreSafe(db, { payout: ceiling, contribution: hi });

    if (reachable) {
      for (let i = 0; i < 30; i++) {
        const mid = Math.floor((lo + hi) / 2);
        if (mid === lo || mid === hi) break;
        if (termsAreSafe(db, { payout: ceiling, contribution: mid })) hi = mid;
        else lo = mid;
      }
      const needed = Math.ceil(hi / 50) * 50;
      // If the answer is that everybody must contribute more than the
      // withdrawal is worth, the lever has stopped meaning anything.
      if (needed < ceiling) neededContribution = needed;
    }
  }

  const low = trough(db, {
    months: set.projection_horizon_months,
    payout: ceiling,
    firstPayout: ceiling,
  });

  return {
    ceiling,
    is_affordable: affordable,
    max_payout_now: maxNow,
    shortfall: Math.max(ceiling - maxNow, 0),
    needed_term: neededTerm,
    needed_contribution: neededContribution,
    /*
     * The most useful thing to know about the squeeze: it is temporary.
     *
     * Once the fund has settled, each member is repaying term/members
     * overlapping withdrawals at once, so the repayments coming in each month
     * add up to the whole payout going out -- and the fund grows by the month's
     * contributions, WHATEVER the payout is. There is no permanent ceiling;
     * there is only the ramp. "You can never afford this" and "you cannot
     * afford this yet" call for completely different decisions.
     */
    growth_after_ramp: members * set.contribution_amount,
    trough_step: low?.step ?? null,
    trough: low?.closing ?? null,
    trough_month: low?.period_month ?? null,
  };
}
