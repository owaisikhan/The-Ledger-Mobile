/**
 * Every write in the app, and one return shape for all of them, so a single
 * <FormMessage> renders every result.
 *
 * These are deliberately thin. The rules live in the database -- the refusals,
 * the ceiling, the solvency check, the append-only ledger -- and this layer's
 * job is to pass what was typed and hand the database's own refusal back to the
 * screen. An application-side re-check would be a second, quieter copy of the
 * rules that could drift from the real ones.
 *
 * The one thing that IS checked here is the role, and only because there is
 * nothing in SQLite to check it with: no session, no `current_user`, no
 * SECURITY DEFINER. `requireManager` reads the same one-row table the audit
 * triggers read, which at least makes it one answer rather than a flag passed
 * down through screens.
 *
 * ## Multi-write operations are transactions, and that is load-bearing
 *
 * Recording a withdrawal is two writes -- the loan and the ledger entry -- and
 * the solvency trigger fires on the second. If it refuses, the loan has to roll
 * back with it, or the books grow a withdrawal that never happened. The desktop
 * app puts both writes in one PL/pgSQL function for exactly this reason; here
 * they are in one `db.transaction`.
 */

import { getDatabase } from "./handle.js";
import { describeRefusal, isOverridable } from "./refusals.js";
import { requireManager, currentUserId } from "./auth.js";
import { getCurrentCycleNo } from "./data-service.js";
import { today, isIsoDate } from "../lib/date-helpers.js";

const db = () => getDatabase();

const ok = (message, extra = {}) => ({ ok: true, message, ...extra });
const fail = (message, extra = {}) => ({ ok: false, message, ...extra });

const trimmed = (value) => (typeof value === "string" ? value.trim() : "");
const nullIfBlank = (value) => trimmed(value) || null;

function whole(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).replace(/[,\s]/g, "");
  // Number("") is 0, and every fallback here is written `whole(x) ?? default`
  // -- so a blank field that came back as 0 would quietly mean "zero months"
  // rather than "use the committee's own figure".
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n) : null;
}

const dateOr = (value, fallback = today()) => (isIsoDate(value) ? value : fallback);

/* ------------------------------------------------------------- the month -- */

/** Somebody paid his Rs 4,000 for the month. */
export function markContribution({ memberId, cycleNo = null, amount = null, entryDate = null, note = null }) {
  if (!memberId) return fail("Pick a member.");

  const value = amount === null ? null : whole(amount);
  if (value !== null && value <= 0) return fail("A contribution has to be more than nothing.");

  const cycle = cycleNo ?? getCurrentCycleNo();

  try {
    const user = requireManager(db());
    const settled = value ?? db().get("select contribution_amount from committee_settings where id = 1").contribution_amount;

    db().run(
      `insert into ledger_entries (cycle_no, member_id, entry_type, amount, entry_date, note, created_by)
       values (?, ?, 'contribution', ?, ?, ?, ?)`,
      [cycle, memberId, settled, dateOr(entryDate), nullIfBlank(note), user],
    );
  } catch (error) {
    return fail(describeRefusal(error, { db: db(), memberId, cycleNo: cycle }, "Could not record that contribution."));
  }

  return ok("Marked paid.");
}

/**
 * The committee is handed to somebody.
 *
 * Creates the withdrawal and its ledger entry together. The installment is
 * fixed here, at the term in force today, and is never recalculated -- a member
 * halfway through repaying should not find his monthly figure changed because
 * the committee voted on something else.
 *
 * It rounds UP: Rs 145,000 over 15 months is 9,666.67, so 9,667. Rounding down
 * would leave a few rupees outstanding after the final payment, and a
 * withdrawal that will not close is worse than a last installment a few rupees
 * short.
 */
