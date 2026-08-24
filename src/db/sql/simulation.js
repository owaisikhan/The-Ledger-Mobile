/**
 * Rolling the fund forward, month by month, as one SQL statement.
 *
 * This is the arithmetic the whole app rests on, and there is exactly one copy
 * of it. The projection screen reads it, `max_safe_payout` binary-searches it,
 * the three levers search it under terms the committee has not agreed, and --
 * the part that matters -- the trigger that refuses an unsafe withdrawal has it
 * compiled into its WHEN clause. A refusal and the screen that predicted it can
 * therefore never disagree, because they are the same statement.
 *
 * ## Why it is a closed form and not a loop
 *
 * The desktop app writes this as a PL/pgSQL loop, which SQLite has no way to
 * run. Rewriting it as a loop in JavaScript would have moved a money rule out
 * of the database, so it is rewritten as arithmetic instead.
 *
 * The trick is that the simulation is linear: nothing in it reads the running
 * balance, so no step depends on the one before it. That makes every quantity a
 * closed form and the balance an ordinary running sum.
 *
 * A withdrawal of A repaid at `inst = ceil(A / term)` a month has repaid
 * exactly `min(inst * n, A)` after n months. The cap is not an approximation:
 * the schedule pays a full installment every month until the last one, which is
 * whatever is left over -- so the running total climbs by `inst` and then stops
 * dead at A. That single expression replaces the inner while-loop.
 *
 * From it:
 *
 *   - the withdrawal handed out in step 1 contributes the DIFFERENCE of that
 *     expression between consecutive steps -- there is only one of it;
 *   - the recurring withdrawals handed out from step 2 onwards contribute the
 *     expression ITSELF at `k - 2`. Step k collects one installment from each
 *     of the k-2 withdrawals before it, and those add up to exactly what a
 *     single withdrawal repays over k-2 months.
 *
 * Getting that second one wrong -- writing it as a difference too, by symmetry
 * with the first -- is the obvious mistake, and it under-counts the repayment
 * stream badly enough to refuse withdrawals the fund can easily afford.
 * `scripts/check-sql.js` compares every step of this statement against a
 * transcription of the original PL/pgSQL loop over several hundred randomised
 * committees, which is how that mistake was caught.
 *
 * ## What each caller must honour
 *
 * Step 1 is the CURRENT committee month and counts only what has NOT happened
 * in it yet: the contributions still to come in, and the withdrawal being
 * considered. Everything already recorded is in the opening balance, and
 * counting it twice is the classic way to build a projection that quietly
 * flatters itself.
 *
 * A withdrawal handed over THIS month is repaid from NEXT month, exactly like
 * the ones the projection hands out at each later step. Counting an installment
 * now would let a payout be approved partly on the strength of its own
 * repayment, in the very month the money leaves the account. (Desktop migration
 * 015 -- it reached a real user as "Rs 15,000 already due" in the month he was
 * handed the committee.)
 */

/**
 * Build the statement.
 *
 * Every argument is a SQL *expression*, not a value, so the same builder serves
 * a prepared query (`:payout`) and a trigger that has to talk about the row
 * being inserted (`new.amount`).
 */
