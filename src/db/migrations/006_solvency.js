/**
 * 006  The refusal.
 *
 * This is the part of the app that earns its keep, and the part that was most
 * at risk in the move off Postgres.
 *
 * A committee like this one has a timing problem that is invisible from the
 * bank balance. With ten members the rotation comes round every ten months, but
 * a withdrawal is repaid over fifteen -- so for the first year and a bit,
 * full-size payouts go out while the repayment stream behind them is still
 * building up, and the savings already banked have to cover the gap. On the
 * real figures, handing over Rs 145,000 a month empties the account by month 20
 * and bottoms out at −103,333 around month 24. Rs 124,000 holds. Half a million
 * rupees looks like plenty right up to the month it is not.
 *
 * Reading the balance tells you none of that. Simulating does -- so the
 * simulation has to be here, in front of the insert, and not on a screen.
 *
 * ## Two very different failures, deliberately kept apart
 *
 *   overdrawn -- the money is not in the account. Physics. Nothing overrides
 *                it, and no reason box appears for it on screen.
 *   unsafe    -- the money is there, but paying this much every month runs the
 *                fund below its cushion later on. Policy. It goes through if
 *                the manager states a reason, which is then kept on the entry
 *                for good and reprinted on the month's summary for the other
 *                nine to read.
 *
 * ## Why these are three triggers and not one
 *
 * A PL/pgSQL function returns after its first `raise`, so precedence is just
 * statement order. SQLite fires every trigger whose WHEN clause matches, in an
 * order the documentation does not promise. So each WHEN clause here excludes
 * the cases that outrank it -- the ceiling refusal will not fire if the account
 * is overdrawn, the solvency refusal will not fire if either of the others
 * applies. The precedence is written into the conditions rather than left to
 * the order they happen to be created in.
 *
 * ## What is frozen here
 *
 * The solvency trigger has `simulationSql()` compiled into it as text at the
 * moment this migration runs. Changing that builder later does NOT change a
 * trigger already created on somebody's phone -- exactly as a Postgres function
 * body is fixed once applied. Altering the arithmetic means a new numbered
 * migration that drops and recreates this trigger, and `check:sql` asserts that
 * the two agree.
 */

import { troughSql } from "../sql/simulation.js";

export const id = "006_solvency";

const BALANCE = "(select coalesce(sum(fund_delta), 0) from ledger_entries)";
const CEILING = "(select max_payout_amount from committee_settings where id = 1)";
const BUFFER = "(select safety_buffer from committee_settings where id = 1)";

// A stated reason has to be a reason. Five characters is not much of a bar, but
// it stops an empty box and a single keystroke from counting as a decision.
const NO_REASON =
  "(new.override_reason is null or length(trim(new.override_reason)) < 5)";

const IS_NEW_PAYOUT = "new.entry_type = 'payout' and new.entry_sign = 1";
const OVERDRAWN = `new.amount > ${BALANCE}`;
const OVER_CEILING = `new.amount > ${CEILING}`;

// The fund handed this amount over every month from here on, at its lowest.
// `new.amount` is both the first payout and the recurring one, which is what
// makes this "if we keep this up", not "just this once".
const TROUGH = troughSql({ payout: "new.amount", firstPayout: "new.amount" });

export const sql = `
/*
 * The money is not there. This is the one refusal an override cannot reach.
 */
create trigger ledger_payout_overdrawn before insert on ledger_entries
when ${IS_NEW_PAYOUT}
 and ${OVERDRAWN}
begin
  select raise(ABORT, 'PAYOUT_OVERDRAWN|The committee account does not hold that much, so it cannot be handed over. This one cannot be overridden — the money is not there.');
end;

/*
 * Above what the members agreed each person may take. Overridable, because the
 * members can agree something else in the room and record why.
 */
create trigger ledger_payout_over_ceiling before insert on ledger_entries
when ${IS_NEW_PAYOUT}
 and not (${OVERDRAWN})
 and ${NO_REASON}
 and ${OVER_CEILING}
begin
  select raise(ABORT, 'PAYOUT_OVER_CEILING|That is above the ceiling the committee agreed per person. Lower the amount, change the agreed ceiling in Settings, or record a reason for going over it.');
end;

/*
 * Affordable today, and ruinous kept up. The simulation below is the same
 * statement the projection screen draws, so a refusal and the chart that
 * predicted it can never disagree.
 */
create trigger ledger_payout_unsafe before insert on ledger_entries
when ${IS_NEW_PAYOUT}
 and not (${OVERDRAWN})
 and ${NO_REASON}
 and not (${OVER_CEILING})
 and ${TROUGH} < ${BUFFER}
begin
  select raise(ABORT, 'PAYOUT_UNSAFE|Handing over this much every month runs the committee account below its cushion. Lower the amount, or record a reason for going ahead anyway.');
end;
`;