export function recordPayout({
  memberId, amount, cycleNo = null, termMonths = null,
  entryDate = null, note = null, overrideReason = null,
}) {
  if (!memberId) return fail("Choose who is getting the committee this month.");

  const value = whole(amount);
  if (!value || value <= 0) return fail("Enter how much is being handed over.");

  const cycle = cycleNo ?? getCurrentCycleNo();
  const reason = nullIfBlank(overrideReason);

  try {
    const user = requireManager(db());
    const set = db().get("select repayment_term_months from committee_settings where id = 1");
    const term = whole(termMonths) ?? set.repayment_term_months;
    const installment = Math.ceil(value / term);

    db().transaction(() => {
      db().run(
        `insert into loans (member_id, cycle_no, principal, term_months, installment, note)
         values (?, ?, ?, ?, ?, ?)`,
        [memberId, cycle, value, term, installment, nullIfBlank(note)],
      );

      const loan = db().get("select id from loans where rowid = last_insert_rowid()");

      // The solvency trigger fires on this insert. If it refuses, the loan row
      // above rolls back with it -- which is why both writes are in here.
      db().run(
        `insert into ledger_entries
           (cycle_no, member_id, loan_id, entry_type, amount, entry_date, note, override_reason, created_by)
         values (?, ?, ?, 'payout', ?, ?, ?, ?, ?)`,
        [cycle, memberId, loan.id, value, dateOr(entryDate), nullIfBlank(note), reason, user],
      );
    });
  } catch (error) {
    /*
     * A refusal is the most important message this app produces, so it goes
     * back with everything the database knew about it. `refused` lets the
     * screen offer the reason box instead of just crying, and `overridable`
     * keeps it from offering one for an overdrawn account, where no reason
     * could ever work.
     */
    return fail(
      describeRefusal(error, { db: db(), memberId, amount: value, cycleNo: cycle }, "Could not record that withdrawal."),
      { refused: true, overridable: isOverridable(error) },
    );
  }

  return ok(reason ? "Recorded. The reason you gave is on the record." : "Recorded.");
}

/**
 * A repayment against what somebody has taken out.
 *
 * Spread oldest-withdrawal-first when he owes on more than one, which happens
 * from the eleventh month onwards -- the rotation comes round again before a
 * fifteen-month repayment has finished. Arshad should not have to decide which
 * bucket a payment goes into; the answer is always the oldest.
 *
 * Paying more than the installment is allowed and is the point: the extra comes
 * straight off the outstanding, so the withdrawal finishes early and the money
 * is back in the fund sooner, which is what lets everybody else take more.
 */
export function recordRepayment({ memberId, amount, cycleNo = null, entryDate = null, note = null, loanId = null }) {
  if (!memberId) return fail("Pick a member.");

  const value = whole(amount);
  if (!value || value <= 0) return fail("Enter how much has been repaid.");

  const cycle = cycleNo ?? getCurrentCycleNo();

  try {
    const user = requireManager(db());

    const open = db().all(
      `select id, outstanding from loan_positions
        where member_id = ? and status = 'active' and outstanding > 0
          and (? is null or id = ?)
        order by cycle_no, opened_at`,
      [memberId, loanId, loanId],
    );

    const totalOut = open.reduce((sum, loan) => sum + loan.outstanding, 0);
    if (totalOut <= 0) {
      throw new Error("NOTHING_OUTSTANDING|That member has nothing outstanding on the committee, so there is nothing to repay.");
    }
    if (value > totalOut) {
      throw new Error("REPAYMENT_TOO_MUCH|That is more than is owed in total. Enter that or less.");
    }

    db().transaction(() => {
      let left = value;
      for (const loan of open) {
        if (left <= 0) break;
        const take = Math.min(left, loan.outstanding);

        db().run(
          `insert into ledger_entries
             (cycle_no, member_id, loan_id, entry_type, amount, entry_date, note, created_by)
           values (?, ?, ?, 'repayment', ?, ?, ?, ?)`,
          [cycle, memberId, loan.id, take, dateOr(entryDate), nullIfBlank(note), user],
        );
        left -= take;
      }
    });
  } catch (error) {
    return fail(describeRefusal(error, { db: db(), memberId, loanId, cycleNo: cycle }, "Could not record that repayment."));
  }

  return ok("Repayment recorded.");
}

/**
 * Undo an entry by writing its opposite. The original stays exactly where it
 * was; both rows show on the statement and cancel out in every total.
 */
export function reverseEntry({ entryId, note }) {
  if (!entryId) return fail("Nothing was selected to reverse.");
  if (trimmed(note).length < 3) {
    return fail("Say briefly why this is being reversed. It stays on the record.");
  }

  try {
    const user = requireManager(db());
    const original = db().get("select * from ledger_entries where id = ?", [entryId]);
    if (!original) return fail("That entry could not be found.");

    db().transaction(() => {
      db().run(
        `insert into ledger_entries
           (cycle_no, member_id, loan_id, entry_type, amount, entry_sign, entry_date, note,
            reverses_entry_id, created_by)
         values (?, ?, ?, ?, ?, -1, ?, ?, ?, ?)`,
        [
          original.cycle_no, original.member_id, original.loan_id, original.entry_type,
          original.amount, today(), trimmed(note) || "Correction", entryId, user,
        ],
      );

      const created = db().get(
        "select id from ledger_entries where reverses_entry_id = ?", [entryId],
      );

      db().run("update ledger_entries set reversed_by_entry_id = ? where id = ?", [created.id, entryId]);

      // A withdrawal that never really happened should not leave a loan behind.
      if (original.entry_type === "payout" && original.loan_id) {
        db().run("update loans set status = 'void' where id = ?", [original.loan_id]);
      }
    });
  } catch (error) {
    return fail(describeRefusal(error, { db: db() }, "Could not reverse that entry."));
  }

  return ok("Reversed. Both entries stay on the statement and cancel each other out.");
}

