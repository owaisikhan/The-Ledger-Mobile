/**
 * Every read in the app.
 *
 * A query written inline in a screen is one nobody finds when the schema
 * changes, and when a figure looks wrong there needs to be exactly one file to
 * search.
 *
 * Almost everything here aggregates in SQLite rather than in JavaScript,
 * because anything that adds numbers up belongs in the database: two screens
 * computing the same total from the same rows will eventually disagree --
 * usually because one of them is summing a list that had a limit on it, and a
 * cap on a list you are going to total is a cap on the total.
 *
 * The desktop app puts these behind Postgres functions. SQLite has no stored
 * functions, so they are SQL text here instead. What has NOT moved is the
 * arithmetic: it is still one statement per figure, still executed by the
 * database, and still the only definition of that figure anywhere.
 */

import { getDatabase } from "./handle.js";
import { maxSafePayout, payoutLevers, payoutSafety, simulateFund } from "./simulation.js";

const db = () => getDatabase();

/* ---------------------------------------------------------------- setup -- */

export function getSetupState() {
  const row = db().get(`
    select
      exists (select 1 from users where is_active = 1) as has_user,
      exists (select 1 from members)                   as has_members,
      exists (select 1 from committee_settings)        as has_settings
  `);
  return {
    hasUser: Boolean(row?.has_user),
    hasMembers: Boolean(row?.has_members),
    hasSettings: Boolean(row?.has_settings),
    isReady: Boolean(row?.has_user && row?.has_members && row?.has_settings),
  };
}

export function getSettings() {
  return db().get("select * from committee_settings where id = 1");
}

export function getSettingsHistory(limit = 30) {
  return db().all(
    `select h.*, u.full_name as changed_by_name
       from settings_history h
       left join users u on u.id = h.changed_by
      order by h.changed_at desc, h.id desc
      limit ?`,
    [limit],
  );
}

/* ---------------------------------------------------------------- money -- */

/** The money in the committee account, right now. One sum, one definition. */
export function getFundBalance() {
  return db().get("select coalesce(sum(fund_delta), 0) as balance from ledger_entries").balance;
}

export function getCurrentCycleNo() {
  return db().get("select max(cycle_no) as n from cycles where status = 'open'")?.n ?? null;
}

/* -------------------------------------------------------------- members -- */

/**
 * Where each member stands. The one query the members screen, the month screen
 * and the statements all read.
 *
 * `installment_due` counts only withdrawals from an EARLIER month. The month a
 * man is handed the committee he owes his ordinary contribution and nothing
 * else; the first installment falls due the month after. (Desktop migration
 * 015, which reached a real user as "Rs 15,000 already due" in the month he
 * received it.) The `active_loans` count still includes this month's, because
 * he does have it -- he just has not started repaying.
 */
