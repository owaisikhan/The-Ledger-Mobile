/**
 * 003  The ten people, and the months they pay into.
 *
 * ## A member is not a user
 *
 * Nine of the ten will never open this app; they exist here because money moves
 * in their name. Keeping the two tables apart is what lets Arshad hand out a
 * read-only login without inventing a member, and lets a member leave without
 * deleting a login.
 *
 * ## The committee thinks in months, not dates
 *
 * "The 13th committee", "who got month 14". Money is filed against a cycle
 * number, and the calendar date on an entry is only ever a note about when it
 * physically happened. That distinction matters because contributions arrive
 * "at the end or the start of the next month" -- a payment made on the 2nd may
 * well belong to the month that just ended, and the person recording it knows
 * which, the calendar does not.
 *
 * Dates are stored as 'YYYY-MM-DD' text throughout, which is both what SQLite's
 * date functions expect and what every screen renders from. The desktop app had
 * to fight its Postgres driver to keep dates as strings (a `date` handed back
 * as a JavaScript Date shifts a month backwards for anyone east of Greenwich);
 * here that hazard simply does not arise, because there is no other type for it
 * to become.
 */

import { UUID_DEFAULT, NOW } from "./001_identity.js";

export const id = "003_members_and_cycles";

export const sql = `
create table members (
  id            text    primary key default (${UUID_DEFAULT}),
  full_name     text    not null check (length(trim(full_name)) > 0),
  phone         text,
  joined_on     text    not null default (date('now')),
  left_on       text,
  is_active     integer not null default 1 check (is_active in (0, 1)),
  display_order integer not null default 0,
  notes         text,
  created_at    text    not null default (${NOW}),

  -- A member who has left has a date; one who has not, has not. Two fields that
  -- can disagree are two fields that eventually will.
  constraint members_left_state check (
    (is_active = 1 and left_on is null) or (is_active = 0 and left_on is not null)
  ),
  constraint members_left_after_joined check (left_on is null or left_on >= joined_on)
);

create unique index members_name_idx   on members (lower(trim(full_name)));
create        index members_active_idx on members (is_active, display_order);

create table cycles (
  cycle_no     integer primary key check (cycle_no >= 1),
  period_month text    not null unique,
  status       text    not null default 'open' check (status in ('open', 'closed')),
  opened_at    text    not null default (${NOW}),
  closed_at    text,
  closed_by    text    references users (id),
  notes        text,

  -- A cycle is a whole month, always addressed by its first day.
  constraint cycles_month_is_first_day check (period_month like '____-__-01'),
  constraint cycles_closed_state check (
    (status = 'open'   and closed_at is null) or
    (status = 'closed' and closed_at is not null)
  )
);

-- Closing month 14 while month 12 is still open would file a late payment
-- against the wrong month for good. The app asks first; this refuses outright.
create trigger cycles_close_in_order before update of status on cycles
when new.status = 'closed' and old.status = 'open'
 and exists (select 1 from cycles where cycle_no < new.cycle_no and status = 'open')
begin
  select raise(ABORT, 'CYCLE_OUT_OF_ORDER|Close the earlier months first — an earlier committee month is still open.');
end;
`;
