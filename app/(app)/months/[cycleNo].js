/**
 * One committee month, in full.
 *
 * This is the screen behind the sheet the other nine members receive, so it
 * shows exactly what that sheet shows -- including an override, reprinted with
 * the reason quoted. That is the entire point of having written one down.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import Screen from "../../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Chip, DataRow, EmptyState, Money, Small, StatCard,
} from "../../../src/components/ui/index.js";
import {
  EntryKind, OverrideNote, ReopenMonthButton, ReverseEntryButton,
} from "../../../src/components/committee/index.js";
import { useLedger, useSession } from "../../../src/lib/session.js";
import { getCycle, getCycleEntries } from "../../../src/db/data-service.js";
import { shareMonthSummary } from "../../../src/print/share.js";
import { money } from "../../../src/lib/format-helpers.js";
import { monthName, dayMonth } from "../../../src/lib/date-helpers.js";
import { space } from "../../../src/lib/theme.js";

export default function MonthDetailScreen() {
  const { cycleNo } = useLocalSearchParams();
  const number = Number(cycleNo);
  const { readOnly, revise } = useSession();
  const [sharing, setSharing] = useState(false);

  const { data } = useLedger(() => ({
    cycle: getCycle(number),
    entries: getCycleEntries(number),
  }), [number]);

  if (!data?.cycle) return <Screen title="Month not found" back />;
  const { cycle, entries } = data;
  const closed = cycle.status === "closed";

  async function share() {
    setSharing(true);
    try {
      await shareMonthSummary(number);
    } finally {
      setSharing(false);
    }
  }

  return (
    <Screen
      title={monthName(cycle.period_month)}
      back
      description={`Committee month ${cycle.cycle_no} — ${closed ? "closed" : "still open"}.`}
      onRefresh={revise}
      actions={
        <>
          <Button icon="share" onPress={share} pending={sharing} pendingLabel="Preparing…">
            Share summary
          </Button>
          {closed && !readOnly ? (
            <ReopenMonthButton cycleNo={number} onDone={revise} />
          ) : null}
        </>
      }
    >
      <View style={s.stats}>
        <StatCard label="Contributions in" value={money(cycle.contributions)} icon="cash-in" tone="in" />
        <StatCard label="Repayments in" value={money(cycle.repayments)} icon="cash-in" tone="in" />
        <StatCard
          label="Handed over"
          value={cycle.payout > 0 ? money(cycle.payout) : "—"}
          icon="cash-out"
          tone={cycle.payout > 0 ? "out" : "neutral"}
          sub={cycle.payout_member ?? "Nobody took it this month"}
        />
        <StatCard
          label="In the account at month end"
          value={money(cycle.closing_balance)}
          icon="check"
          sub={`Net movement ${money(cycle.net)}`}
        />
      </View>

      <OverrideNote reason={cycle.override_reason} />

      {closed && !readOnly ? (
        <Card>
          <View style={{ padding: space.lg, gap: space.sm }}>
            <Body muted>
              This month is closed, so nothing can be recorded in it. Reopen it if a late payment
              really belongs here — that is what keeps a payment filed against the month it was for
              rather than the month it arrived.
            </Body>
          </View>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Every entry"
          description="A reversed entry and the entry that cancelled it both stay here and cancel out in the totals."
        />

        {entries.length === 0 ? (
          <EmptyState icon="month" title="Nothing was recorded in this month" />
        ) : (
          entries.map((entry) => {
            const cancelled = entry.reversed_by_entry_id || entry.reverses_entry_id;
            return (
              <DataRow key={entry.id} muted={Boolean(cancelled)}>
                <View style={s.top}>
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
                {!cancelled && !closed && !readOnly ? (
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
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  top: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
});