export function getMemberPositions(cycleNo = null) {
  const cycle = cycleNo ?? getCurrentCycleNo();

  return db().all(
    `
    with
      settings as (select contribution_amount from committee_settings where id = 1),
      totals as (
        select
          e.member_id,
          sum(case when e.entry_type = 'contribution' then e.amount * e.entry_sign else 0 end) as contributed,
          sum(case when e.entry_type = 'payout'       then e.amount * e.entry_sign else 0 end) as withdrawn,
          sum(case when e.entry_type = 'repayment'    then e.amount * e.entry_sign else 0 end) as repaid,
          sum(e.fund_delta) as equity,
          sum(case when e.entry_type = 'contribution' and e.entry_sign = 1
                    and e.reversed_by_entry_id is null then 1 else 0 end) as months_paid,
          sum(case when e.entry_type = 'payout' and e.entry_sign = 1
                    and e.reversed_by_entry_id is null then 1 else 0 end) as turns_taken,
          max(case when e.entry_type = 'payout' and e.entry_sign = 1
                    and e.reversed_by_entry_id is null then e.cycle_no end) as last_payout_cycle
        from ledger_entries e
        group by e.member_id
      ),
      this_cycle as (
        select
          e.member_id,
          max(case when e.entry_type = 'contribution' and e.entry_sign = 1
                    and e.reversed_by_entry_id is null then 1 else 0 end) as paid_this_cycle,
          sum(case when e.entry_type = 'repayment' then e.amount * e.entry_sign else 0 end) as repaid_this_cycle
        from ledger_entries e
        where e.cycle_no = ?
        group by e.member_id
      ),
      loans as (
        select
          lp.member_id,
          sum(case when lp.cycle_no < ? then lp.next_installment else 0 end) as installment_due,
          count(*) as active_loans
        from loan_positions lp
        where lp.status = 'active' and lp.outstanding > 0
        group by lp.member_id
      ),
      owed as (
        select member_id, sum(outstanding) as outstanding
          from loan_positions where outstanding > 0 group by member_id
      )
    select
      m.id,
      m.full_name,
      m.display_order,
      m.is_active,
      coalesce(t.contributed, 0)       as contributed,
      coalesce(t.withdrawn, 0)         as withdrawn,
      coalesce(t.repaid, 0)            as repaid,
      coalesce(o.outstanding, 0)       as outstanding,
      coalesce(t.equity, 0)            as equity,
      coalesce(t.months_paid, 0)       as months_paid,
      coalesce(tc.paid_this_cycle, 0)  as paid_this_cycle,
      coalesce(tc.repaid_this_cycle, 0) as repaid_this_cycle,
      coalesce(l.installment_due, 0)   as installment_due,
      (case when coalesce(tc.paid_this_cycle, 0) = 1 then 0 else s.contribution_amount end
         + coalesce(l.installment_due, 0) - coalesce(tc.repaid_this_cycle, 0)) as due_this_month,
      coalesce(l.active_loans, 0)      as active_loans,
      t.last_payout_cycle,
      coalesce(t.turns_taken, 0)       as turns_taken
    from members m
    cross join settings s
    left join totals     t  on t.member_id  = m.id
    left join this_cycle tc on tc.member_id = m.id
    left join loans      l  on l.member_id  = m.id
    left join owed       o  on o.member_id  = m.id
    order by m.display_order, m.full_name
    `,
    // Positional, not named: expo-sqlite and node:sqlite spell named
    // parameters differently, and this file has to run identically under both.
    [cycle, cycle],
  );
}

export function getMember(memberId) {
  return db().get("select * from members where id = ?", [memberId]);
}

export function getMemberPosition(memberId) {
  return getMemberPositions().find((row) => row.id === memberId) ?? null;
}

/** One member's whole history, newest first. */
export function getMemberStatement(memberId) {
  return db().all(
    `
    select
      e.id, e.cycle_no, c.period_month, e.entry_date, e.entry_type,
      e.amount, e.entry_sign, e.fund_delta, e.note, e.override_reason,
      e.reversed_by_entry_id is not null as is_reversed,
      e.reverses_entry_id    is not null as is_reversal,
      sum(e.fund_delta) over (order by e.cycle_no, e.rowid
                              rows between unbounded preceding and current row) as running_equity
    from ledger_entries e
    join cycles c on c.cycle_no = e.cycle_no
    where e.member_id = ?
    order by e.cycle_no desc, e.rowid desc
    `,
    [memberId],
  );
}

export function getMemberLoans(memberId) {
  return db().all(
    `select lp.*, c.period_month
       from loan_positions lp
       join cycles c on c.cycle_no = lp.cycle_no
      where lp.member_id = ? and lp.status <> 'void'
      order by lp.cycle_no desc`,
    [memberId],
  );
}

export function getOpenLoans() {
  return db().all(
    `select lp.*, m.full_name, c.period_month
       from loan_positions lp
       join members m on m.id = lp.member_id
       join cycles  c on c.cycle_no = lp.cycle_no
      where lp.status = 'active' and lp.outstanding > 0
      order by lp.cycle_no`,
  );
}

