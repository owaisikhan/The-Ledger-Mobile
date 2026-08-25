/**
 * Every month the committee has run, newest first.
 *
 * The closing balance is a running total across the whole history, so this list
 * is also the answer to "when did the account actually go up". Reading it
 * downwards is reading the fund backwards in time.
 */
import { StyleSheet, View } from "react-native";
import { Link } from "expo-router";

import Screen from "../../../src/components/ui/Screen.js";
import {
  Body, Card, Cell, Chip, DataRow, EmptyState, Icon, Money, Small,
} from "../../../src/components/ui/index.js";
import { useLedger, useSession } from "../../../src/lib/session.js";
import { getCycleHistory } from "../../../src/db/data-service.js";
import { monthName } from "../../../src/lib/date-helpers.js";
import { colors, space } from "../../../src/lib/theme.js";

export default function MonthsScreen() {
  const { revise } = useSession();
  const { data: history } = useLedger(() => getCycleHistory());

  if (!history) return <Screen title=" " back />;

  return (
    <Screen
      title="Past months"
      back
      description="Every committee month, newest first. The closing figure is what was in the account at the end of that month."
      onRefresh={revise}
    >
      {history.length === 0 ? (
        <Card><EmptyState icon="history" title="No months yet" /></Card>
      ) : (
        <Card>
          {history.map((cycle) => (
            <Link key={cycle.cycle_no} href={`/(app)/months/${cycle.cycle_no}`} asChild>
              <DataRow onPress={() => {}}>
                <View style={s.top}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Body style={{ fontWeight: "600" }}>{monthName(cycle.period_month)}</Body>
                    <View style={s.chips}>
                      <Chip tone="quiet">{`month ${cycle.cycle_no}`}</Chip>
                      <Chip
                        tone={cycle.status === "open" ? "warn" : "quiet"}
                        icon={cycle.status === "open" ? "unlock" : "lock"}
                      >
                        {cycle.status === "open" ? "open" : "closed"}
                      </Chip>
                    </View>
                  </View>
                  <Icon name="chevron" size={18} color={colors.borderStrong} />
                </View>

                <View style={s.figures}>
                  <Cell label="Paid in">
                    <Money value={cycle.contributions + cycle.repayments} tone="in" />
                  </Cell>
                  <Cell label="Handed over" align="right">
                    {cycle.payout > 0
                      ? <Money value={cycle.payout} tone="out" />
                      : <Body muted>—</Body>}
                  </Cell>
                  <Cell label="In the account" align="right">
                    <Money value={cycle.closing_balance} bold />
                  </Cell>
                </View>

                <Small>
                  {cycle.payout_member
                    ? `${cycle.payout_member} took the committee. ${cycle.contributors} paid in.`
                    : `Nobody took the committee. ${cycle.contributors} paid in.`}
                </Small>
              </DataRow>
            </Link>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  figures: { flexDirection: "row", gap: space.sm },
});
