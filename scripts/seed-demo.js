/**
 * Build the demo committee in a throwaway database and print what it comes to.
 *
 * The app seeds itself (the "Fill with example data" button on the setup
 * screen), so this is not how the demo gets onto a phone. It is here because
 * the figures in README.md and in the desktop app's own notes -- the balance
 * after thirteen months, what is actually safe to hand over -- are claims about
 * this committee, and a claim nothing recomputes is a claim that goes stale.
 *
 *   node scripts/seed-demo.js
 */
import { DatabaseSync } from "node:sqlite";

import { setDatabase } from "../src/db/handle.js";
import { applyMigrations, applyPragmas } from "../src/db/migrate.js";
import { seedDemo, DEMO_LOGINS } from "../src/db/seed-demo.js";
import * as data from "../src/db/data-service.js";
import { maxSafePayout, payoutLevers } from "../src/db/simulation.js";
import { money } from "../src/lib/format-helpers.js";
import { monthName } from "../src/lib/date-helpers.js";

const native = new DatabaseSync(":memory:");
const db = {
  native,
  exec: (sql) => native.exec(sql),
  all: (sql, params = []) => native.prepare(sql).all(...params),
  get: (sql, params = []) => native.prepare(sql).get(...params) ?? null,
  run: (sql, params = []) => native.prepare(sql).run(...params),
  transaction: (fn) => {
    native.exec("begin immediate");
    try { const r = fn(); native.exec("commit"); return r; }
    catch (e) { try { native.exec("rollback"); } catch {} throw e; }
  },
};

applyPragmas(db);
applyMigrations(db);
setDatabase(db);

const result = seedDemo(db);
const summary = data.getDashboard();
const levers = payoutLevers(db);

const line = (k, v) => process.stdout.write(`  ${k.padEnd(26)}${v}\n`);

process.stdout.write(`\n  ${result.message}\n\n`);
line("Members", summary.member_count);
line("Committee month", `${summary.cycle_no} — ${monthName(summary.period_month)}`);
line("Paid this month", `${summary.paid_count} of ${summary.member_count}`);
line("In the account", money(summary.balance));
line("Owed back", money(summary.total_outstanding));
line("Entries", db.get("select count(*) as n from ledger_entries").n);
process.stdout.write("\n");
line("Agreed each month", money(levers.ceiling));
line("Safe each month", money(maxSafePayout(db)));
line("Affordable?", levers.is_affordable ? "yes" : "no");
if (!levers.is_affordable) {
  line("  short by", money(levers.shortfall));
  line("  lowest point", `${money(levers.trough)} in ${monthName(levers.trough_month)}`);
  line("  repay faster", levers.needed_term ? `${levers.needed_term} months` : "cannot fix it alone");
  line("  contribute more", levers.needed_contribution ? money(levers.needed_contribution) : "cannot fix it alone");
  line("  grows after the ramp", `${money(levers.growth_after_ramp)} a month`);
}
process.stdout.write(`\n  Sign in as  ${DEMO_LOGINS.manager.username} / ${DEMO_LOGINS.manager.password}   (manager)\n`);
process.stdout.write(`          or  ${DEMO_LOGINS.viewer.username} / ${DEMO_LOGINS.viewer.password}      (read-only)\n\n`);