/**
 * Whose turn it should be.
 *
 * Never-taken first, then longest since last turn. It is a suggestion on a
 * screen, not a rule in the database -- the committee decides this among
 * themselves, and often for reasons an app has no business knowing about
 * (somebody's wedding, somebody's hospital bill).
 */
export function getPayoutQueue() {
  const cycle = getCurrentCycleNo();
  return getMemberPositions(cycle)
    .filter((row) => row.is_active)
    .sort((a, b) =>
      a.turns_taken - b.turns_taken ||
      (a.last_payout_cycle ?? -1) - (b.last_payout_cycle ?? -1) ||
      a.display_order - b.display_order,
    )
    .map((row, index) => ({
      ...row,
      months_since: row.last_payout_cycle === null ? null : cycle - row.last_payout_cycle,
      queue_position: index + 1,
    }));
}

/* ------------------------------------------------------------ dashboard -- */

/** The dashboard, in one place. */
export function getDashboard() {
  const set = getSettings();
  if (!set) return null;

  const cycle = getCurrentCycleNo();
  const positions = getMemberPositions(cycle).filter((row) => row.is_active);

  const paidCount = positions.filter((row) => row.paid_this_cycle).length;
  const payout = db().get(
    `select m.full_name, e.amount
       from ledger_entries e
       join members m on m.id = e.member_id
      where e.cycle_no = ? and e.entry_type = 'payout'
        and e.reverses_entry_id is null and e.reversed_by_entry_id is null
      limit 1`,
    [cycle],
  );

  const database = db();

  // Where the agreed ceiling, kept up every month, would take the fund.
  const atCeiling = simulateFund(database, {
    months: set.projection_horizon_months,
    payout: set.max_payout_amount,
  });
  const low = atCeiling.reduce(
    (lowest, row) => (row.closing < lowest.closing ? row : lowest),
    atCeiling[0],
  );

  return {
    balance: getFundBalance(),
    member_count: positions.length,
    contribution_amount: set.contribution_amount,
    cycle_no: cycle,
    period_month: db().get("select period_month from cycles where cycle_no = ?", [cycle])?.period_month,
    paid_count: paidCount,
    expected_this_cycle: positions.length * set.contribution_amount,
    collected_this_cycle: paidCount * set.contribution_amount,
    payout_done: Boolean(payout),
    payout_member: payout?.full_name ?? null,
    payout_amount: payout?.amount ?? null,
    total_outstanding: positions.reduce((sum, row) => sum + row.outstanding, 0),
    total_equity: positions.reduce((sum, row) => sum + row.equity, 0),
    max_safe: maxSafePayout(database, set.projection_horizon_months),
    ceiling: set.max_payout_amount,
    safety_buffer: set.safety_buffer,
    repayment_term: set.repayment_term_months,
    trough: low?.closing ?? null,
    trough_month: low?.period_month ?? null,
    months_to_trough: low?.step ?? null,
  };
}

/* --------------------------------------------------------------- months -- */

export function getCycle(cycleNo = null) {
  const cycle = cycleNo ?? getCurrentCycleNo();
  return db().get(
    `
    select
      c.cycle_no,
      c.period_month,
      c.status,
      coalesce(sum(case when e.entry_type = 'contribution' then e.amount * e.entry_sign else 0 end), 0) as contributions,
      coalesce(sum(case when e.entry_type = 'contribution' and e.entry_sign = 1
                         and e.reversed_by_entry_id is null then 1 else 0 end), 0) as contributors,
      coalesce(sum(case when e.entry_type = 'repayment' then e.amount * e.entry_sign else 0 end), 0) as repayments,
      coalesce(sum(case when e.entry_type = 'payout' then e.amount * e.entry_sign else 0 end), 0) as payout,
      max(case when e.entry_type = 'payout' and e.entry_sign = 1
                and e.reversed_by_entry_id is null then m.full_name end) as payout_member,
      max(case when e.entry_type = 'payout' then e.override_reason end) as override_reason,
      coalesce(sum(e.fund_delta), 0) as net,
      (select coalesce(sum(e2.fund_delta), 0)
         from ledger_entries e2 where e2.cycle_no <= c.cycle_no) as closing_balance
    from cycles c
    left join ledger_entries e on e.cycle_no = c.cycle_no
    left join members m        on m.id = e.member_id
    where c.cycle_no = ?
    group by c.cycle_no, c.period_month, c.status
    `,
    [cycle],
  );
}

