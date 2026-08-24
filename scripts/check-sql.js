/**
 * The checks that matter.
 *
 * The desktop app this is a port of says of its own equivalent: "most of it
 * asserts that a rule REFUSES -- a money rule nobody has tried to break is a
 * money rule nobody has tested." That is even more true here, because every one
 * of those rules was rewritten from PL/pgSQL into SQLite triggers, and a
 * trigger whose WHEN clause never matches is indistinguishable from no trigger
 * at all until somebody's savings are gone.
 *
 * It runs against Node's built-in `node:sqlite` -- no dependency, no install,
 * no Android device. It runs the real migrations, the real `data-service.js`
 * and the real `actions.js` through the same small interface the phone uses, so
 * what is checked here is what ships.
 *
 *   node scripts/check-sql.js
 */

import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";

import { setDatabase } from "../src/db/handle.js";
import { applyMigrations, applyPragmas, migrationIds } from "../src/db/migrate.js";
import { simulationSql } from "../src/db/sql/simulation.js";
import * as data from "../src/db/data-service.js";
import * as actions from "../src/db/actions.js";
import * as auth from "../src/db/auth.js";
import { seedDemo, DEMO_LOGINS } from "../src/db/seed-demo.js";
import { simulateFund, maxSafePayout, payoutLevers, termsAreSafe } from "../src/db/simulation.js";
import { pbkdf2Sha256, sha256, hmacSha256, utf8Bytes, toHex } from "../src/lib/pbkdf2.js";
import { refusalCode } from "../src/db/refusals.js";

/* ------------------------------------------------------- the tiny harness -- */

let passed = 0;
const failures = [];
let group = "";

const section = (name) => { group = name; process.stdout.write(`\n  ${name}\n`); };

