/**
 * 005  The rules the database will not be talked out of.
 *
 * Everything in this file could have been written as a check in `actions.js`.
 * None of it is, and the reason is worth stating once: an application check is
 * a courtesy. A second screen, a restored backup, a future refactor or anything
 * that opens the file directly walks straight past it. These are money rules
 * for ten people's savings, so they live where nothing can go around them.
 *
 * ## About the message format
 *
 * Postgres can build a refusal out of the figures involved -- "Iqbal owes only
 * Rs 8,266 on this committee withdrawal". SQLite cannot: `RAISE(ABORT, ...)`
 * takes a string literal and nothing else, so no trigger here can name a person
 * or a number.
 *
 * Rather than give up the sentence, every refusal is raised as
 *
 *     CODE|A sentence that reads properly with no figures in it.
 *
 * `src/db/refusals.js` splits on the first bar, and where a code has figures
 * worth naming it re-queries them and rebuilds the fuller sentence -- the same
 * one the desktop app shows. If that layer is ever bypassed, what surfaces is
 * still a sentence rather than a constraint name.
 *
 * The rule itself never moves. Only the wording is assembled outside.
 */

import { NOW } from "./001_identity.js";

export const id = "005_rules";

// The columns that must not move while an entry is being stamped as reversed.
const FROZEN = [
  "id", "cycle_no", "member_id", "loan_id", "entry_type",
  "amount", "entry_sign", "entry_date", "reverses_entry_id",
];

const frozenChanged = FROZEN.map((c) => `new.${c} is not old.${c}`).join("\n     or ");

export const sql = `
/* ---------------------------------------------------------- append-only -- */

/*
 * The ledger cannot be edited or deleted. A mistake is corrected by writing the
 * opposite entry, which leaves both rows visible.
 *
 * The single exception is stamping an entry as reversed, and only from null --
 * so a row can be cancelled once and never quietly re-cancelled or
 * un-cancelled.
 */
create trigger ledger_no_delete before delete on ledger_entries
begin
  select raise(ABORT, 'LEDGER_NO_DELETE|Ledger entries are never deleted. Reverse the entry instead — the original stays on the record.');
end;

create trigger ledger_no_edit before update on ledger_entries
when not (new.reversed_by_entry_id is not null and old.reversed_by_entry_id is null)
begin
  select raise(ABORT, 'LEDGER_NO_EDIT|Ledger entries are never edited. Reverse this entry and record the right one.');
end;

create trigger ledger_reversal_stamp_only before update on ledger_entries
when new.reversed_by_entry_id is not null
 and old.reversed_by_entry_id is null
 and (${frozenChanged})
begin
  select raise(ABORT, 'LEDGER_STAMP_ONLY|A ledger entry cannot be changed while it is being reversed.');
end;

/* ------------------------------------------- what may be posted, and where -- */

create trigger ledger_month_is_closed before insert on ledger_entries
when (select status from cycles where cycle_no = new.cycle_no) = 'closed'
begin
  select raise(ABORT, 'MONTH_CLOSED|That committee month is closed. Reopen it first if this payment really belongs to it.');
end;

-- A reversal against somebody who has left is still allowed: correcting his
-- history is exactly what a departed member's rows may still need.
create trigger ledger_member_has_left before insert on ledger_entries
when new.entry_sign = 1
 and (select is_active from members where id = new.member_id) = 0
begin
  select raise(ABORT, 'MEMBER_LEFT|That member has left the committee, so nothing new can be recorded against him.');
end;

/* ---- a reversal must match the entry it cancels, or it is not a reversal -- */

create trigger ledger_reversal_target_missing before insert on ledger_entries
when new.reverses_entry_id is not null
 and not exists (select 1 from ledger_entries where id = new.reverses_entry_id)
begin
  select raise(ABORT, 'REVERSAL_TARGET_MISSING|The entry being reversed no longer exists.');
end;

create trigger ledger_reversal_already_done before insert on ledger_entries
when new.reverses_entry_id is not null
 and (select reversed_by_entry_id from ledger_entries where id = new.reverses_entry_id) is not null
begin
  select raise(ABORT, 'ALREADY_REVERSED|That entry has already been reversed.');
end;

create trigger ledger_reversal_of_reversal before insert on ledger_entries
when new.reverses_entry_id is not null
 and (select entry_sign from ledger_entries where id = new.reverses_entry_id) = -1
begin
  select raise(ABORT, 'REVERSAL_OF_REVERSAL|A reversal cannot itself be reversed. Record the entry again instead.');
end;

create trigger ledger_reversal_must_match before insert on ledger_entries
when new.reverses_entry_id is not null
 and exists (
   select 1 from ledger_entries o
    where o.id = new.reverses_entry_id
      and (o.entry_type is not new.entry_type
        or o.amount     is not new.amount
        or o.member_id  is not new.member_id
        or o.loan_id    is not new.loan_id)
 )
begin
  select raise(ABORT, 'REVERSAL_MISMATCH|A reversal must be for the same person, type and amount as the entry it cancels.');
end;

/* --------------------------------------------------------- repayments -- */

create trigger ledger_repayment_needs_loan before insert on ledger_entries
when new.entry_type = 'repayment'
 and new.reverses_entry_id is null
 and not exists (select 1 from loan_positions where id = new.loan_id)
begin
  select raise(ABORT, 'LOAN_MISSING|That committee withdrawal could not be found.');
end;

create trigger ledger_repayment_wrong_member before insert on ledger_entries
when new.entry_type = 'repayment'
 and new.reverses_entry_id is null
 and (select member_id from loan_positions where id = new.loan_id) is not new.member_id
begin
  select raise(ABORT, 'REPAYMENT_WRONG_MEMBER|That withdrawal belongs to somebody else. A repayment can only go against the withdrawer''s own committee.');
end;

/*
 * A repayment cannot exceed what is owed. Anything more is money the committee
 * has no claim on, and it would push the member's stake above what he actually
 * has in the fund.
 */
create trigger ledger_repayment_over_outstanding before insert on ledger_entries
when new.entry_type = 'repayment'
 and new.reverses_entry_id is null
 and new.amount > (select outstanding from loan_positions where id = new.loan_id)
begin
  select raise(ABORT, 'REPAYMENT_TOO_MUCH|That is more than is still owed on this committee withdrawal. Enter that or less — anything more is money the committee has no claim on.');
end;

/* ------------------------------------------ keeping a withdrawal honest -- */

/*
 * After anything touches a withdrawal, restate whether it is finished. Derived
 * from the ledger, never from counting installments, so paying double for two
 * months closes it two months early with no further arithmetic anywhere.
 */
create trigger ledger_refresh_loan after insert on ledger_entries
when new.loan_id is not null
begin
  update loans
     set status = case
                    when (select paid_out    from loan_positions where id = new.loan_id) <= 0 then 'void'
                    when (select outstanding from loan_positions where id = new.loan_id) <= 0 then 'settled'
                    else 'active'
                  end,
         settled_at = case
                    when (select outstanding from loan_positions where id = new.loan_id) <= 0
                     and (select paid_out    from loan_positions where id = new.loan_id) >  0
                    then coalesce(settled_at, ${NOW})
                    else null
                  end
   where id = new.loan_id;
end;
`;