/** Every month at a glance, for the history screen and the shared summary. */
export function getCycleHistory() {
  return db().all(`
    with per_cycle as (
      select
        c.cycle_no,
        c.period_month,
        c.status,
        coalesce(sum(case when e.entry_type = 'contribution' then e.amount * e.entry_sign else 0 end), 0) as contributions,
        coalesce(sum(case when e.entry_type = 'contribution' and e.entry_sign = 1
                           and e.reversed_by_entry_id is null then 1 else 0 end), 0) as contributors,
        coalesce(sum(case when e.entry_type = 'repayment' then e.amount * e.entry_sign else 0 end), 0) as repayments,
        coalesce(sum(case when e.entry_type = 'payout' then e.amount * e.entry_sign else 0 end), 0) as payout,
        max(case when e.entry_type = 'payout' and e.entry_sign = 1
                  and e.reversed_by_entry_id is null then m.full_name end) as payout_member,
        coalesce(sum(e.fund_delta), 0) as net
      from cycles c
      left join ledger_entries e on e.cycle_no = c.cycle_no
      left join members m        on m.id = e.member_id
      group by c.cycle_no, c.period_month, c.status
    )
    select
      *,
      sum(net) over (order by cycle_no rows between unbounded preceding and current row) as closing_balance
    from per_cycle
    order by cycle_no desc
  `);
}

export function getCycleEntries(cycleNo) {
  return db().all(
    `select e.*, m.full_name
       from ledger_entries e
       join members m on m.id = e.member_id
      where e.cycle_no = ?
      order by e.rowid desc`,
    [cycleNo],
  );
}

export function getCycles() {
  return db().all("select * from cycles order by cycle_no desc");
}

/* ------------------------------------------------------------- activity -- */

/**
 * Every ledger entry ever written, newest first. Stamped by the database itself
 * rather than by anything the app could get wrong, which is the point of
 * showing it at all.
 */
export function getActivity({ userId = null, limit = 300 } = {}) {
  return db().all(
    `select e.*, m.full_name, c.period_month, u.full_name as created_by_name
       from ledger_entries e
       join members m on m.id = e.member_id
       join cycles  c on c.cycle_no = e.cycle_no
       left join users u on u.id = e.created_by
      where (? is null or e.created_by = ?)
      order by e.rowid desc
      limit ?`,
    [userId, userId, limit],
  );
}

/** Only the users who have actually written something -- not every login. */
export function getActivityActors() {
  return db().all(
    `select distinct u.id, u.full_name
       from ledger_entries e
       join users u on u.id = e.created_by
      order by u.full_name`,
  );
}

/* ----------------------------------------------------------- projection -- */

export function getProjection({ months = null, payout = null } = {}) {
  return simulateFund(db(), { months, payout });
}

/** A projection under terms the committee has not agreed -- for the what-if screen. */
export function getWhatIfProjection({ months = 36, payout, contribution = null, term = null }) {
  return simulateFund(db(), { months, payout, firstPayout: payout, contribution, term });
}

export function getMaxSafePayout(months = null) {
  return maxSafePayout(db(), months);
}

/**
 * What would have to change for the agreed withdrawal to be affordable. Three
 * levers, each sized by simulating the committee under terms it does not
 * actually have.
 */
export function getPayoutLevers() {
  return payoutLevers(db());
}

/** Everything needed to decide about one proposed withdrawal. */
export function getPayoutSafety(amount) {
  return payoutSafety(db(), amount);
}

/* --------------------------------------------------------------- logins -- */

export function getUsers() {
  return db().all(
    `select id, username, full_name, role, is_active, created_at, last_login_at
       from users order by role, full_name`,
  );
}
