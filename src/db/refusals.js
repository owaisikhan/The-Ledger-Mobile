/**
 * Turning a refusal into something worth reading.
 *
 * The refusal is the most important message this app produces. On the desktop
 * the database writes the whole sentence itself, naming the person and the
 * figures, and the app passes it through untouched. SQLite cannot do that --
 * `RAISE(ABORT, ...)` takes a string literal, so a trigger cannot mention a
 * number it just looked at.
 *
 * So the triggers raise `CODE|sentence`, and this module puts the figures back.
 * The rule and its decision are entirely in the database; only the wording is
 * assembled here, and every sentence below is the desktop's own, reworded only
 * where it has to be.
 *
 * Two things this module is careful about:
 *
 * - If a code is unknown, or the enrichment itself fails, the sentence the
 *   trigger raised is shown as it stands. It was written to read properly with
 *   no figures in it precisely so that this fallback is not a dead end.
 * - Nothing here decides anything. If this file wrongly believed a payout was
 *   fine, the payout would still have been refused. That is the whole point of
 *   the rule living in the trigger.
 */

import { money } from "../lib/format-helpers.js";
import { monthName } from "../lib/date-helpers.js";
import { payoutSafety } from "./simulation.js";

const nameOf = (db, memberId) =>
  db.get("select full_name from members where id = ?", [memberId])?.full_name ?? "That member";

/**
 * Each entry is handed the raised sentence and whatever the write layer knew,
 * and returns a better sentence -- or nothing, to keep the raised one.
 */
const ENRICH = {
  MONTH_CLOSED(_sentence, { cycleNo }) {
    if (!cycleNo) return null;
    return `Committee month ${cycleNo} is closed. Reopen it first if this payment really belongs to that month.`;
  },

  MEMBER_LEFT(_sentence, { db, memberId }) {
    if (!memberId) return null;
    return `${nameOf(db, memberId)} has left the committee, so nothing new can be recorded against him.`;
  },

  CYCLE_OUT_OF_ORDER(_sentence, { db }) {
    const earliest = db.get(
      "select min(cycle_no) as n from cycles where status = 'open'",
    )?.n;
    if (!earliest) return null;
    return `Close the earlier months first — month ${earliest} is still open.`;
  },

  REPAYMENT_TOO_MUCH(_sentence, { db, memberId, loanId }) {
    const owed = loanId
      ? db.get("select outstanding from loan_positions where id = ?", [loanId])?.outstanding
      : db.get(
          `select coalesce(sum(outstanding), 0) as outstanding from loan_positions
            where member_id = ? and status = 'active' and outstanding > 0`,
          [memberId],
        )?.outstanding;

    if (owed === undefined || owed === null) return null;
    return `${nameOf(db, memberId)} owes only ${money(owed)} on this committee withdrawal. ` +
      `Enter that or less — anything more is money the committee has no claim on.`;
  },

  PAYOUT_OVERDRAWN(_sentence, { db, memberId, amount }) {
    const balance = db.get(
      "select coalesce(sum(fund_delta), 0) as balance from ledger_entries",
    )?.balance ?? 0;

    return `The committee account holds ${money(balance)}, so ${money(amount)} cannot be handed ` +
      `to ${nameOf(db, memberId)}. This one cannot be overridden — the money is not there.`;
  },

  PAYOUT_OVER_CEILING(_sentence, { db, amount }) {
    const ceiling = db.get(
      "select max_payout_amount from committee_settings where id = 1",
    )?.max_payout_amount;
    if (ceiling === undefined) return null;

    return `The committee agreed a ceiling of ${money(ceiling)} per person. ${money(amount)} is ` +
      `above it. Lower the amount, change the agreed ceiling in Settings, or record a reason ` +
      `for going over it.`;
  },

  /**
   * The one that matters most, and the one that needs the most figures: which
   * month the account runs down, to what, against which cushion, and what it
   * could afford instead. A manager should not be able to push past this
   * without having been told all four.
   */
  PAYOUT_UNSAFE(_sentence, { db, amount }) {
    const check = payoutSafety(db, amount);
    if (!check) return null;

    return `Handing over ${money(amount)} every month runs the committee account down to ` +
      `${money(check.trough)} by ${monthName(check.troughMonth)} — below the ` +
      `${money(check.safetyBuffer)} cushion. The most it can afford each month is ` +
      `${money(check.maxSafe)}. Lower the amount, or record a reason for going ahead anyway.`;
  },
};

