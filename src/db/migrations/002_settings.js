/**
 * 002  The committee's own rules, as data.
 *
 * Every one of these is something the members can vote to change: the monthly
 * contribution, the repayment term, the ceiling on a withdrawal, the cushion
 * the fund refuses to dip below. They are settings, not constants in code.
 *
 * Historical rows are NOT re-interpreted when a setting changes. A contribution
 * records the amount actually paid; a withdrawal records the term and
 * installment it was issued under. Changing a setting therefore only affects
 * what happens next, which is the only behaviour anyone would expect from a
 * ledger.
 *
 * ## Whole rupees, and why the column type carries it
 *
 * The desktop app reached this the long way round: `numeric(14,2)` everywhere,
 * then migration 012 rounding every stored figure and adding constraints to
 * hold it there. The reasoning is worth keeping. Nobody in this committee hands
 * over 67 paisa, and the obvious fix -- rounding when printing -- is the wrong
 * one, because ten rows each rounded to the rupee do not add up to the rounded
 * total, in an app whose entire job is figures that add up.
 *
 * So the rounding happens at the source, and here that is the column type
 * itself. `integer` is not enough on its own: SQLite's type affinity is a
 * suggestion, and it stores 8266.67 quite happily as a REAL in an INTEGER
 * column. The `= cast(x as integer)` check is what actually holds the line.
 */

import { NOW } from "./001_identity.js";

export const id = "002_settings";

const FIELDS = [
  "contribution_amount",
  "repayment_term_months",
  "max_payout_amount",
  "safety_buffer",
  "projection_horizon_months",
  "rounding_step",
  "started_on",
];

// Postgres does this by looping over an array of column names inside one
// trigger function. SQLite has no loop, so it is one trigger per field --
// generated from the same list, which is the point of migrations being modules
// rather than .sql files.
const historyTriggers = FIELDS.map(
  (field) => `
create trigger settings_history_${field} after update of ${field} on committee_settings
when old.${field} is not new.${field}
begin
  insert into settings_history (changed_by, field, old_value, new_value)
  values (
    (select current_user_id from app_session),
    '${field}',
    cast(old.${field} as text),
    cast(new.${field} as text)
  );
end;`,
).join("\n");

export const sql = `
create table committee_settings (
  id                        integer primary key check (id = 1),

  contribution_amount       integer not null
                            check (contribution_amount > 0
                                   and contribution_amount = cast(contribution_amount as integer)),

  repayment_term_months     integer not null
                            check (repayment_term_months between 1 and 120),

  max_payout_amount         integer not null
                            check (max_payout_amount > 0
                                   and max_payout_amount = cast(max_payout_amount as integer)),

  -- The fund refuses to fall below this. It is what turns "don't default" from
  -- a hope into a rule the database can actually enforce.
  safety_buffer             integer not null default 50000
                            check (safety_buffer >= 0
                                   and safety_buffer = cast(safety_buffer as integer)),

  -- How far ahead the solvency check looks before allowing a withdrawal.
  projection_horizon_months integer not null default 36
                            check (projection_horizon_months between 6 and 240),

  -- Suggested amounts are rounded down to a multiple of this, because nobody
  -- hands over Rs 124,733.
  rounding_step             integer not null default 500 check (rounding_step > 0),

  started_on                text    not null check (started_on like '____-__-__'),
  updated_at                text    not null default (${NOW})
);

-- Money settings are the kind of thing that gets changed at 11pm and then
-- argued about in the morning. Keep the argument short.
create table settings_history (
  id          integer primary key autoincrement,
  changed_at  text not null default (${NOW}),
  changed_by  text references users (id),
  field       text not null,
  old_value   text,
  new_value   text
);
${historyTriggers}

-- Self-limiting by its WHEN clause, so it is correct even if a future release
-- turns SQLite's recursive_triggers on.
create trigger settings_touch after update on committee_settings
when new.updated_at is old.updated_at
begin
  update committee_settings set updated_at = ${NOW} where id = 1;
end;
`;
