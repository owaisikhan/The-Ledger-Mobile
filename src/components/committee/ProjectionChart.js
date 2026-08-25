/**
 * The fund, month by month.
 *
 * Two lines: what the account does at the amount being considered, and what it
 * does at the largest amount it can actually carry. The cushion is a dashed
 * rule across both, and anything below it is shaded -- because the one thing
 * this chart has to communicate is not a trend, it is a threshold being
 * crossed, and roughly when.
 *
 * The chart is never the only way to read these figures. Every screen that
 * draws it also lists the months underneath, and that table is the version
 * somebody checks against a bank slip. A chart on a 360dp screen is for the
 * shape of the thing; the numbers are for the numbers.
 */
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { colors, type, space, radius } from "../../lib/theme.js";
import { monthShort } from "../../lib/date-helpers.js";
import { group } from "../../lib/format-helpers.js";

/** "1,240,000" is too wide for an axis on a phone. "12.4L" is not. */
function axisLabel(value) {
  const n = Math.round(value);
  const abs = Math.abs(n);
  if (abs >= 100000) return `${(n / 100000).toFixed(abs >= 1000000 ? 0 : 1)}L`;
  if (abs >= 1000) return `${Math.round(n / 1000)}k`;
  return group(n);
}

/*
 * The chart is drawn in its own fixed coordinate space and scaled to whatever
 * width it is given, rather than measured.
 *
 * Measuring is the obvious approach and it is worse in three ways. `onLayout`
 * does not fire until after the first paint, so the chart flashes empty every
 * time the dashboard opens; the fallback width before it fires is a guess, and
 * a guess that is too wide overflows the card while one that is too narrow
 * draws a chart floating in white space; and a static render never fires
 * `onLayout` at all, so the chart cannot be photographed.
 *
 * A viewBox has none of those problems. The SVG fills its container exactly, on
 * any screen, on the first frame. The cost is that the type inside scales with
 * it -- so the labels are set a little larger than they would otherwise be, and
 * everything outside the SVG (the legend, the caption) is ordinary text at the
 * app's own sizes.
 */
const BOX = { width: 320, height: 210 };
const PAD = { top: 16, right: 12, bottom: 26, left: 50 };