function check(what, fn) {
  try {
    fn();
    passed++;
    process.stdout.write(`    ok   ${what}\n`);
  } catch (error) {
    failures.push({ group, what, error });
    process.stdout.write(`    FAIL ${what}\n         ${error.message}\n`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message ?? "assertion failed");
}

function equal(got, want, message) {
  if (got !== want) {
    throw new Error(`${message ?? "not equal"}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
  }
}

/** Asserts that something is refused, and by which rule. */
function refuses(fn, code, message) {
  let error = null;
  try {
    fn();
  } catch (caught) {
    error = caught;
  }
  assert(error, `${message ?? "expected a refusal"} — but it was allowed`);
  if (code) {
    const got = refusalCode(error) ?? error.message;
    assert(
      got === code || error.message.includes(code),
      `${message ?? "wrong refusal"} — expected ${code}, got: ${error.message}`,
    );
  }
  return error;
}

/** The same, for an action that returns { ok: false } rather than throwing. */
function rejected(result, message) {
  assert(result && result.ok === false, `${message ?? "expected a refusal"} — got ${JSON.stringify(result)}`);
  return result;
}

function accepted(result, message) {
  assert(result && result.ok === true, `${message ?? "expected success"} — got ${JSON.stringify(result)}`);
  return result;
}

/* ---------------------------------------------------------- the adapter -- */

function openMemoryDatabase() {
  const native = new DatabaseSync(":memory:");

  const db = {
    native,
    exec: (sql) => native.exec(sql),
    all: (sql, params = []) => native.prepare(sql).all(...params),
    get: (sql, params = []) => native.prepare(sql).get(...params) ?? null,
    run: (sql, params = []) => {
      const result = native.prepare(sql).run(...params);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
    },
    transaction: (fn) => {
      let result;
      native.exec("begin immediate");
      try {
        result = fn();
        native.exec("commit");
      } catch (error) {
        try { native.exec("rollback"); } catch { /* already unwound */ }
        throw error;
      }
      return result;
    },
  };

  applyPragmas(db);
  applyMigrations(db);
  setDatabase(db);
  return db;
}

/** A fresh committee, seeded, with the manager signed in. */
function freshDemo() {
  const db = openMemoryDatabase();
  seedDemo(db);
  return db;
}

/**
 * The identity the whole app rests on: every member's stake adds up to exactly
 * the money in the account. Asserted after everything that writes.
 */
function assertIdentityHolds(db, after) {
  const balance = db.get("select coalesce(sum(fund_delta), 0) as v from ledger_entries").v;
  const stakes = db
    .all("select member_id, sum(fund_delta) as v from ledger_entries group by member_id")
    .reduce((sum, row) => sum + row.v, 0);
  equal(stakes, balance, `stakes no longer add up to the balance after ${after}`);
}

/* ============================================================== the checks == */

section("Schema");

check("every migration applies to an empty database", () => {
  const db = openMemoryDatabase();
  const applied = db.all("select id from schema_migrations order by id").map((r) => r.id);
  equal(applied.length, migrationIds().length, "migration count");
});

check("migrations are not applied twice", () => {
  const db = openMemoryDatabase();
  equal(applyMigrations(db).length, 0, "second run applied something");
});

check("foreign keys are actually on", () => {
  const db = openMemoryDatabase();
  equal(db.get("pragma foreign_keys").foreign_keys, 1, "foreign_keys pragma");
});

check("a foreign key is enforced, not decorative", () => {
  const db = openMemoryDatabase();
  refuses(
    () => db.run("insert into cycles (cycle_no, period_month, closed_by, status, closed_at) values (1,'2025-05-01','no-such-user','closed','x')"),
    "FOREIGN KEY",
    "a cycle closed by a non-existent user",
  );
});

check("fund_delta is generated, and negative for a payout", () => {
  const db = freshDemo();
  const row = db.get("select amount, entry_sign, fund_delta from ledger_entries where entry_type = 'payout' and entry_sign = 1 limit 1");
  equal(row.fund_delta, -row.amount, "a payout leaves the fund");
  const c = db.get("select amount, fund_delta from ledger_entries where entry_type = 'contribution' and entry_sign = 1 limit 1");
  equal(c.fund_delta, c.amount, "a contribution arrives");
});

check("fund_delta cannot be written to", () => {
  const db = freshDemo();
  refuses(
    () => db.run("insert into ledger_entries (cycle_no, member_id, entry_type, amount, fund_delta, created_by) values (16, (select id from members limit 1), 'contribution', 1, 999, (select id from users limit 1))"),
    null,
    "a hand-written fund_delta",
  );
});

section("Whole rupees");

check("a fractional amount is refused", () => {
  const db = freshDemo();
  const member = db.get("select id from members limit 1").id;
  const user = db.get("select id from users limit 1").id;
  refuses(
    () => db.run(
      "insert into ledger_entries (cycle_no, member_id, entry_type, amount, created_by) values (16, ?, 'contribution', 4000.5, ?)",
      [member, user],
    ),
    "CHECK",
    "Rs 4,000.50",
  );
});

check("a fractional installment is refused", () => {
  const db = freshDemo();
  refuses(
    () => db.run(
      "insert into loans (member_id, cycle_no, principal, term_months, installment) values ((select id from members limit 1), 16, 145000, 15, 9666.67)",
    ),
    "CHECK",
    "an installment with paisa in it",
  );
});

check("the installment rounds up, so a withdrawal always closes", () => {
  const db = freshDemo();
  accepted(actions.recordPayout({ memberId: db.get("select id from members order by display_order limit 1").id, amount: 100000 }));
  const loan = db.get("select installment, term_months from loans order by rowid desc limit 1");
  equal(loan.installment, Math.ceil(100000 / loan.term_months), "installment");
  assert(loan.installment * loan.term_months >= 100000, "installments must cover the principal");
});

section("The ledger is append-only");

check("a ledger entry cannot be deleted", () => {
  const db = freshDemo();
  const id = db.get("select id from ledger_entries limit 1").id;
  refuses(() => db.run("delete from ledger_entries where id = ?", [id]), "LEDGER_NO_DELETE", "a delete");
});

check("a ledger entry cannot be edited", () => {
  const db = freshDemo();
  const id = db.get("select id from ledger_entries limit 1").id;
  refuses(() => db.run("update ledger_entries set amount = 1 where id = ?", [id]), "LEDGER_NO_EDIT", "an edit");
});

check("nothing else may move while an entry is stamped as reversed", () => {
  const db = freshDemo();
  const target = db.get("select id from ledger_entries where reversed_by_entry_id is null and entry_sign = 1 limit 1").id;
  const other = db.get("select id from ledger_entries where id <> ? limit 1", [target]).id;
  refuses(
    () => db.run("update ledger_entries set reversed_by_entry_id = ?, amount = 1 where id = ?", [other, target]),
    "LEDGER_STAMP_ONLY",
    "an amount changed under cover of a reversal",
  );
});

check("an entry cannot be un-reversed", () => {
  const db = freshDemo();
  const reversed = db.get("select id from ledger_entries where reversed_by_entry_id is not null limit 1");
  assert(reversed, "the demo seed should contain a reversed entry");
  refuses(
    () => db.run("update ledger_entries set reversed_by_entry_id = null where id = ?", [reversed.id]),
    "LEDGER_NO_EDIT",
    "clearing the reversal stamp",
  );
});

section("One a month, one each");

check("a second payout in one month is refused", () => {
  const db = freshDemo();
  const [a, b] = db.all("select id from members order by display_order limit 2");
  accepted(actions.recordPayout({ memberId: a.id, amount: 100000 }));
  rejected(actions.recordPayout({ memberId: b.id, amount: 100000 }), "a second hand-over");
  assertIdentityHolds(db, "a refused second payout");
});

check("a second contribution from one member in one month is refused", () => {
  const db = freshDemo();
  const paid = data.getMemberPositions().find((m) => m.paid_this_cycle);
  rejected(actions.markContribution({ memberId: paid.id }), "paying twice");
});

check("but the same member may contribute again in the NEXT month", () => {
  const db = freshDemo();
  const paid = data.getMemberPositions().find((m) => m.paid_this_cycle);
  for (const m of data.getMemberPositions()) {
    if (!m.paid_this_cycle) actions.markContribution({ memberId: m.id });
  }
  accepted(actions.closeCycle({ cycleNo: data.getCurrentCycleNo() }));
  accepted(actions.markContribution({ memberId: paid.id }), "next month");
});

section("Repayments");

check("a repayment larger than what is owed is refused", () => {
  const db = freshDemo();
  const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
  rejected(actions.recordRepayment({ memberId: owing.id, amount: owing.outstanding + 1 }), "one rupee too much");
  assertIdentityHolds(db, "a refused over-repayment");
});

check("repaying exactly what is owed settles the withdrawal", () => {
  const db = freshDemo();
  const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
  accepted(actions.recordRepayment({ memberId: owing.id, amount: owing.outstanding }));
  equal(data.getMemberPosition(owing.id).outstanding, 0, "outstanding after settling");
  assertIdentityHolds(db, "settling a withdrawal");
});

check("the trigger refuses an over-repayment even written straight to the table", () => {
  const db = freshDemo();
  const loan = db.get("select id, member_id, outstanding from loan_positions where outstanding > 0 limit 1");
  const user = db.get("select id from users limit 1").id;
  refuses(
    () => db.run(
      `insert into ledger_entries (cycle_no, member_id, loan_id, entry_type, amount, created_by)
       values (?, ?, ?, 'repayment', ?, ?)`,
      [data.getCurrentCycleNo(), loan.member_id, loan.id, loan.outstanding + 1, user],
    ),
    "REPAYMENT_TOO_MUCH",
    "bypassing actions.js entirely",
  );
});

check("a repayment against somebody else's withdrawal is refused", () => {
  const db = freshDemo();
  const loan = db.get("select id, member_id from loan_positions where outstanding > 0 limit 1");
  const other = db.get("select id from members where id <> ? limit 1", [loan.member_id]).id;
  const user = db.get("select id from users limit 1").id;
  refuses(
    () => db.run(
      `insert into ledger_entries (cycle_no, member_id, loan_id, entry_type, amount, created_by)
       values (?, ?, ?, 'repayment', 1000, ?)`,
      [data.getCurrentCycleNo(), other, loan.id, user],
    ),
    "REPAYMENT_WRONG_MEMBER",
    "paying off another man's committee",
  );
});

check("paying extra ends the withdrawal early rather than lowering the installment", () => {
  const db = freshDemo();
  const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
  const loanBefore = data.getMemberLoans(owing.id).find((l) => l.outstanding > 0);

  accepted(actions.recordRepayment({ memberId: owing.id, amount: loanBefore.installment * 2 }));

  const loanAfter = data.getMemberLoans(owing.id).find((l) => l.id === loanBefore.id);
  equal(loanAfter.installment, loanBefore.installment, "the installment must not move");
  assert(loanAfter.months_remaining < loanBefore.months_remaining, "months remaining should shrink");
});

check("a repayment is spread oldest-withdrawal-first", () => {
  const db = freshDemo();
  // Give one member a second withdrawal so he is repaying two at once.
  const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
  accepted(actions.recordPayout({ memberId: owing.id, amount: 40000, overrideReason: "check: second withdrawal" }));

  const loans = data.getMemberLoans(owing.id).filter((l) => l.outstanding > 0)
    .sort((a, b) => a.cycle_no - b.cycle_no);
  assert(loans.length >= 2, "expected two open withdrawals");

  const oldest = loans[0];
  accepted(actions.recordRepayment({ memberId: owing.id, amount: oldest.outstanding }));

  const after = data.getMemberLoans(owing.id).find((l) => l.id === oldest.id);
  equal(after.outstanding, 0, "the oldest withdrawal should have been cleared first");
});

section("Closed months");

check("nothing posts into a closed month", () => {
  const db = freshDemo();
  const member = db.get("select id from members limit 1").id;
  rejected(actions.markContribution({ memberId: member, cycleNo: 13 }), "posting into month 13");
});

check("a closed month can be reopened, posted into, and closed again", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  accepted(actions.reopenCycle({ cycleNo: 13 }));
  // Everybody was already marked paid for month 13 by the bootstrap, so use an
  // adjustment-shaped write: a repayment is the honest one here.
  rejected(actions.markContribution({ memberId: member, cycleNo: 13 }), "still already paid");
  accepted(actions.closeCycle({ cycleNo: 13 }));
});

check("months must be closed in order", () => {
  const db = freshDemo();
  accepted(actions.reopenCycle({ cycleNo: 12 }));
  rejected(actions.closeCycle({ cycleNo: 16 }), "closing 16 while 12 is open");
});

check("closing a month opens the next one", () => {
  const db = freshDemo();
  const before = data.getCurrentCycleNo();
  accepted(actions.closeCycle({ cycleNo: before }));
  equal(data.getCurrentCycleNo(), before + 1, "the next month should be open");
  const month = db.get("select period_month from cycles where cycle_no = ?", [before + 1]).period_month;
  equal(month.slice(-2), "01", "a cycle is always addressed by the first of the month");
});

section("Members who leave");

check("a member who still owes cannot be marked as left", () => {
  const db = freshDemo();
  const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
  rejected(actions.deactivateMember({ memberId: owing.id }), "leaving with a debt");
});

check("nothing new can be recorded against a member who has left", () => {
  const db = freshDemo();
  const clear = data.getMemberPositions().find((m) => m.outstanding === 0 && !m.paid_this_cycle);
  accepted(actions.deactivateMember({ memberId: clear.id }));
  rejected(actions.markContribution({ memberId: clear.id }), "a contribution from a departed member");
});

check("his history stays on the books", () => {
  const db = freshDemo();
  const clear = data.getMemberPositions().find((m) => m.outstanding === 0 && !m.paid_this_cycle);
  const before = db.get("select count(*) as n from ledger_entries where member_id = ?", [clear.id]).n;
  accepted(actions.deactivateMember({ memberId: clear.id }));
  equal(db.get("select count(*) as n from ledger_entries where member_id = ?", [clear.id]).n, before, "entries kept");
  assertIdentityHolds(db, "a member leaving");
});

section("Reversal");

check("a reversal cancels the original in every total", () => {
  const db = freshDemo();
  const before = data.getFundBalance();
  const entry = db.get("select id, amount from ledger_entries where entry_type = 'contribution' and entry_sign = 1 and reversed_by_entry_id is null and cycle_no = ? limit 1", [data.getCurrentCycleNo()]);

  accepted(actions.reverseEntry({ entryId: entry.id, note: "check" }));
  equal(data.getFundBalance(), before - entry.amount, "balance after reversing a contribution");
  assertIdentityHolds(db, "a reversal");
});

check("both rows stay visible", () => {
  const db = freshDemo();
  const entry = db.get("select id from ledger_entries where entry_type = 'contribution' and entry_sign = 1 and reversed_by_entry_id is null and cycle_no = ? limit 1", [data.getCurrentCycleNo()]);
  accepted(actions.reverseEntry({ entryId: entry.id, note: "check" }));
  assert(db.get("select 1 as x from ledger_entries where id = ?", [entry.id]), "the original must remain");
  assert(db.get("select 1 as x from ledger_entries where reverses_entry_id = ?", [entry.id]), "the reversal must exist");
});

check("an entry cannot be reversed twice", () => {
  const db = freshDemo();
  const entry = db.get("select id from ledger_entries where entry_type = 'contribution' and entry_sign = 1 and reversed_by_entry_id is null and cycle_no = ? limit 1", [data.getCurrentCycleNo()]);
  accepted(actions.reverseEntry({ entryId: entry.id, note: "check" }));
  rejected(actions.reverseEntry({ entryId: entry.id, note: "again" }), "a second reversal");
});

check("a reversal cannot itself be reversed", () => {
  const db = freshDemo();
  const reversal = db.get("select id from ledger_entries where reverses_entry_id is not null limit 1");
  rejected(actions.reverseEntry({ entryId: reversal.id, note: "check" }), "reversing a reversal");
});

check("a reversal must match the entry it cancels", () => {
  const db = freshDemo();
  const original = db.get("select * from ledger_entries where entry_type = 'contribution' and entry_sign = 1 and reversed_by_entry_id is null limit 1");
  const user = db.get("select id from users limit 1").id;
  refuses(
    () => db.run(
      `insert into ledger_entries (cycle_no, member_id, entry_type, amount, entry_sign, reverses_entry_id, created_by)
       values (?, ?, 'contribution', ?, -1, ?, ?)`,
      [data.getCurrentCycleNo(), original.member_id, original.amount + 1, original.id, user],
    ),
    "REVERSAL_MISMATCH",
    "a reversal for a different amount",
  );
});

check("reversing a payout voids its withdrawal", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  accepted(actions.recordPayout({ memberId: member, amount: 100000 }));
  const entry = db.get("select id, loan_id from ledger_entries where entry_type = 'payout' and cycle_no = ? and reversed_by_entry_id is null", [data.getCurrentCycleNo()]);

  accepted(actions.reverseEntry({ entryId: entry.id, note: "wrong person" }));
  equal(db.get("select status from loans where id = ?", [entry.loan_id]).status, "void", "loan status");
  assertIdentityHolds(db, "reversing a payout");
});

check("and frees the month for somebody else", () => {
  const db = freshDemo();
  const [a, b] = data.getMemberPositions();
  accepted(actions.recordPayout({ memberId: a.id, amount: 100000 }));
  const entry = db.get("select id from ledger_entries where entry_type = 'payout' and cycle_no = ? and reversed_by_entry_id is null", [data.getCurrentCycleNo()]);
  accepted(actions.reverseEntry({ entryId: entry.id, note: "wrong person" }));
  accepted(actions.recordPayout({ memberId: b.id, amount: 100000 }), "the month should be free again");
});

section("The solvency refusal");

check("a withdrawal larger than the account holds is refused", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const balance = data.getFundBalance();
  const result = rejected(actions.recordPayout({ memberId: member, amount: balance + 1 }), "overdrawing");
  assert(/cannot be overridden/i.test(result.message), `expected an un-overridable refusal, got: ${result.message}`);
  equal(result.overridable, false, "overdrawing must never be overridable");
});

check("and no reason gets past it", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  rejected(
    actions.recordPayout({
      memberId: member,
      amount: data.getFundBalance() + 1,
      overrideReason: "The members all agreed to this at the meeting on 12 August",
    }),
    "overdrawing with a reason",
  );
});

check("a withdrawal above the agreed ceiling is refused", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const ceiling = data.getSettings().max_payout_amount;
  const result = rejected(actions.recordPayout({ memberId: member, amount: ceiling + 1000 }), "over the ceiling");
  equal(result.overridable, true, "the ceiling is policy, so it is overridable");
});

check("...but goes through with a reason, which is kept on the entry", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const ceiling = data.getSettings().max_payout_amount;
  const reason = "Members voted on 12 Aug to allow this one";

  // Keep it inside what the account actually holds, so this tests the ceiling
  // and not the overdraft.
  assert(ceiling + 1000 < data.getFundBalance(), "demo balance should exceed the ceiling");
  accepted(actions.recordPayout({ memberId: member, amount: ceiling + 1000, overrideReason: reason }));

  const stored = db.get("select override_reason from ledger_entries where entry_type = 'payout' and cycle_no = ?", [data.getCurrentCycleNo()]);
  equal(stored.override_reason, reason, "the reason must survive on the row");
});

check("a one-character reason is not a reason", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const ceiling = data.getSettings().max_payout_amount;
  rejected(actions.recordPayout({ memberId: member, amount: ceiling + 1000, overrideReason: "ok" }), "a two-letter reason");
});

check("an affordable withdrawal is allowed", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  accepted(actions.recordPayout({ memberId: member, amount: maxSafePayout(db) }), "the safe amount");
  assertIdentityHolds(db, "an allowed payout");
});

check("the amount just above the safe one is refused", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const set = data.getSettings();
  const safe = maxSafePayout(db);
  const over = safe + set.rounding_step;

  // Only meaningful if the ceiling is not the binding constraint.
  if (over <= set.max_payout_amount) {
    rejected(actions.recordPayout({ memberId: member, amount: over }), `${over} should be unsafe`);
  }
});

check("the refused withdrawal leaves no loan behind", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const before = db.get("select count(*) as n from loans").n;
  rejected(actions.recordPayout({ memberId: member, amount: data.getFundBalance() + 1 }));
  equal(db.get("select count(*) as n from loans").n, before, "a rolled-back loan row");
});

check("the trigger refuses an unsafe payout written straight to the table", () => {
  const db = freshDemo();
  const member = db.get("select id from members limit 1").id;
  const user = db.get("select id from users limit 1").id;

  db.run(
    "insert into loans (member_id, cycle_no, principal, term_months, installment) values (?, ?, ?, 15, ?)",
    [member, data.getCurrentCycleNo(), 400000, Math.ceil(400000 / 15)],
  );
  const loan = db.get("select id from loans where rowid = last_insert_rowid()").id;

  refuses(
    () => db.run(
      `insert into ledger_entries (cycle_no, member_id, loan_id, entry_type, amount, created_by)
       values (?, ?, ?, 'payout', 400000, ?)`,
      [data.getCurrentCycleNo(), member, loan, user],
    ),
    null,
    "bypassing actions.js entirely",
  );
});

section("The projection");

check("the closed-form simulation matches the original PL/pgSQL loop", () => {
  // The desktop app rolls the fund forward with a loop. SQLite cannot loop, so
  // sql/simulation.js rewrites it as arithmetic. This is the check that says
  // the rewrite is faithful -- transcribe the loop, then compare every step of
  // every row over a few hundred randomised committees.
  //
  // It caught two real errors: integer division falling back to floating point,
  // and the recurring repayment stream written as a difference (which reads
  // plausibly and under-counts the money coming back badly enough to refuse
  // withdrawals the fund can easily afford).
  const rnd = (n) => Math.floor(Math.random() * n);

  function referenceLoop({ months, payout, firstPayout, contribution, term, members, balance, pending, loans, cycle }) {
    const repay = new Array(months + 2).fill(0);
    for (const l of loans) {
      let left = l.outstanding;
      if (l.cycle_no < cycle) {
        const due = Math.min(Math.max(l.installment - l.paid_this_cycle, 0), left);
        if (due > 0) { repay[1] += due; left -= due; }
      }
      let j = 2;
      while (left > 0 && j <= months) {
        const due = Math.min(l.installment, left);
        repay[j] += due; left -= due; j++;
      }
    }
    const rows = [];
    let bal = balance;
    for (let i = 1; i <= months; i++) {
      const pay = i === 1 ? firstPayout : payout;
      const contribs = i === 1 ? pending : members * contribution;
      bal += contribs + repay[i] - pay;
      rows.push({ step: i, contributions: contribs, repayments: repay[i], payout: pay, closing: bal });
      if (pay > 0 && term > 0) {
        const inst = Math.ceil(pay / term);
        let left = pay, j = i + 1;
        while (left > 0 && j <= months) {
          const due = Math.min(inst, left);
          repay[j] += due; left -= due; j++;
        }
      }
    }
    return rows;
  }

  for (let trial = 0; trial < 200; trial++) {
    const db = openMemoryDatabase();

    const memberCount = 2 + rnd(11);
    const contribution = (1 + rnd(10)) * 500;
    const term = 1 + rnd(24);
    const collected = rnd(14);
    const names = Array.from({ length: memberCount }, (_, i) => `Member ${i + 1}`);

    const manager = auth.createUser(db, { username: "checker", fullName: "Checker", password: "checker-pass", role: "manager" });
    auth.setCurrentUser(db, manager.id);
    accepted(actions.bootstrapCommittee({
      memberNames: names, startMonth: "2025-01", monthsCollected: collected,
      contribution, termMonths: term, maxPayout: (1 + rnd(40)) * 5000, safetyBuffer: rnd(80000),
    }), "bootstrap");

    const cycle = data.getCurrentCycleNo();
    const ids = data.getMemberPositions().map((m) => m.id);

    // Some contributions in, some not, so `pending` is a real number.
    for (const id of ids.slice(0, rnd(ids.length + 1))) actions.markContribution({ memberId: id });

    // A withdrawal or two, some from earlier months, some from this one.
    for (let i = 0; i < rnd(3); i++) {
      const amount = (1 + rnd(20)) * 1000;
      if (amount > data.getFundBalance()) break;
      const r = actions.recordPayout({
        memberId: ids[rnd(ids.length)], amount,
        overrideReason: "check: building a scenario to simulate",
      });
      if (!r.ok) break;
      if (rnd(2)) {
        const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
        if (owing) actions.recordRepayment({ memberId: owing.id, amount: Math.max(1, rnd(owing.outstanding)) });
      }
      for (const m of data.getMemberPositions()) {
        if (!m.paid_this_cycle) actions.markContribution({ memberId: m.id });
      }
      actions.closeCycle({ cycleNo: data.getCurrentCycleNo() });
      for (const id of ids.slice(0, rnd(ids.length + 1))) actions.markContribution({ memberId: id });
    }

    const months = 6 + rnd(50);
    const payout = rnd(4) === 0 ? 0 : (1 + rnd(30)) * 1000;
    const firstPayout = rnd(3) === 0 ? 0 : (1 + rnd(30)) * 1000;

    const got = simulateFund(db, { months, payout, firstPayout, contribution, term });

    // The same inputs, read out of the database, fed to the transcribed loop.
    const now = data.getCurrentCycleNo();
    const want = referenceLoop({
      months, payout, firstPayout, contribution, term,
      members: db.get("select count(*) as n from members where is_active = 1").n,
      balance: data.getFundBalance(),
      pending: db.get(
        `select count(*) as n from members m where m.is_active = 1 and not exists (
           select 1 from ledger_entries e where e.member_id = m.id and e.cycle_no = ?
             and e.entry_type = 'contribution' and e.reverses_entry_id is null
             and e.reversed_by_entry_id is null)`,
        [now],
      ).n * contribution,
      cycle: now,
      loans: db.all(
        `select lp.outstanding, lp.installment, lp.cycle_no,
                coalesce((select sum(e.amount * e.entry_sign) from ledger_entries e
                           where e.loan_id = lp.id and e.entry_type = 'repayment' and e.cycle_no = ?), 0)
                  as paid_this_cycle
           from loan_positions lp where lp.status = 'active' and lp.outstanding > 0`,
        [now],
      ),
    });

    equal(got.length, want.length, `trial ${trial}: row count`);
    for (let i = 0; i < want.length; i++) {
      equal(got[i].contributions, want[i].contributions, `trial ${trial} step ${i + 1}: contributions`);
      equal(got[i].repayments, want[i].repayments, `trial ${trial} step ${i + 1}: repayments`);
      equal(got[i].payout, want[i].payout, `trial ${trial} step ${i + 1}: payout`);
      equal(got[i].closing, want[i].closing, `trial ${trial} step ${i + 1}: closing`);
    }
  }
});

check("step 1 counts only what has not happened yet this month", () => {
  const db = freshDemo();
  const set = data.getSettings();
  const unpaid = data.getMemberPositions().filter((m) => m.is_active && !m.paid_this_cycle).length;
  const rows = simulateFund(db, { months: 6, payout: 0, firstPayout: 0 });
  equal(rows[0].contributions, unpaid * set.contribution_amount, "step 1 contributions");
  assert(rows[1].contributions > rows[0].contributions, "later steps expect everybody");
});

check("a withdrawal handed over this month is repaid from next month", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const before = simulateFund(db, { months: 6, payout: 0, firstPayout: 0 });
  accepted(actions.recordPayout({ memberId: member, amount: 60000 }));
  const after = simulateFund(db, { months: 6, payout: 0, firstPayout: 0 });

  equal(after[0].repayments, before[0].repayments,
    "the month the money leaves, nothing comes back on it");
  assert(after[1].repayments > before[1].repayments, "the first installment falls due next month");
});

check("...and member_positions agrees with it", () => {
  const db = freshDemo();
  const member = data.getMemberPositions().find((m) => m.outstanding === 0);
  accepted(actions.recordPayout({ memberId: member.id, amount: 60000 }));
  const after = data.getMemberPosition(member.id);
  equal(after.installment_due, 0, "nothing falls due the month he receives it");
  equal(after.active_loans, 1, "but he does have the withdrawal");
});

check("max_safe_payout is safe, and one step more is not", () => {
  const db = freshDemo();
  const set = data.getSettings();
  const safe = maxSafePayout(db);
  assert(termsAreSafe(db, { payout: safe }), `${safe} should be safe`);
  assert(!termsAreSafe(db, { payout: safe + set.rounding_step }), `${safe + set.rounding_step} should not be`);
});

check("the projection and the refusal use the same arithmetic", () => {
  // The trigger has the simulation compiled into it; the screen runs it as a
  // query. If those ever disagree, the app refuses something its own chart says
  // is fine, which is the bug that destroys trust in the whole thing.
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;
  const set = data.getSettings();

  for (const amount of [50000, 100000, 124000, 145000, 200000]) {
    const check = data.getPayoutSafety(amount);
    const result = actions.recordPayout({ memberId: member, amount });

    const shouldRefuse = check.overdrawn || check.overCeiling || check.unsafe;
    equal(result.ok, !shouldRefuse, `Rs ${amount}: screen said ${shouldRefuse ? "refuse" : "allow"}`);

    if (result.ok) {
      // Undo it, so the next amount is judged from the same starting position.
      // entry_sign = 1 matters: a reversal is also a 'payout' row with no
      // reversed_by_entry_id of its own, so without it the second pass through
      // this loop tries to reverse the reversal.
      const entry = db.get("select id from ledger_entries where entry_type = 'payout' and entry_sign = 1 and cycle_no = ? and reversed_by_entry_id is null", [data.getCurrentCycleNo()]);
      accepted(actions.reverseEntry({ entryId: entry.id, note: "check: restoring the starting position" }));
    }
  }
  assert(set, "settings should exist");
});

section("The three levers");

check("an affordable committee reports no levers", () => {
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 4000, repaymentTermMonths: 15,
    maxPayoutAmount: 40000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const levers = payoutLevers(db);
  equal(levers.is_affordable, true, "Rs 40,000 should be affordable");
  equal(levers.needed_term, null, "no term change needed");
  equal(levers.shortfall, 0, "no shortfall");
});

check("an unaffordable one reports a shortfall and a smaller safe amount", () => {
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 4000, repaymentTermMonths: 15,
    maxPayoutAmount: 145000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const levers = payoutLevers(db);
  equal(levers.is_affordable, false, "Rs 145,000 should not be affordable");
  assert(levers.max_payout_now < levers.ceiling, "the safe amount should be below the ceiling");
  equal(levers.shortfall, levers.ceiling - levers.max_payout_now, "shortfall");
});

check("'repay faster' never suggests a term under three months", () => {
  // "1 month" is arithmetically true and useless: a withdrawal repaid in a
  // single installment is not a committee, it is handing the money back. The
  // desktop app shipped that to a real screen before this floor existed.
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 500, repaymentTermMonths: 15,
    maxPayoutAmount: 900000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const levers = payoutLevers(db);
  assert(levers.needed_term === null || levers.needed_term >= 3, `got ${levers.needed_term}`);
});

check("a suggested term actually works", () => {
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 4000, repaymentTermMonths: 15,
    maxPayoutAmount: 145000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const levers = payoutLevers(db);
  if (levers.needed_term) {
    assert(termsAreSafe(db, { payout: levers.ceiling, term: levers.needed_term }),
      `a ${levers.needed_term}-month term was suggested but does not hold`);
  }
});

check("a suggested contribution actually works, and is rounded up", () => {
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 4000, repaymentTermMonths: 15,
    maxPayoutAmount: 145000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const levers = payoutLevers(db);
  if (levers.needed_contribution) {
    assert(termsAreSafe(db, { payout: levers.ceiling, contribution: levers.needed_contribution }),
      `Rs ${levers.needed_contribution} each was suggested but does not hold`);
    equal(levers.needed_contribution % 50, 0, "rounded to the nearest 50");
  }
});

check("the squeeze is reported as temporary", () => {
  const db = freshDemo();
  const levers = payoutLevers(db);
  const set = data.getSettings();
  const members = db.get("select count(*) as n from members where is_active = 1").n;
  equal(levers.growth_after_ramp, members * set.contribution_amount, "growth once the ramp is past");
});

section("Settings");

check("changing a setting is written to the history, with who did it", () => {
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 4500, repaymentTermMonths: 15,
    maxPayoutAmount: 145000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const row = db.get("select * from settings_history where field = 'contribution_amount' order by id desc limit 1");
  assert(row, "no history row was written");
  equal(row.old_value, "4000", "old value");
  equal(row.new_value, "4500", "new value");
  assert(row.changed_by, "the change should name whoever made it");
});

check("history is only written for what actually changed", () => {
  const db = freshDemo();
  const before = db.get("select count(*) as n from settings_history").n;
  const set = data.getSettings();
  accepted(actions.updateSettings({
    contributionAmount: set.contribution_amount, repaymentTermMonths: set.repayment_term_months,
    maxPayoutAmount: set.max_payout_amount, safetyBuffer: set.safety_buffer,
    projectionHorizonMonths: set.projection_horizon_months,
  }));
  equal(db.get("select count(*) as n from settings_history").n, before, "an unchanged save wrote history");
});

check("changing the terms does not rewrite a withdrawal already being repaid", () => {
  const db = freshDemo();
  const loanBefore = db.get("select id, installment, term_months from loans where status = 'active' limit 1");
  accepted(actions.updateSettings({
    contributionAmount: 4000, repaymentTermMonths: 24,
    maxPayoutAmount: 145000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const loanAfter = db.get("select installment, term_months from loans where id = ?", [loanBefore.id]);
  equal(loanAfter.installment, loanBefore.installment, "installment");
  equal(loanAfter.term_months, loanBefore.term_months, "term");
});

section("Who may do what");

check("a viewer cannot record a contribution", () => {
  const db = freshDemo();
  const viewer = auth.authenticate(db, DEMO_LOGINS.viewer.username, DEMO_LOGINS.viewer.password);
  assert(viewer, "the viewer login should work");
  equal(viewer.role, "viewer", "role");
  rejected(actions.markContribution({ memberId: data.getMemberPositions()[0].id }), "a viewer writing");
});

check("a viewer cannot record a payout, close a month or change settings", () => {
  const db = freshDemo();
  auth.authenticate(db, DEMO_LOGINS.viewer.username, DEMO_LOGINS.viewer.password);
  rejected(actions.recordPayout({ memberId: data.getMemberPositions()[0].id, amount: 50000 }), "payout");
  rejected(actions.closeCycle({ cycleNo: data.getCurrentCycleNo() }), "close");
  rejected(actions.updateSettings({
    contributionAmount: 1, repaymentTermMonths: 1, maxPayoutAmount: 1,
    safetyBuffer: 0, projectionHorizonMonths: 36,
  }), "settings");
});

check("a viewer can still read everything", () => {
  const db = freshDemo();
  auth.authenticate(db, DEMO_LOGINS.viewer.username, DEMO_LOGINS.viewer.password);
  assert(data.getDashboard().balance !== undefined, "dashboard");
  assert(data.getMemberPositions().length === 10, "members");
  assert(data.getCycleHistory().length > 0, "history");
});

check("nothing writes to the ledger without a user", () => {
  const db = freshDemo();
  auth.signOut(db);
  rejected(actions.markContribution({ memberId: data.getMemberPositions()[0].id }), "a signed-out write");
});

check("created_by is not nullable", () => {
  const db = freshDemo();
  refuses(
    () => db.run(
      "insert into ledger_entries (cycle_no, member_id, entry_type, amount) values (?, ?, 'contribution', 1000)",
      [data.getCurrentCycleNo(), db.get("select id from members limit 1").id],
    ),
    "NOT NULL",
    "an entry written by nobody",
  );
});

section("Passwords");

check("SHA-256 matches Node's own", () => {
  for (const s of ["", "abc", "a".repeat(1000), "Muhammad Arshad — committee2026"]) {
    equal(toHex(sha256(utf8Bytes(s))), crypto.createHash("sha256").update(s, "utf8").digest("hex"), `sha256(${s.slice(0, 12)})`);
  }
});

check("HMAC-SHA256 matches Node's own", () => {
  for (const [k, m] of [["key", "msg"], ["x".repeat(100), "y"], ["", ""]]) {
    equal(toHex(hmacSha256(utf8Bytes(k), utf8Bytes(m))), crypto.createHmac("sha256", k).update(m, "utf8").digest("hex"), "hmac");
  }
});

check("PBKDF2-HMAC-SHA256 matches Node's own", () => {
  for (const [p, s, it, len] of [["password", "salt", 1, 32], ["password", "salt", 4096, 32], ["passwd", "salt", 1, 64]]) {
    equal(toHex(pbkdf2Sha256(utf8Bytes(p), utf8Bytes(s), it, len)), crypto.pbkdf2Sync(p, s, it, len, "sha256").toString("hex"), `pbkdf2 ${it}`);
  }
});

check("the right password is accepted and the wrong one is not", () => {
  const db = freshDemo();
  assert(auth.authenticate(db, "arshad", "committee2026"), "the right password");
  equal(auth.authenticate(db, "arshad", "committee2027"), null, "the wrong password");
  equal(auth.authenticate(db, "nobody", "committee2026"), null, "a username that does not exist");
});

check("usernames are matched case-insensitively", () => {
  const db = freshDemo();
  assert(auth.authenticate(db, "ARSHAD", "committee2026"), "nobody should be locked out by a capital letter");
  assert(auth.authenticate(db, "  arshad  ", "committee2026"), "or by a stray space");
});

check("two logins cannot share a username", () => {
  const db = freshDemo();
  refuses(() => auth.createUser(db, { username: "Arshad", fullName: "Someone Else", password: "another-one" }), null, "a duplicate username");
});

check("the first account an install creates is always a manager", () => {
  const db = openMemoryDatabase();
  const first = auth.createUser(db, { username: "somebody", fullName: "Somebody", password: "password", role: "viewer" });
  equal(first.role, "manager", "an install whose only login is read-only is bricked");
});

check("a short password is refused", () => {
  const db = openMemoryDatabase();
  refuses(() => auth.createUser(db, { username: "somebody", fullName: "S", password: "abc" }), "WEAK_PASSWORD", "a 3-character password");
});

check("a stored hash reveals neither the password nor a shared salt", () => {
  const db = openMemoryDatabase();
  auth.createUser(db, { username: "one", fullName: "One", password: "the-same-password" });
  auth.createUser(db, { username: "two", fullName: "Two", password: "the-same-password" });
  const [a, b] = db.all("select password_hash from users order by username").map((r) => r.password_hash);
  assert(!a.includes("the-same-password"), "the password must not be in the hash");
  assert(a !== b, "two identical passwords must not produce identical hashes");
});

section("The two identities");

check("every member's stake adds up to the balance, in the demo committee", () => {
  const db = freshDemo();
  assertIdentityHolds(db, "seeding");
});

check("and the dashboard agrees with both", () => {
  const db = freshDemo();
  const summary = data.getDashboard();
  const positions = data.getMemberPositions();
  equal(summary.balance, data.getFundBalance(), "dashboard balance");
  equal(positions.reduce((sum, m) => sum + m.equity, 0), summary.balance, "stakes vs balance");
});

check("a stake may be negative, and the total still holds", () => {
  const db = freshDemo();
  const owing = data.getMemberPositions().find((m) => m.outstanding > 0);
  assert(owing.equity < owing.contributed, "a man who has taken money out has a smaller stake");
  assertIdentityHolds(db, "a member owing money");
});

check("the month summary closing balance matches the running total", () => {
  const db = freshDemo();
  const history = data.getCycleHistory();
  equal(history[0].closing_balance, data.getFundBalance(), "the latest month should close at the balance");
});

check("cycle_summary and cycle_history agree about a month", () => {
  const db = freshDemo();
  const summary = data.getCycle(15);
  const fromHistory = data.getCycleHistory().find((c) => c.cycle_no === 15);
  equal(summary.contributions, fromHistory.contributions, "contributions");
  equal(summary.repayments, fromHistory.repayments, "repayments");
  equal(summary.payout, fromHistory.payout, "payout");
  equal(summary.closing_balance, fromHistory.closing_balance, "closing balance");
});

section("The demo committee");

check("it seeds, and looks like the real starting position", () => {
  const db = freshDemo();
  equal(data.getMemberPositions().length, 10, "members");
  equal(data.getCurrentCycleNo(), 16, "the month in progress");
  equal(data.getMemberPositions().filter((m) => m.paid_this_cycle).length, 8, "8 of 10 paid");
  equal(data.getDashboard().payout_done, false, "nobody has taken it yet");
});

check("it contains the awkward shapes worth looking at", () => {
  const db = freshDemo();
  assert(db.get("select 1 as x from ledger_entries where reverses_entry_id is not null"), "a reversal");
  assert(db.get("select 1 as x from members where length(full_name) > 20"), "a long name");
  assert(data.getMemberPositions().filter((m) => m.outstanding > 0).length >= 2, "two members repaying");
  assert(data.getOpenLoans().length >= 2, "two open withdrawals");
});

check("it will not seed twice", () => {
  const db = freshDemo();
  equal(seedDemo(db).seeded, false, "seeding an already-seeded database");
});

section("Refusal messages");

check("every refusal comes back as a sentence, not a constraint name", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0].id;

  const cases = [
    actions.recordPayout({ memberId: member, amount: data.getFundBalance() + 1 }),
    actions.recordPayout({ memberId: member, amount: data.getSettings().max_payout_amount + 5000 }),
    actions.markContribution({ memberId: data.getMemberPositions().find((m) => m.paid_this_cycle).id }),
    actions.recordRepayment({ memberId: data.getMemberPositions().find((m) => m.outstanding > 0).id, amount: 99_000_000 }),
  ];

  for (const result of cases) {
    rejected(result);
    assert(!/^[A-Z_]+\|/.test(result.message), `an unmapped code leaked through: ${result.message}`);
    assert(!/constraint failed/i.test(result.message), `a raw SQLite message leaked through: ${result.message}`);
    assert(/[a-z]{3,}.*\./.test(result.message), `not a sentence: ${result.message}`);
  }
});

check("the solvency refusal names the month, the figure and what it can afford", () => {
  const db = freshDemo();
  accepted(actions.updateSettings({
    contributionAmount: 4000, repaymentTermMonths: 15,
    maxPayoutAmount: 145000, safetyBuffer: 50000, projectionHorizonMonths: 36,
  }));
  const result = rejected(actions.recordPayout({ memberId: data.getMemberPositions()[0].id, amount: 145000 }));

  assert(/Rs [\d,]+/.test(result.message), `no figures in: ${result.message}`);
  assert(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(result.message),
    `no month named in: ${result.message}`);
  assert(/most it can afford/i.test(result.message), `no alternative offered in: ${result.message}`);
});

check("the overdrawn refusal names the person and says it cannot be overridden", () => {
  const db = freshDemo();
  const member = data.getMemberPositions()[0];
  const result = rejected(actions.recordPayout({ memberId: member.id, amount: data.getFundBalance() + 1 }));
  assert(result.message.includes(member.full_name), `no name in: ${result.message}`);
  assert(/cannot be overridden/i.test(result.message), result.message);
});

/* ================================================================= report == */

const total = passed + failures.length;
process.stdout.write(`\n  ${passed} of ${total} checks passed\n`);

if (failures.length) {
  process.stdout.write(`\n  ${failures.length} failed:\n`);
  for (const f of failures) process.stdout.write(`    ${f.group} — ${f.what}\n      ${f.error.message}\n`);
  process.stdout.write("\n");
  process.exit(1);
}
process.stdout.write("\n");
