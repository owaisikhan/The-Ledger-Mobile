/**
 * 004  The ledger, and the withdrawals it creates.
 *
 * Every rupee that moves is one row in one table. Contributions, payouts,
 * repayments and corrections are the same shape, which is what lets thirteen
 * months of history, a flexible over-payment and a reduced withdrawal all be
 * the same mechanism instead of three special cases.
 *
 * Two identities fall straight out of it, and the whole app is built on them:
 *
 *     bank balance    = sum(fund_delta) over every row
 *     member's stake  = sum(fund_delta) over that member's rows
 *                     = what he has put in, less what he still owes
 *
 * So the members' stakes always add up to exactly the money in the account.
 * That is the figure divided up if the committee is ever wound up, and it
 * cannot drift, because it is not stored anywhere -- it is one sum read two
 * ways. `check:sql` asserts it after every operation it performs.
 *
 * A stake can be negative: a man who has taken Rs 124,000 out and put Rs 64,000
 * in has a stake of −Rs 31,733 until he repays.
 *
 * ## created_by is NOT NULL on purpose
 *
 * The desktop app defaults it from a Postgres session variable. SQLite cannot:
 * a column DEFAULT may not contain a subquery, and a trigger cannot assign to
 * NEW. The alternative -- an AFTER INSERT trigger stamping it -- would need the
 * append-only guard below to permit an UPDATE, which is too high a price for a
 * convenience.
 *
 * So the write layer passes it, and NOT NULL plus the foreign key is what makes
 * that a rule rather than a habit. A ledger row written by nobody is a bug, and
 * this is the database refusing to store one.
 */

import { UUID_DEFAULT, NOW } from "./001_identity.js";

export const id = "004_ledger_and_loans";

export const sql = `
create table loans (
  id          text    primary key default (${UUID_DEFAULT}),
  member_id   text    not null references members (id),
  cycle_no    integer not null references cycles (cycle_no),

  -- Recorded as issued. A later change to the settings does not rewrite a
  -- withdrawal somebody is already halfway through repaying.
  principal   integer not null check (principal > 0 and principal = cast(principal as integer)),
  term_months integer not null check (term_months between 1 and 120),

  -- Rounded UP where it is set: Rs 145,000 over 15 months is 9,666.67, so
  -- 9,667. Rounding down would leave a few rupees outstanding after the final
  -- payment, and a withdrawal that will not close is worse than a last
  -- installment a few rupees short. The last payment is always
  -- min(installment, outstanding), so it absorbs the difference by itself.
  installment integer not null check (installment > 0 and installment = cast(installment as integer)),

  status      text    not null default 'active' check (status in ('active', 'settled', 'void')),
  opened_at   text    not null default (${NOW}),
  settled_at  text,
  note        text
);

create index loans_member_idx on loans (member_id, status);
create index loans_cycle_idx  on loans (cycle_no);

create table ledger_entries (
  id         text    primary key default (${UUID_DEFAULT}),
  cycle_no   integer not null references cycles (cycle_no),
  member_id  text    not null references members (id),
  loan_id    text    references loans (id),

  entry_type text not null
             check (entry_type in ('contribution', 'payout', 'repayment', 'adjustment')),

  -- Always positive. Which way the money went is the entry_type's job, not the
  -- sign's -- a negative "contribution" would be unreadable on a statement,
  -- which is where these rows are finally checked by ten people.
  amount     integer not null check (amount > 0 and amount = cast(amount as integer)),

  -- +1 for a real entry, -1 for the entry that cancels one. A correction is a
  -- new row, never an edit: the ledger is append-only, so the mistake and its
  -- reversal both stay visible and the two net to nothing.
  entry_sign integer not null default 1 check (entry_sign in (-1, 1)),

  -- Signed from the fund's point of view. Everything the app reports -- the
  -- balance, a member's stake, the monthly summary -- is a sum of this one
  -- column, which is why no two screens can disagree about a total.
  fund_delta integer generated always as (
               amount * entry_sign * (case when entry_type = 'payout' then -1 else 1 end)
             ) stored,

  entry_date text not null default (date('now')),
  note       text,

  -- Set only when the manager knowingly pushed past a solvency refusal. It is
  -- kept on the row forever and reprinted in the monthly summary, so an
  -- override is a decision on the record rather than a thing that happened.
  override_reason      text,

  reverses_entry_id    text unique references ledger_entries (id),
  reversed_by_entry_id text unique references ledger_entries (id),

  created_by text not null references users (id),
  created_at text not null default (${NOW}),

  constraint ledger_reversal_sign check (
    (reverses_entry_id is null     and entry_sign =  1) or
    (reverses_entry_id is not null and entry_sign = -1)
  ),
  constraint ledger_loan_required check (
    case entry_type
      when 'contribution' then loan_id is null
      when 'adjustment'   then 1
      else loan_id is not null      -- payout and repayment always belong to a withdrawal
    end
  )
);

create index ledger_member_idx on ledger_entries (member_id, cycle_no);
create index ledger_cycle_idx  on ledger_entries (cycle_no, entry_type);
create index ledger_loan_idx   on ledger_entries (loan_id) where loan_id is not null;

-- One person gets the committee each month. That is the whole idea of it.
--
-- Both halves of a reversed pair stay in the table and cancel out in every sum,
-- so nothing has to remember to filter them. These partial indexes exist for
-- the uniqueness rules, not for the arithmetic.
create unique index ledger_one_payout_per_cycle
  on ledger_entries (cycle_no)
  where entry_type = 'payout'
    and reverses_entry_id is null
    and reversed_by_entry_id is null;

-- One contribution per member per month. A second one is a typo, or it is a
-- repayment filed as a contribution -- either way, ask.
create unique index ledger_one_contribution_per_member_per_cycle
  on ledger_entries (cycle_no, member_id)
  where entry_type = 'contribution'
    and reverses_entry_id is null
    and reversed_by_entry_id is null;

/*
 * Where each withdrawal stands.
 *
 * Paid-out and repaid are both read as sums of the ledger rather than kept as
 * columns, so reversing an entry corrects the withdrawal automatically and
 * there is no second number that can go stale.
 */
create view loan_positions as
select
  l.id,
  l.member_id,
  l.cycle_no,
  l.principal,
  l.term_months,
  l.installment,
  l.status,
  l.opened_at,
  l.settled_at,
  coalesce(p.paid_out, 0)                            as paid_out,
  coalesce(r.repaid,   0)                            as repaid,
  coalesce(p.paid_out, 0) - coalesce(r.repaid, 0)    as outstanding,
  -- What falls due next month: the installment, or whatever is left of it.
  max(min(l.installment, coalesce(p.paid_out, 0) - coalesce(r.repaid, 0)), 0)
                                                     as next_installment,
  -- Months left at the standing installment. This is the number that shrinks
  -- when somebody pays extra.
  case when l.installment > 0
       then cast((max(coalesce(p.paid_out, 0) - coalesce(r.repaid, 0), 0) + l.installment - 1)
                 / l.installment as integer)
       else 0 end                                    as months_remaining
from loans l
left join (
  select loan_id, sum(amount * entry_sign) as paid_out
    from ledger_entries where entry_type = 'payout' group by loan_id
) p on p.loan_id = l.id
left join (
  select loan_id, sum(amount * entry_sign) as repaid
    from ledger_entries where entry_type = 'repayment' group by loan_id
) r on r.loan_id = l.id;
`;