export default function ProjectionChart({
  rows, safeRows, buffer = 0, proposedLabel, safeLabel, height = 210,
}) {
  if (!rows?.length) return <View style={{ height }} />;

  const series = [rows, safeRows?.length ? safeRows : null].filter(Boolean);
  const values = series.flatMap((set) => set.map((r) => r.closing)).concat(buffer, 0);

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = Math.max(rawMax - rawMin, 1);
  const min = rawMin - span * 0.08;
  const max = rawMax + span * 0.08;

  const innerW = BOX.width - PAD.left - PAD.right;
  const innerH = BOX.height - PAD.top - PAD.bottom;

  const x = (step) => PAD.left + ((step - 1) / Math.max(rows.length - 1, 1)) * innerW;
  const y = (value) => PAD.top + (1 - (value - min) / (max - min)) * innerH;

  const line = (set) =>
    set.map((r, i) => `${i === 0 ? "M" : "L"}${x(r.step).toFixed(1)},${y(r.closing).toFixed(1)}`).join(" ");

  const bufferY = y(buffer);
  const zeroY = y(0);

  // The months worth labelling: the first, the last, and the trough -- which is
  // the whole reason anybody is looking at this.
  //
  // The trough is dropped when it sits too close to one of the other two.
  // Overlapping month labels are unreadable, and the caption underneath names
  // the trough month in words anyway, so nothing is lost by leaving it off.
  const trough = rows.reduce((low, r) => (r.closing < low.closing ? r : low), rows[0]);
  const first = rows[0];
  const last = rows[rows.length - 1];

  // Compared at their CLAMPED positions, not their true ones. A label at the
  // very start of the chart is pushed inwards so it does not hang off the edge,
  // which eats into the gap — so measuring the unclamped distance says there is
  // room when there is not.
  const MIN_GAP = 56;
  const labelX = (step) =>
    Math.min(Math.max(x(step), PAD.left + 16), BOX.width - PAD.right - 16);

  const roomForTrough =
    Math.abs(labelX(trough.step) - labelX(first.step)) > MIN_GAP &&
    Math.abs(labelX(trough.step) - labelX(last.step)) > MIN_GAP;

  const ticks = [first, ...(roomForTrough ? [trough] : []), last]
    .filter((r, i, all) => all.findIndex((o) => o.step === r.step) === i);

  const breaches = trough.closing < buffer;

  return (
    <View>
      <Svg
        width="100%"
        height={height}
        viewBox={`0 0 ${BOX.width} ${BOX.height}`}
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Everything below the cushion, shaded. The threshold is the message. */}
        {bufferY < PAD.top + innerH ? (
          <Rect
            x={PAD.left} y={bufferY}
            width={innerW} height={Math.max(PAD.top + innerH - bufferY, 0)}
            fill={colors.dangerSoft}
          />
        ) : null}

        <Line
          x1={PAD.left} y1={bufferY} x2={BOX.width - PAD.right} y2={bufferY}
          stroke={colors.danger} strokeWidth={1} strokeDasharray="5 4"
        />
        {/* Right-hand end, not the left: the curve descends through the left
            of this chart on its way to the trough, and a label sitting there
            lands on top of it. */}
        <SvgText
          x={BOX.width - PAD.right} y={bufferY - 5}
          fontSize={11} fill={colors.danger} textAnchor="end"
        >
          cushion {axisLabel(buffer)}
        </SvgText>

        {/* Zero, but only when it is actually on the chart -- an axis line for a
            value the fund never approaches is noise. */}
        {min < 0 && max > 0 ? (
          <Line
            x1={PAD.left} y1={zeroY} x2={BOX.width - PAD.right} y2={zeroY}
            stroke={colors.borderStrong} strokeWidth={1}
          />
        ) : null}

        {[max, (max + min) / 2, min].map((value, i) => (
          <SvgText
            key={i}
            x={PAD.left - 6} y={y(value) + 3.5}
            fontSize={11} fill={colors.textLight} textAnchor="end"
          >
            {axisLabel(value)}
          </SvgText>
        ))}

        {safeRows?.length ? (
          <Path d={line(safeRows)} stroke={colors.in} strokeWidth={1.6} fill="none" strokeDasharray="4 3" />
        ) : null}

        <Path
          d={line(rows)}
          stroke={breaches ? colors.danger : colors.primary}
          strokeWidth={2.4} fill="none"
          strokeLinejoin="round" strokeLinecap="round"
        />

        <G>
          <Circle
            cx={x(trough.step)} cy={y(trough.closing)} r={4}
            fill={breaches ? colors.danger : colors.primary}
            stroke={colors.surface} strokeWidth={1.5}
          />
        </G>

        {ticks.map((r) => (
          <SvgText
            key={r.step}
            x={labelX(r.step)}
            y={BOX.height - 8}
            fontSize={11} fill={colors.textLight} textAnchor="middle"
          >
            {monthShort(r.period_month)}
          </SvgText>
        ))}
      </Svg>

      {/* A legend, because two lines and a shaded band need saying in words. */}
      <View style={s.legend}>
        <Key colour={breaches ? colors.danger : colors.primary} label={proposedLabel} solid />
        {safeRows?.length && safeLabel ? <Key colour={colors.in} label={safeLabel} /> : null}
      </View>

      <Text style={s.caption}>
        Lowest point {group(trough.closing)} in {monthShort(trough.period_month)}
        {breaches ? " — below the cushion" : " — above the cushion"}.
      </Text>
    </View>
  );
}

function Key({ colour, label, solid = false }) {
  return (
    <View style={s.key}>
      <View
        style={[
          s.swatch,
          { backgroundColor: solid ? colour : "transparent", borderColor: colour },
          !solid && { borderStyle: "dashed", borderWidth: 1.5, height: 0, marginTop: 5 },
        ]}
      />
      <Text style={s.keyText} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space.md, marginTop: space.sm },
  key: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  swatch: { width: 16, height: 3, borderRadius: radius.pill, borderWidth: 0 },
  keyText: { fontSize: type.tiny, color: colors.textLight, flexShrink: 1 },
  caption: { fontSize: type.small, color: colors.textLight, marginTop: 6, lineHeight: type.small * 1.4 },
});