export function simulationSql({
  months = "(select projection_horizon_months from committee_settings where id = 1)",
  payout = "(select max_payout_amount from committee_settings where id = 1)",
  firstPayout = null,
  contribution = "(select contribution_amount from committee_settings where id = 1)",
  term = "(select repayment_term_months from committee_settings where id = 1)",
} = {}) {
  // Left null, the first step follows the committee's own habit: nothing more
  // goes out if this month's committee has already been handed over.
  const first =
    firstPayout ??
    `(case when exists (
        select 1 from ledger_entries
         where cycle_no = (select cycle_no from sim_cur)
           and entry_type = 'payout'
           and reverses_entry_id is null
           and reversed_by_entry_id is null
      ) then 0 else (${payout}) end)`;

  return `
with recursive
  sim_cur as (
    select
      (select max(cycle_no) from cycles where status = 'open') as cycle_no,
      (select period_month from cycles
        where cycle_no = (select max(cycle_no) from cycles where status = 'open')) as period_month
  ),
  sim_parm as (
    select
      cast((${months})       as integer) as months,
      cast((${payout})       as integer) as pay,
      cast((${first})        as integer) as first_pay,
      cast((${contribution}) as integer) as contrib,
      cast((${term})         as integer) as term,
      (select count(*) from members where is_active = 1) as members,
      (select coalesce(sum(fund_delta), 0) from ledger_entries) as balance
  ),
  -- Contributions still to come in this month. What has already arrived is in
  -- the opening balance.
  sim_pending as (
    select coalesce(count(*), 0) * (select contrib from sim_parm) as amount
      from members m
     where m.is_active = 1
       and not exists (
         select 1 from ledger_entries e
          where e.member_id = m.id
            and e.cycle_no = (select cycle_no from sim_cur)
            and e.entry_type = 'contribution'
            and e.reverses_entry_id is null
            and e.reversed_by_entry_id is null
       )
  ),
  sim_steps(k) as (
    select 1 union all select k + 1 from sim_steps where k < (select months from sim_parm)
  ),
  sim_inst as (
    select
      case when p.term > 0 and p.pay > 0
           then cast((p.pay + p.term - 1) / p.term as integer) else 0 end as inst_p,
      case when p.term > 0 and p.first_pay > 0
           then cast((p.first_pay + p.term - 1) / p.term as integer) else 0 end as inst_f
    from sim_parm p
  ),
  -- Withdrawals already on the books keep the installment they were issued
  -- under, whatever terms are being tried. Somebody halfway through repaying
  -- does not have his monthly figure changed by a vote taken afterwards.
  --
  -- d1 is what is still due on each of them THIS month: the installment less
  -- anything already repaid against it this month, and nil altogether for one
  -- handed over this month.
  sim_loans as (
    select
      lp.outstanding,
      lp.installment,
      case
        when lp.cycle_no < (select cycle_no from sim_cur)
        then min(
               max(lp.installment - coalesce((
                 select sum(e.amount * e.entry_sign)
                   from ledger_entries e
                  where e.loan_id = lp.id
                    and e.entry_type = 'repayment'
                    and e.cycle_no = (select cycle_no from sim_cur)
               ), 0), 0),
               lp.outstanding)
        else 0
      end as d1
    from loan_positions lp
   where lp.status = 'active' and lp.outstanding > 0
  ),
  sim_existing as (
    select
      s.k,
      coalesce(sum(
        (l.d1 + min(l.installment * (s.k - 1), l.outstanding - l.d1))
        - case when s.k = 1 then 0
               else (l.d1 + min(l.installment * (s.k - 2), l.outstanding - l.d1)) end
      ), 0) as amount
    from sim_steps s
    left join sim_loans l
    group by s.k
  ),
  sim_rows as (
    select
      s.k as step,
      case when s.k = 1 then (select amount from sim_pending)
           else p.members * p.contrib end as contributions,
      case when s.k = 1 then p.first_pay else p.pay end as payout,
      e.amount
        + (min(i.inst_f * max(s.k - 1, 0), p.first_pay)
           - min(i.inst_f * max(s.k - 2, 0), p.first_pay))
        + min(i.inst_p * max(s.k - 2, 0), p.pay)
        as repayments
    from sim_steps s
    cross join sim_parm p
    cross join sim_inst i
    join sim_existing e on e.k = s.k
  )
select
  r.step,
  (select cycle_no from sim_cur) + r.step - 1 as cycle_no,
  date((select period_month from sim_cur), '+' || (r.step - 1) || ' months') as period_month,
  (select balance from sim_parm)
    + coalesce(sum(r.contributions + r.repayments - r.payout)
        over (order by r.step rows between unbounded preceding and 1 preceding), 0) as opening,
  r.contributions,
  r.repayments,
  r.payout,
  (select balance from sim_parm)
    + sum(r.contributions + r.repayments - r.payout)
        over (order by r.step rows between unbounded preceding and current row) as closing
from sim_rows r
order by r.step
`;
}

/**
 * The lowest the fund ever gets, as a scalar. This is the shape the solvency
 * trigger needs -- everything above, reduced to the one number that decides
 * whether a withdrawal is refused.
 */
export function troughSql(options) {
  return `(select min(closing) from (${simulationSql(options)}))`;
}
