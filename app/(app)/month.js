/**
 * The screen Arshad opens once a month and works down.
 *
 * Ordered the way the month actually happens: the ten contributions come in,
 * then repayments from whoever is still repaying, then one person is given the
 * committee. The layout follows that order rather than grouping by kind.
 *
 * On a phone each member is a card rather than a table row, because the four
 * figures beside a name -- owed, installment due, repaid, paid or not -- do not
 * fit across 360dp in any arrangement that stays readable, and a table that
 * scrolls sideways hides the column somebody is looking for.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Link } from "expo-router";

import Screen from "../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Cell, Chip, DataRow, EmptyState,
  Money, Notice, Small,
} from "../../src/components/ui/index.js";
import {
  CloseMonthButton, ContributionButton, EntryKind, OverrideNote,
  PayoutCard, RepaymentDialog, ReverseEntryButton,
} from "../../src/components/committee/index.js";
import { useLedger, useSession } from "../../src/lib/session.js";
import {
  getCycle, getCycleEntries, getDashboard, getMemberPositions, getPayoutQueue, getSettings,
} from "../../src/db/data-service.js";
import { shareMonthSummary } from "../../src/print/share.js";
import { money } from "../../src/lib/format-helpers.js";
import { monthName, dayMonth } from "../../src/lib/date-helpers.js";
import { colors, space } from "../../src/lib/theme.js";

export default function MonthScreen() {
  const { readOnly, revise } = useSession();
  const [sharing, setSharing] = useState(false);

  const { data } = useLedger(() => {
    const summary = getDashboard();
    return {
      summary,
      settings: getSettings(),
      cycle: getCycle(summary.cycle_no),
      members: getMemberPositions(summary.cycle_no),
      queue: getPayoutQueue(),
      entries: getCycleEntries(summary.cycle_no),
    };
  });

  if (!data) return <Screen title=" " />;

  const { summary, settings, cycle, members, queue, entries } = data;
  const active = members.filter((m) => m.is_active);
  const unpaid = active.filter((m) => !m.paid_this_cycle);
  const owing = active.filter((m) => m.outstanding > 0);

  async function share() {
    setSharing(true);
    try {
      await shareMonthSummary(summary.cycle_no);
    } finally {
      setSharing(false);
    }
  }

  return (
    <Screen
      title={monthName(summary.period_month)}
      description={`Committee month ${summary.cycle_no}. ${
        unpaid.length === 0 ? "Everyone has paid." : `${unpaid.length} still to pay.`
      }`}
      onRefresh={revise}
      actions={
        <>
          <Button icon="share" onPress={share} pending={sharing} pendingLabel="Preparing…">
            Share summary
          </Button>
          {!readOnly ? (
            <CloseMonthButton
              cycleNo={summary.cycle_no}
              unpaidNames={unpaid.map((m) => m.full_name)}
              payoutDone={summary.payout_done}
              onDone={revise}
            />
          ) : null}
        </>
      }
    >
      {/* ---- collection --------------------------------------------------- */}
      <Card>
        <CardHeader
          title="Who has paid"
          description={
            `${money(summary.collected_this_cycle)} of ${money(summary.expected_this_cycle)} in ` +
            `contributions, plus repayments from ${owing.length} ${owing.length === 1 ? "member" : "members"}.`
          }
          right={
            <Chip tone={unpaid.length ? "warn" : "in"} icon={unpaid.length ? "clock" : "check"}>
              {`${summary.paid_count} of ${active.length}`}
            </Chip>
          }
        />

        {active.map((member) => (
          <DataRow key={member.id}>
            <View style={s.memberTop}>
              <Link href={`/(app)/members/${member.id}`} style={s.name} numberOfLines={1}>
                {member.full_name}
              </Link>
              {member.paid_this_cycle ? (
                <Chip tone="in" icon="check">{`paid ${money(settings.contribution_amount)}`}</Chip>
              ) : readOnly ? (
                <Chip tone="warn" icon="clock">not yet</Chip>
              ) : null}
            </View>

            {!member.paid_this_cycle && !readOnly ? (
              <ContributionButton
                memberId={member.id}
                memberName={member.full_name}
                cycleNo={summary.cycle_no}
                amount={settings.contribution_amount}
                onDone={revise}
              />
            ) : null}

            {member.outstanding > 0 ? (
              <>
                <View style={s.figures}>
                  <Cell label="Owes in total">
                    <Money value={member.outstanding} tone="out" />
                  </Cell>
                  <Cell label="Due this month" align="right">
                    {member.installment_due > 0
                      ? <Money value={member.installment_due} />
                      : <Body muted>—</Body>}
                  </Cell>
                  <Cell label="Repaid" align="right">
                    {member.repaid_this_cycle > 0
                      ? <Money value={member.repaid_this_cycle} tone="in" />
                      : <Body muted>—</Body>}
                  </Cell>
                </View>

                {/* A withdrawal handed over this month owes nothing back yet --
                    the first installment falls due next month. Saying so stops
                    the zero reading as a mistake. */}
                {member.installment_due === 0 && member.active_loans > 0 ? (
                  <Small>
                    He took the committee this month, so his first installment falls due next month.
                  </Small>
                ) : null}

                {!readOnly ? (
                  <RepaymentDialog member={member} cycleNo={summary.cycle_no} onDone={revise} />
                ) : null}
              </>
            ) : null}
          </DataRow>
        ))}
      </Card>

      {/* ---- the withdrawal ----------------------------------------------- */}
      {summary.payout_done ? (
        <Card>
          <View style={{ padding: space.lg, gap: space.sm }}>
            <Notice tone="out" icon="cash-out" title={`This month's committee went to ${summary.payout_member}`}>
              <Body>
                <Money value={summary.payout_amount} bold /> handed over. Reverse it below if it was
                recorded against the wrong person.
              </Body>
            </Notice>
            <OverrideNote reason={cycle?.override_reason} />
          </View>
        </Card>
      ) : (
        <PayoutCard
          members={queue}
          cycleNo={summary.cycle_no}
          maxSafe={summary.max_safe}
          ceiling={summary.ceiling}
          term={settings.repayment_term_months}
          contribution={settings.contribution_amount}
          roundingStep={settings.rounding_step}
          readOnly={readOnly}
          onDone={revise}
        />
      )}

      {/* ---- what has been recorded --------------------------------------- */}
      <Card>
        <CardHeader
          title="Everything recorded this month"
          description="Newest first. Nothing here can be edited or deleted — a mistake is corrected by reversing it, and both entries stay on the record."
        />

        {entries.length === 0 ? (
          <EmptyState icon="month" title="Nothing recorded yet">
            Start by marking off who has paid.
          </EmptyState>
        ) : (
          entries.map((entry) => {
            const cancelled = entry.reversed_by_entry_id || entry.reverses_entry_id;
            return (
              <DataRow key={entry.id} muted={Boolean(cancelled)}>
                <View style={s.entryTop}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Body style={{ fontWeight: "600" }}>{entry.full_name}</Body>
                    <EntryKind entry={entry} />
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <Money value={entry.fund_delta} tone="auto" bold signed />
                    <Small>{dayMonth(entry.entry_date)}</Small>
                  </View>
                </View>

                {entry.note ? <Small>{entry.note}</Small> : null}

                {!cancelled && !readOnly ? (
                  <ReverseEntryButton entry={entry} onDone={revise} />
                ) : null}
              </DataRow>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  memberTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  name: { fontSize: 16, fontWeight: "600", color: colors.primary, flexShrink: 1 },
  figures: { flexDirection: "row", gap: space.sm },
  entryTop: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
});
