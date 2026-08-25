/**
 * The advice panel, and the reason this app exists rather than a spreadsheet.
 *
 * A committee like this one has a timing problem the bank balance cannot show.
 * Ten members means the turn comes round every ten months, but a withdrawal is
 * repaid over fifteen -- so for over a year, full-size payouts go out while the
 * repayment stream is still building up behind them, and the savings already
 * banked have to cover the gap. Half a million rupees in the account looks like
 * plenty right up to the month it is not.
 *
 * So the panel says three things, in this order: what is affordable now, when
 * and how badly the agreed amount breaks, and what would have to change. And it
 * says clearly that the squeeze is temporary, because "you can never afford
 * this" and "you cannot afford this yet" call for completely different
 * decisions.
 */
import { View, StyleSheet } from "react-native";
import { Body, Card, Heading, Icon, Notice, Small } from "../ui/index.js";
import { colors, space, radius, type, numeric } from "../../lib/theme.js";
import { money } from "../../lib/format-helpers.js";
import { monthName } from "../../lib/date-helpers.js";
import { Text } from "react-native";

export default function SafePayoutPanel({ summary, levers, style }) {
  if (!levers) return null;
  const affordable = levers.is_affordable;

  return (
    <Card style={style}>
      <View style={[s.head, { backgroundColor: affordable ? colors.inSoft : colors.outSoft }]}>
        <Icon
          name={affordable ? "check" : "warning"}
          size={22}
          color={affordable ? colors.in : colors.out}
        />
        <View style={{ flex: 1, gap: 6 }}>
          <Heading>
            {affordable
              ? `The agreed ${money(levers.ceiling)} is affordable`
              : `The agreed ${money(levers.ceiling)} is more than the committee can carry`}
          </Heading>

          <Body>
            {affordable ? (
              <>
                Handing over <Text style={s.figure}>{money(levers.ceiling)}</Text> every month leaves
                the account at its lowest on <Text style={s.figure}>{money(summary.trough)}</Text> in{" "}
                {monthName(summary.trough_month)} — still above the{" "}
                <Text style={numeric}>{money(summary.safety_buffer)}</Text> cushion.
              </>
            ) : (
              <>
                Keeping it up runs the account down to{" "}
                <Text style={[s.figure, { color: colors.danger }]}>{money(summary.trough)}</Text> by{" "}
                {monthName(summary.trough_month)}, about {summary.months_to_trough} months from now.
                The most it can afford each month is{" "}
                <Text style={s.figure}>{money(levers.max_payout_now)}</Text> —{" "}
                <Text style={numeric}>{money(levers.shortfall)}</Text> less.
              </>
            )}
          </Body>
        </View>
      </View>

      {!affordable ? (
        <View style={s.body}>
          <Body muted>
            This is a timing problem, not a shortage. With {summary.member_count} members the turn
            comes round every {summary.member_count} months, but a withdrawal is repaid over{" "}
            {summary.repayment_term} — so full-size payouts go out for over a year while the
            repayments behind them are still building up. Any one of these closes the gap:
          </Body>

          <View style={{ gap: space.sm }}>
            <Lever
              label="Hand over less"
              value={money(levers.max_payout_now)}
              note={`a month, instead of ${money(levers.ceiling)}. Nothing else changes.`}
            />

            {/* A lever that cannot reach says so in words. A bare dash beside
                two large figures reads as a broken card rather than an answer. */}
            <Lever
              label="Repay faster"
              value={levers.needed_term ? `${levers.needed_term} months` : null}
              note={
                levers.needed_term
                  ? `instead of ${summary.repayment_term}. That puts the installment at ` +
                    `${money(Math.ceil(levers.ceiling / levers.needed_term))} a month.`
                  : "Even repaying over the shortest sensible period does not close a gap this size."
              }
            />

            <Lever
              label="Everyone puts in more"
              value={levers.needed_contribution ? money(levers.needed_contribution) : null}
              note={
                levers.needed_contribution
                  ? `a month each, instead of ${money(summary.contribution_amount)} — ` +
                    `${money(levers.needed_contribution - summary.contribution_amount)} more per person.`
                  : "Closing this gap by contributions alone would mean paying in more each month " +
                    "than the withdrawal is worth."
              }
            />
          </View>

          <Notice icon="info">
            <Body>
              <Text style={{ fontWeight: "700" }}>And it is temporary.</Text> Once every member is
              repaying more than one withdrawal at a time, the repayments coming in each month add up
              to the whole payout going out, and the account grows by the month's contributions —{" "}
              <Text style={s.figure}>{money(levers.growth_after_ramp)}</Text> — whatever the payout
              is. The squeeze is the {levers.trough_step || summary.months_to_trough} months to{" "}
              {monthName(summary.trough_month)}, not forever. Getting through it at a lower amount is
              enough; it can be raised again afterwards.
            </Body>
          </Notice>
        </View>
      ) : null}
    </Card>
  );
}

function Lever({ label, value, note }) {
  return (
    <View style={s.lever}>
      <Small style={s.leverLabel} muted={false}>{label}</Small>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={[value ? s.leverValue : s.leverUnreachable, value ? numeric : null]}
      >
        {value ?? "Not on its own"}
      </Text>
      <Small>{note}</Small>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", gap: space.sm, padding: space.lg, alignItems: "flex-start" },
  body: { padding: space.lg, gap: space.md },
  figure: { fontWeight: "700", ...numeric },

  lever: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg,
    padding: space.md, gap: 2,
  },
  leverLabel: {
    fontSize: type.tiny, fontWeight: "700", color: colors.textLight,
    textTransform: "uppercase", letterSpacing: 0.4,
  },
  leverValue: { fontSize: type.display, fontWeight: "700", color: colors.heading },
  leverUnreachable: { fontSize: type.h2, fontWeight: "600", color: colors.textLight },
});