/* --------------------------------------------------------------- months -- */

/**
 * Lock a month so nothing else posts into it, and open the next one.
 *
 * Closing is allowed with contributions still missing -- people genuinely do
 * pay late, and a database that refuses to move on is a database somebody works
 * around. What it will not do is close silently: the screen shows who has not
 * paid and asks first.
 */
export function closeCycle({ cycleNo }) {
  const cycle = whole(cycleNo);
  if (!cycle) return fail("No month was selected.");

  try {
    requireManager(db());
    const row = db().get("select status from cycles where cycle_no = ?", [cycle]);
    if (!row) return fail(`There is no committee month numbered ${cycle}.`);
    if (row.status === "closed") return fail(`Committee month ${cycle} is already closed.`);

    db().transaction(() => {
      db().run(
        `update cycles set status = 'closed', closed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), closed_by = ?
          where cycle_no = ?`,
        [currentUserId(db()), cycle],
      );

      const last = db().get("select cycle_no, period_month, status from cycles order by cycle_no desc limit 1");
      if (last.status === "closed") {
        db().run(
          `insert into cycles (cycle_no, period_month)
           values (?, date(?, '+1 month'))`,
          [last.cycle_no + 1, last.period_month],
        );
      }
    });
  } catch (error) {
    return fail(describeRefusal(error, { db: db(), cycleNo: cycle }, "Could not close that month."));
  }

  return ok(`Committee month ${cycle} is closed. Month ${cycle + 1} is now open.`);
}

/** Unlock a month, so a late payment can still be filed where it belongs. */
export function reopenCycle({ cycleNo }) {
  const cycle = whole(cycleNo);
  if (!cycle) return fail("No month was selected.");

  try {
    requireManager(db());
    const row = db().get("select status from cycles where cycle_no = ?", [cycle]);
    if (!row || row.status !== "closed") return fail(`Committee month ${cycle} is not a closed month.`);

    db().run("update cycles set status = 'open', closed_at = null, closed_by = null where cycle_no = ?", [cycle]);
  } catch (error) {
    return fail(describeRefusal(error, { db: db(), cycleNo: cycle }, "Could not reopen that month."));
  }

  return ok(`Committee month ${cycle} is open again.`);
}

/* -------------------------------------------------------------- members -- */

export function addMember({ fullName, phone = null, notes = null }) {
  const name = trimmed(fullName);
  if (!name) return fail("Enter the member's name.");

  try {
    requireManager(db());
    db().run(
      `insert into members (full_name, phone, notes, display_order)
       values (?, ?, ?, coalesce((select max(display_order) from members), 0) + 1)`,
      [name, nullIfBlank(phone), nullIfBlank(notes)],
    );
  } catch (error) {
    return fail(describeRefusal(error, { db: db() }, "Could not add that member."));
  }

  return ok(`${name} added.`);
}

export function updateMember({ memberId, fullName, phone = null, notes = null }) {
  const name = trimmed(fullName);
  if (!memberId) return fail("No member was selected.");
  if (!name) return fail("Enter the member's name.");

  try {
    requireManager(db());
    db().run("update members set full_name = ?, phone = ?, notes = ? where id = ?", [
      name, nullIfBlank(phone), nullIfBlank(notes), memberId,
    ]);
  } catch (error) {
    return fail(describeRefusal(error, { db: db(), memberId }, "Could not save those changes."));
  }

  return ok("Saved.");
}

/**
 * Somebody leaves the committee.
 *
 * Never a delete: his thirteen months of contributions are the other nine
 * members' history too, and the balance is the sum of exactly those rows.
 */
export function deactivateMember({ memberId }) {
  if (!memberId) return fail("No member was selected.");

  try {
    requireManager(db());
    const row = db().get(
      `select m.full_name,
              (select coalesce(sum(outstanding), 0) from loan_positions where member_id = m.id) as owed
         from members m where m.id = ?`,
      [memberId],
    );
    if (!row) return fail("That member could not be found.");

    if (row.owed > 0) {
      return fail(
        `${row.full_name} still owes the committee. Settle that first — once he is marked as left, ` +
        `nothing more can be recorded against him.`,
      );
    }

    db().run(
      "update members set is_active = 0, left_on = date('now') where id = ?",
      [memberId],
    );
  } catch (error) {
    return fail(describeRefusal(error, { db: db(), memberId }, "Could not mark that member as left."));
  }

  return ok("Marked as left. His history stays on the books.");
}

