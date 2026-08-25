/**
 * The dashboard.
 *
 * Four figures, then the advice, then the shape of the next three years, then
 * whose turn it should be. The order is the order the questions get asked in:
 * how much is there, can we afford the agreed amount, when does it break, and
 * who is next.
 */
import { View, StyleSheet } from "react-native";
import { Link } from "expo-router";

import Screen from "../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Chip, DataRow, EmptyState, Icon, Money,
  Small, StatCard,
} from "../../src/components/ui/index.js";
import { ProjectionChart, SafePayoutPanel } from "../../src/components/committee/index.js";
import { useLedger, useSession } from "../../src/lib/session.js";
import {
  getDashboard, getPayoutQueue, getPayoutLevers, getProjection,
} from "../../src/db/data-service.js";
import { money } from "../../src/lib/format-helpers.js";
import { monthName } from "../../src/lib/date-helpers.js";
import { colors, space } from "../../src/lib/theme.js";

export default function DashboardScreen() {
  const { revise } = useSession();

  const { data, error } = useLedger(() => {
    const summary = getDashboard();
    return {
      summary,
      levers: getPayoutLevers(),
      queue: getPayoutQueue(),
      atCeiling: getProjection({ months: 36, payout: summary.ceiling }),
      atSafe: getProjection({ months: 36, payout: summary.max_safe }),
    };
  });

  if (error) {
    return (
      <Screen title="Something is wrong">
        <Card><View style={{ padding: space.lg }}><Body>{error.message}</Body></View></Card>
      </Screen>
    );
  }
  if (!data) return <Screen title=" " />;

  const { summary, levers, queue, atCeiling, atSafe } = data;
  const stillToPay = summary.member_count - summary.paid_count;
  const shortBy = summary.expected_this_cycle - summary.collected_this_cycle;

  return (
    <Screen
      title={`${monthName(summary.period_month)}`}
      description={
        summary.payout_done
          ? `Committee month ${summary.cycle_no}. This month's committee has gone to ${summary.payout_member}.`
          : `Committee month ${summary.cycle_no}. This month's committee has not been given out yet.`
      }
      onRefresh={revise}
      actions={
        <Link href="/(app)/month" asChild>
          <Button variant="primary" icon="month">This month&rsquo;s work</Button>
        </Link>
      }
    >
      <View style={s.stats}>
        <StatCard
          label="In the account"
          value={money(summary.balance)}
          icon="cash-in"
          sub="Everyone's stake adds up to exactly this"
        />
        <StatCard
          label="Collected this month"
          value={`${summary.paid_count} of ${summary.member_count}`}
          icon={stillToPay ? "clock" : "check"}
          tone={stillToPay ? "warn" : "in"}
          sub={stillToPay ? `${money(shortBy)} still to come in` : "Everybody has paid"}
        />
        <StatCard
          label="Owed back"
          value={money(summary.total_outstanding)}
          icon="cash-out"
          tone={summary.total_outstanding > 0 ? "out" : "neutral"}
          sub="Across every withdrawal still being repaid"
        />
        <StatCard
          label="Safe to hand over"
          value={money(summary.max_safe)}
          icon={summary.max_safe >= summary.ceiling ? "check" : "warning"}
          tone={summary.max_safe >= summary.ceiling ? "in" : "warn"}
          sub={
            summary.max_safe >= summary.ceiling
              ? `The agreed ${money(summary.ceiling)} is within this`
              : `${money(summary.ceiling - summary.max_safe)} below the agreed ${money(summary.ceiling)}`
          }
        />
      </View>

      <SafePayoutPanel summary={summary} levers={levers} />

      <Card>
        <CardHeader
          title="The next three years"
          description="What the account does if the same amount goes out every month from here."
        />
        <View style={{ padding: space.lg }}>
          <ProjectionChart
            rows={atCeiling}
            safeRows={atSafe}
            buffer={summary.safety_buffer}
            proposedLabel={`At the agreed ${money(summary.ceiling)}`}
            safeLabel={`At ${money(summary.max_safe)}`}
          />
          <Link href="/(app)/projection" asChild>
            <Button variant="quiet" style={{ alignSelf: "flex-start", marginTop: space.sm, paddingHorizontal: 0 }}>
              Try other amounts
            </Button>
          </Link>
        </View>
      </Card>

      <Card>
        <CardHeader
          title="Whose turn it should be"
          description="Never taken it first, then longest since their last turn. A suggestion only — the committee decides this among themselves."
        />

        {queue.length === 0 ? (
          <EmptyState icon="members" title="No members yet" />
        ) : (
          queue.slice(0, 5).map((row) => (
            <DataRow key={row.id}>
              <View style={s.queueTop}>
                <View style={s.position}>
                  <Small muted={false} style={{ color: colors.textLight, fontWeight: "700" }}>
                    {row.queue_position}
                  </Small>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Link href={`/(app)/members/${row.id}`} style={s.name}>
                    {row.full_name}
                  </Link>
                  {row.turns_taken === 0 ? (
                    <Chip tone="in" icon="trophy">never taken it</Chip>
                  ) : (
                    <Small>
                      Month {row.last_payout_cycle}, {row.months_since} months ago
                    </Small>
                  )}
                </View>
                <View style={{ alignItems: "flex-end", gap: 2 }}>
                  <Small>His stake</Small>
                  <Money value={row.equity} tone="auto" bold />
                </View>
              </View>

              {row.outstanding > 0 ? (
                <View style={s.owes}>
                  <Icon name="cash-out" size={15} color={colors.out} />
                  <Small style={{ color: colors.out }}>
                    Still owes {money(row.outstanding)}
                  </Small>
                </View>
              ) : null}
            </DataRow>
          ))
        )}

        <View style={{ padding: space.md }}>
          <Link href="/(app)/members" asChild>
            <Button variant="quiet">{`All ${queue.length} members`}</Button>
          </Link>
        </View>
      </Card>

      <View style={s.links}>
        <Link href="/(app)/months" asChild>
          <Button icon="history" style={{ flex: 1 }}>Past months</Button>
        </Link>
        <Link href="/(app)/activity" asChild>
          <Button icon="activity" style={{ flex: 1 }}>Activity</Button>
        </Link>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  queueTop: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  position: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: colors.surfaceSunk,
    alignItems: "center", justifyContent: "center", marginTop: 2,
  },
  name: { fontSize: 16, fontWeight: "600", color: colors.primary },
  owes: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 34 },
  links: { flexDirection: "row", gap: space.sm },
});