/**
 * The handful of failures that surface as a raw SQLite message. A constraint
 * name has no voice of its own, so it is given one.
 */
function fromNativeMessage(message) {
  /*
   * SQLite names a violated unique index two different ways, and which one it
   * picks is not a detail worth relying on. An index over an EXPRESSION reports
   * its own name -- "index 'members_name_idx'" -- while one over plain columns
   * reports the columns instead: "ledger_entries.cycle_no, ledger_entries
   * .member_id". Both forms are matched here.
   *
   * The contribution index has to be tested BEFORE the payout one. Its columns
   * are a superset, so a message about a duplicate contribution also contains
   * "ledger_entries.cycle_no", and testing the payout rule first would tell
   * somebody the committee had already been handed out when all he had done was
   * tick a member off twice.
   */
  if (
    message.includes("ledger_one_contribution_per_member_per_cycle") ||
    message.includes("ledger_entries.cycle_no, ledger_entries.member_id")
  ) {
    return "That person is already marked paid for this month.";
  }
  if (
    message.includes("ledger_one_payout_per_cycle") ||
    message.includes("ledger_entries.cycle_no")
  ) {
    return "This month's committee has already been given to somebody. Reverse that first if it went to the wrong person.";
  }
  if (message.includes("members_name_idx")) {
    return "There is already a member with that name.";
  }
  if (message.includes("users_username_lower_idx")) {
    return "That username is taken.";
  }
  if (message.includes("ledger_whole_rupees") || message.includes("cast(amount as integer)")) {
    return "Amounts are whole rupees. Round it to the nearest rupee and try again.";
  }
  if (message.includes("FOREIGN KEY constraint failed")) {
    return "Something that entry points at is no longer there. Reopen the screen and try again.";
  }
  return null;
}

/** Does this error carry one of our own codes? */
export function refusalCode(error) {
  const match = /(?:^|[\s:])([A-Z][A-Z_]{3,})\|/.exec(error?.message ?? "");
  return match ? match[1] : null;
}

/**
 * The sentence to show. `context` is whatever the write layer happened to know
 * -- a member, an amount, a cycle -- and every enrichment treats all of it as
 * optional.
 */
export function describeRefusal(error, context = {}, fallback = "That could not be saved.") {
  if (!error) return fallback;
  const raw = error.message ?? String(error);

  const code = refusalCode(error);
  if (code) {
    const sentence = raw.slice(raw.indexOf(`${code}|`) + code.length + 1).trim();
    const enrich = ENRICH[code];
    if (enrich) {
      try {
        const better = enrich(sentence, context);
        if (better) return better;
      } catch {
        // Enrichment is a courtesy. The raised sentence is the guarantee.
      }
    }
    return sentence || fallback;
  }

  return fromNativeMessage(raw) ?? raw ?? fallback;
}

/**
 * Is this a refusal the manager may override by stating a reason?
 *
 * Overdrawing is not: no reason conjures money into the account, and the screen
 * must not offer a box that cannot work.
 */
export function isOverridable(error) {
  const code = refusalCode(error);
  return code === "PAYOUT_OVER_CEILING" || code === "PAYOUT_UNSAFE";
}

/** Was this a refusal at all, as opposed to something breaking? */
export function isRefusal(error) {
  return refusalCode(error) !== null || fromNativeMessage(error?.message ?? "") !== null;
}
