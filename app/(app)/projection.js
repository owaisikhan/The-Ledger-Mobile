/**
 * The what-if screen.
 *
 * Change any of these and the whole projection is recalculated by the database
 * — the same statement that decides whether a withdrawal is allowed. That is
 * not a slogan: `sql/simulation.js` is compiled into the solvency trigger and
 * run as a query here, so a scenario that looks fine on this screen cannot be
 * refused when it is recorded.
 *
 * The desktop app puts these controls in a GET form so every scenario is a URL
 * and the back button walks through the ones already tried. A phone has no
 * address bar to write down, so the equivalent here is that the controls sit
 * above the chart and the agreed terms are always one tap away.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import Screen from "../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Cell, DataRow, Field, Icon, Input,
  MoneyInput, Money, Notice, Small,
} from "../../src/components/ui/index.js";
import { ProjectionChart } from "../../src/components/committee/index.js";
import { useLedger, useSession } from "../../src/lib/session.js";
import {
  getSettings, getDashboard, getWhatIfProjection, getMaxSafePayout, getPayoutLevers,
} from "../../src/db/data-service.js";
import { money } from "../../src/lib/format-helpers.js";
import { monthName } from "../../src/lib/date-helpers.js";
import { colors, space, numeric } from "../../src/lib/theme.js";
import { Text } from "react-native";

export default function ProjectionScreen() {
  const { revise } = useSession();

  const settings = useLedger(() => getSettings()).data;
  const [terms, setTerms] = useState(null);

  // The committee's own terms, until somebody changes one.
  const active = terms ?? (settings ? {
    payout: String(settings.max_payout_amount),
    contribution: String(settings.contribution_amount),
    term: String(settings.repayment_term_months),
    months: "36",
  } : null);

  const { data } = useLedger(() => {
    if (!active) return null;
    const months = Math.min(Math.max(Number(active.months) || 36, 6), 240);
    const maxSafe = getMaxSafePayout(months);
    return {
      summary: getDashboard(),
      levers: getPayoutLevers(),
      maxSafe,
      months,
      rows: getWhatIfProjection({
        months,
        payout: Number(active.payout) || 0,
        contribution: Number(active.contribution) || settings.contribution_amount,
        term: Number(active.term) || settings.repayment_term_months,
      }),
      safeRows: getWhatIfProjection({ months, payout: maxSafe }),
    };
  }, [active?.payout, active?.contribution, active?.term, active?.months]);

  if (!settings || !data) return <Screen title=" " />;

  const { summary, levers, maxSafe, rows, safeRows } = data;
  const lowest = rows.reduce((low, row) => (row.closing < low.closing ? row : low), rows[0]);
  const safe = lowest.closing >= settings.safety_buffer;
  const changed =
    Number(active.term) !== settings.repayment_term_months ||
    Number(active.contribution) !== settings.contribution_amount;

  const set = (key) => (value) => setTerms({ ...active, [key]: value });
  const reset = () => setTerms(null);

  return (
    <Screen
      title="What happens next"
      description="Change any of these and the whole projection is worked out again by the database — the same arithmetic that decides whether a withdrawal is allowed."
      onRefresh={revise}
    >
      <Card>
        <CardHeader title="Try some terms" />
        <View style={{ padding: space.lg, gap: space.md }}>
          <Field label="Handed over each month">
            <MoneyInput value={active.payout} onChangeText={set("payout")} />
          </Field>
          <Field label="Contribution, each person">
            <MoneyInput value={active.contribution} onChangeText={set("contribution")} />
          </Field>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Field label="Repaid over (months)" style={{ flex: 1 }}>
              <Input
                value={active.term}
                onChangeText={(v) => set("term")(v.replace(/[^\d]/g, ""))}
                keyboardType="number-pad"
              />
            </Field>
            <Field label="Look ahead (months)" style={{ flex: 1 }}>
              <Input
                value={active.months}
                onChangeText={(v) => set("months")(v.replace(/[^\d]/g, ""))}
                keyboardType="number-pad"
              />
            </Field>
          </View>

          <View style={s.shortcuts}>
            <Button small onPress={reset}>Back to the agreed terms</Button>
            <Button small onPress={() => setTerms({ ...active, payout: String(maxSafe) })}>
              {`Try the safe amount · ${money(maxSafe)}`}
            </Button>
            {levers.needed_term ? (
              <Button
                small
                onPress={() => setTerms({
                  ...active,
                  payout: String(settings.max_payout_amount),
                  term: String(levers.needed_term),
                })}
              >
                {`Try a ${levers.needed_term}-month repayment`}
              </Button>
            ) : null}
          </View>
        </View>
      </Card>

      <Notice
        tone={safe ? "in" : "danger"}
        icon={safe ? "check" : "warning"}
        title={safe ? "These terms hold" : "These terms break the committee"}
      >
        <Body>
          Handing over <Text style={s.figure}>{money(Number(active.payout) || 0)}</Text> a month
          {changed ? (
            <>
              , with everyone contributing{" "}
              <Text style={numeric}>{money(Number(active.contribution))}</Text> and withdrawals
              repaid over {active.term} months,
            </>
          ) : null}{" "}
          takes the account to a low of{" "}
          <Text style={[s.figure, !safe && { color: colors.danger }]}>{money(lowest.closing)}</Text>{" "}
          in {monthName(lowest.period_month)} — {safe ? "above" : "below"} the{" "}
          <Text style={numeric}>{money(settings.safety_buffer)}</Text> cushion.
        </Body>
        {!safe ? (
          <Body>
            On the terms actually agreed, the most it can afford is{" "}
            <Text style={s.figure}>{money(maxSafe)}</Text> a month.
          </Body>
        ) : null}
      </Notice>

      <Card>
        <View style={{ padding: space.lg }}>
          <ProjectionChart
            rows={rows}
            safeRows={safeRows}
            buffer={settings.safety_buffer}
            proposedLabel={`At ${money(Number(active.payout) || 0)}${changed ? " on these terms" : ""}`}
            safeLabel={`At ${money(maxSafe)} on the agreed terms`}
            height={230}
          />
        </View>
      </Card>

      {/* The same figures as a list. The chart is never the only way to read
          them, and this is the version that gets checked against a bank slip. */}
      <Card>
        <CardHeader
          title="Month by month"
          description={`Month ${summary.cycle_no} onwards. The first row counts only what is still to come in this month — what has already been recorded is in the opening figure.`}
        />
        {rows.map((row) => {
          const low = row.closing < settings.safety_buffer;
          return (
            <DataRow
              key={row.step}
              style={low ? { backgroundColor: colors.dangerSoft } : null}
            >
              <View style={s.top}>
                <Body style={{ fontWeight: "600", flex: 1 }}>
                  {monthName(row.period_month)}
                  <Small>{`   month ${row.cycle_no}`}</Small>
                </Body>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  {low ? <Icon name="warning" size={15} color={colors.danger} /> : null}
                  <Money value={row.closing} bold tone={low ? "danger" : undefined} />
                </View>
              </View>

              <View style={s.figures}>
                <Cell label="Opening"><Money value={row.opening} /></Cell>
                <Cell label="In" align="right">
                  <Money value={row.contributions + row.repayments} tone="in" />
                </Cell>
                <Cell label="Out" align="right">
                  {row.payout > 0 ? <Money value={row.payout} tone="out" /> : <Body muted>—</Body>}
                </Cell>
              </View>
            </DataRow>
          );
        })}
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  shortcuts: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  figure: { fontWeight: "700", ...numeric },
  top: { flexDirection: "row", alignItems: "center", gap: space.sm },
  figures: { flexDirection: "row", gap: space.sm },
});