/* ------------------------------------------------------------- settings -- */

export function updateSettings({
  contributionAmount, repaymentTermMonths, maxPayoutAmount, safetyBuffer, projectionHorizonMonths,
}) {
  const contribution = whole(contributionAmount);
  const term = whole(repaymentTermMonths);
  const ceiling = whole(maxPayoutAmount);
  const buffer = whole(safetyBuffer);
  const horizon = whole(projectionHorizonMonths) ?? 36;

  if (!contribution || contribution <= 0) return fail("Enter the monthly contribution.");
  if (!term || term < 1) return fail("Enter how many months a withdrawal is repaid over.");
  if (!ceiling || ceiling <= 0) return fail("Enter the agreed withdrawal amount.");
  if (buffer === null || buffer < 0) return fail("Enter the cushion the account should never drop below.");

  try {
    requireManager(db());
    db().run(
      `update committee_settings
          set contribution_amount = ?, repayment_term_months = ?,
              max_payout_amount = ?, safety_buffer = ?, projection_horizon_months = ?
        where id = 1`,
      [contribution, term, ceiling, buffer, horizon],
    );
  } catch (error) {
    return fail(describeRefusal(error, { db: db() }, "Could not save the settings."));
  }

  return ok("Saved. Everything already recorded keeps the terms it was recorded under.");
}

/* ---------------------------------------------------------------- setup -- */

/**
 * First run: turn a list of names and a start month into a committee with real
 * history behind it.
 *
 * The months already collected are written as months of contributions rather
 * than one opening balance, because "how much has Iqbal put in" is a question
 * that gets asked, and an opening balance cannot answer it. Any month somebody
 * actually missed is unticked afterwards on the month screen.
 */
export function bootstrapCommittee({
  memberNames, startMonth, monthsCollected, contribution, termMonths,
  maxPayout, safetyBuffer = 50000, markAllPaid = true,
}) {
  const names = (memberNames ?? []).map((n) => trimmed(n)).filter(Boolean);

  if (names.length < 2) return fail("A committee needs at least two members.");
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
    return fail("Two members have the same name. Give them something to tell them apart.");
  }
  if (!/^\d{4}-\d{2}$/.test(String(startMonth ?? ""))) return fail("Pick the month the committee started.");

  const collected = whole(monthsCollected);
  const each = whole(contribution);
  const term = whole(termMonths);
  const ceiling = whole(maxPayout);
  const buffer = whole(safetyBuffer) ?? 50000;

  if (collected === null || collected < 0) return fail("Enter how many months have been collected.");
  if (!each || each <= 0) return fail("Enter the monthly contribution.");
  if (!term || term < 1) return fail("Enter how many months a withdrawal is repaid over.");
  if (!ceiling || ceiling <= 0) return fail("Enter the agreed withdrawal amount.");

  const firstMonth = `${startMonth}-01`;

  try {
    const user = currentUserId(db());
    if (!user) return fail("Sign in first.");

    if (db().get("select 1 as x from members limit 1")) {
      return fail("This committee has already been set up.");
    }

    db().transaction(() => {
      db().run(
        `insert into committee_settings
           (id, contribution_amount, repayment_term_months, max_payout_amount, safety_buffer, started_on)
         values (1, ?, ?, ?, ?, ?)`,
        [each, term, ceiling, buffer, firstMonth],
      );

      names.forEach((name, index) => {
        db().run(
          "insert into members (full_name, display_order, joined_on) values (?, ?, ?)",
          [name, index + 1, firstMonth],
        );
      });

      // Every collected month, plus the one now in progress.
      for (let i = 1; i <= collected + 1; i++) {
        db().run(
          "insert into cycles (cycle_no, period_month) values (?, date(?, '+' || ? || ' months'))",
          [i, firstMonth, i - 1],
        );
      }

      if (markAllPaid && collected > 0) {
        db().run(
          `insert into ledger_entries (cycle_no, member_id, entry_type, amount, entry_date, note, created_by)
           select c.cycle_no, m.id, 'contribution', ?,
                  date(c.period_month, '+1 month', '-1 day'),
                  'Recorded when the app was set up', ?
             from cycles c
            cross join members m
            where c.cycle_no <= ?`,
          [each, user, collected],
        );
      }

      // Lock the history. The month in progress stays open.
      if (collected > 0) {
        db().run(
          `update cycles set status = 'closed', closed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            where cycle_no <= ?`,
          [collected],
        );
      }
    });
  } catch (error) {
    return fail(describeRefusal(error, { db: db() }, "Could not set the committee up."));
  }

  return ok("The committee is set up.");
}
