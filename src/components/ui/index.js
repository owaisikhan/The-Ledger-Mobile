/**
 * The pieces that know nothing about committees.
 *
 * Nothing in this file may mention a member, a withdrawal or a cycle. When a
 * component here starts needing to, it belongs in `../committee/` instead --
 * that boundary is what keeps the two apart, and it has been worth having in
 * every project this layout came from.
 */
import { useState } from "react";
import {
  ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import Icon from "./Icon.js";
import { colors, type, space, radius, shadow, numeric, TOUCH_TARGET } from "../../lib/theme.js";
import { money as formatMoney } from "../../lib/format-helpers.js";

export { default as Icon } from "./Icon.js";

/* ----------------------------------------------------------------- text -- */

export function Title({ children, style }) {
  return <Text style={[s.title, style]}>{children}</Text>;
}

export function Heading({ children, style }) {
  return <Text style={[s.heading, style]}>{children}</Text>;
}

export function Body({ children, style, muted = false, numberOfLines }) {
  return (
    <Text numberOfLines={numberOfLines} style={[s.body, muted && s.muted, style]}>
      {children}
    </Text>
  );
}

export function Small({ children, style, muted = true }) {
  return <Text style={[s.small, muted && s.muted, style]}>{children}</Text>;
}

export function Label({ children }) {
  return <Text style={s.label}>{children}</Text>;
}

export function Hint({ children, tone }) {
  return <Text style={[s.hint, tone === "danger" && { color: colors.danger }]}>{children}</Text>;
}

/* ---------------------------------------------------------------- money -- */

/**
 * A figure never wraps, truncates or clips.
 *
 * "Rs 2,500,000" breaking after the "Rs" reads for a moment as two figures.
 * `numberOfLines={1}` plus `adjustsFontSizeToFit` holds it on one line and lets
 * the type give way instead -- on a phone there is no wider layout to fall back
 * to, so shrinking the glyphs is the only honest option left.
 */
export function Money({ value, tone, style, size, signed = false, bold = false }) {
  const n = Number(value ?? 0);
  const colour =
    tone === "in" ? colors.in
    : tone === "out" ? colors.out
    : tone === "auto" ? (n < 0 ? colors.out : colors.text)
    : tone === "danger" ? colors.danger
    : undefined;

  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      style={[
        s.body, numeric,
        bold && { fontWeight: "700" },
        size ? { fontSize: size } : null,
        colour ? { color: colour } : null,
        style,
      ]}
    >
      {signed && n > 0 ? "+" : ""}{formatMoney(n)}
    </Text>
  );
}

/**
 * A figure with the arrow that says which way the money went.
 *
 * The arrow is not decoration: colour is never the only cue in this app, and
 * green-versus-amber on a cheap screen in sunlight is exactly the pair that
 * stops being distinguishable.
 */
export function Flow({ value, direction, bold }) {
  const inbound = direction === "in";
  return (
    <View style={s.row}>
      <Icon name={inbound ? "cash-in" : "cash-out"} size={16} color={inbound ? colors.in : colors.out} />
      <Money value={value} tone={inbound ? "in" : "out"} bold={bold} />
    </View>
  );
}

/* ---------------------------------------------------------------- shell -- */

export function Card({ children, style, flat = false }) {
  return <View style={[s.card, !flat && shadow.card, style]}>{children}</View>;
}

export function CardHeader({ title, description, right }) {
  return (
    <View style={s.cardHeader}>
      <View style={{ flex: 1 }}>
        <Heading>{title}</Heading>
        {description ? <Body muted style={{ marginTop: 4 }}>{description}</Body> : null}
      </View>
      {right}
    </View>
  );
}

export function Divider({ style }) {
  return <View style={[s.divider, style]} />;
}

export function Row({ children, style, gap = space.sm }) {
  return <View style={[s.row, { gap }, style]}>{children}</View>;
}

/**
 * A statistic.
 *
 * The data is bigger than the chrome. A figure somebody verifies is never
 * smaller than the label describing it -- getting that backwards is the most
 * common readability failure there is.
 */
export function StatCard({ label, value, sub, icon, tone = "neutral", style }) {
  const accent =
    tone === "in" ? colors.in
    : tone === "out" ? colors.out
    : tone === "warn" ? colors.warning
    : tone === "danger" ? colors.danger
    : colors.textLight;

  return (
    <View style={[s.stat, style]}>
      <View style={s.statTop}>
        {icon ? <Icon name={icon} size={17} color={accent} /> : null}
        <Text style={s.statLabel} numberOfLines={2}>{label}</Text>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={[s.statValue, numeric, tone === "danger" && { color: colors.danger }]}
      >
        {value}
      </Text>
      {sub ? <Text style={s.statSub}>{sub}</Text> : null}
    </View>
  );
}

/** A status, which is always a colour AND a word. */
export function Chip({ children, tone = "quiet", icon }) {
  const palette = {
    in: [colors.inSoft, colors.in],
    out: [colors.outSoft, colors.out],
    warn: [colors.warningSoft, colors.warning],
    danger: [colors.dangerSoft, colors.danger],
    primary: [colors.primarySoft, colors.primary],
    quiet: [colors.surfaceSunk, colors.textLight],
  }[tone] ?? [colors.surfaceSunk, colors.textLight];

  return (
    <View style={[s.chip, { backgroundColor: palette[0] }]}>
      {icon ? <Icon name={icon} size={14} color={palette[1]} /> : null}
      <Text style={[s.chipText, { color: palette[1] }]}>{children}</Text>
    </View>
  );
}

/** A panel that carries a whole message -- a refusal, a reassurance, a note. */
export function Notice({ tone = "info", icon, title, children, style }) {
  const palette = {
    info: [colors.surfaceAlt, colors.textLight],
    in: [colors.inSoft, colors.in],
    out: [colors.outSoft, colors.out],
    warn: [colors.warningSoft, colors.warning],
    danger: [colors.dangerSoft, colors.danger],
  }[tone] ?? [colors.surfaceAlt, colors.textLight];

  return (
    <View style={[s.notice, { backgroundColor: palette[0] }, style]}>
      {icon ? <Icon name={icon} size={20} color={palette[1]} /> : null}
      <View style={{ flex: 1, gap: 4 }}>
        {title ? <Text style={[s.heading, { fontSize: type.h3 }]}>{title}</Text> : null}
        {typeof children === "string" ? <Body>{children}</Body> : children}
      </View>
    </View>
  );
}

export function EmptyState({ icon = "info", title, children }) {
  return (
    <View style={s.empty}>
      <Icon name={icon} size={28} color={colors.borderStrong} />
      <Heading style={{ marginTop: space.sm }}>{title}</Heading>
      {children ? <Body muted style={{ textAlign: "center", marginTop: 4 }}>{children}</Body> : null}
    </View>
  );
}

/* -------------------------------------------------------------- buttons -- */

export function Button({
  children, onPress, variant = "default", icon, disabled, pending,
  pendingLabel = "Working…", style, full = false, small = false,
}) {
  const palettes = {
    default: { bg: colors.surface, fg: colors.text, border: colors.border },
    primary: { bg: colors.primary, fg: colors.white, border: "transparent" },
    danger: { bg: colors.danger, fg: colors.white, border: "transparent" },
    quiet: { bg: "transparent", fg: colors.primary, border: "transparent" },
  };
  const p = palettes[variant] ?? palettes.default;
  const off = disabled || pending;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(off), busy: Boolean(pending) }}
      style={({ pressed }) => [
        s.button,
        small && s.buttonSmall,
        { backgroundColor: p.bg, borderColor: p.border },
        full && { alignSelf: "stretch" },
        // No hover on a phone, so pressed is the only feedback there is.
        pressed && { opacity: 0.7 },
        off && { opacity: 0.5 },
        style,
      ]}
    >
      {/* Every control that waits says so. A round trip with no feedback looks
          frozen, and the natural response is to press it again -- which on this
          screen queues a second write. */}
      {pending ? <ActivityIndicator size="small" color={p.fg} /> : null}
      {!pending && icon ? <Icon name={icon} size={small ? 16 : 19} color={p.fg} /> : null}
      {/* A label shrinks a little rather than truncating. "Back up now"
          arriving as "Back up …" is a control that no longer says what it does,
          and it happens the moment two buttons share a row on a small screen. */}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={[s.buttonText, small && { fontSize: type.small }, { color: p.fg }]}
      >
        {pending ? pendingLabel : children}
      </Text>
    </Pressable>
  );
}

/** An icon on its own always carries its own label. */
export function IconButton({ name, label, onPress, tone = "quiet", disabled, size = 20 }) {
  const colour = tone === "danger" ? colors.danger : tone === "primary" ? colors.primary : colors.textLight;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [s.iconButton, pressed && { opacity: 0.6 }, disabled && { opacity: 0.4 }]}
    >
      <Icon name={name} size={size} color={colour} />
    </Pressable>
  );
}

/* ---------------------------------------------------------------- forms -- */

export function Field({ label, hint, children, style }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? <Label>{label}</Label> : null}
      {children}
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  );
}

export function Input({ style, invalid, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={colors.textLight}
      {...props}
      onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
      style={[
        s.input,
        focused && { borderColor: colors.primary },
        invalid && { borderColor: colors.danger },
        props.editable === false && { backgroundColor: colors.surfaceSunk },
        style,
      ]}
    />
  );
}

/**
 * A money field.
 *
 * `decimal-pad` rather than `numeric`: it is the keyboard with the big digits
 * and no letters, which is what somebody wants when copying a figure off a bank
 * slip. Everything in this app is whole rupees, so there is nothing after the
 * point to type -- but the pad without a decimal key is `number-pad`, which on
 * several Android keyboards is the cramped one.
 */
export function MoneyInput({ value, onChangeText, ...props }) {
  return (
    <Input
      keyboardType="decimal-pad"
      inputMode="numeric"
      value={value}
      onChangeText={(text) => onChangeText?.(text.replace(/[^\d]/g, ""))}
      style={[numeric, { fontSize: type.h3 }]}
      {...props}
    />
  );
}

/** A picker with the options laid out, because a phone <select> hides them. */
export function Choice({ options, value, onChange, columns = false }) {
  return (
    <View style={[s.choice, columns && { flexDirection: "column" }]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              s.choiceOption,
              active && { borderColor: colors.primary, backgroundColor: colors.primarySoft },
              pressed && { opacity: 0.7 },
              columns && { width: "100%" },
            ]}
          >
            {/* The tick, not just the fill: a selected option must survive a
                screen nobody can see the tint on. */}
            {active ? <Icon name="check" size={15} color={colors.primary} /> : null}
            <Text style={[s.choiceText, active && { color: colors.primary, fontWeight: "600" }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FormMessage({ state, style }) {
  if (!state?.message) return null;
  return (
    <Notice
      tone={state.ok ? "in" : "danger"}
      icon={state.ok ? "check" : "warning"}
      style={style}
    >
      {state.message}
    </Notice>
  );
}

/* --------------------------------------------------------------- dialog -- */

/**
 * Three things every dialog in this app does, each learned the hard way on the
 * desktop and each still true here:
 *
 * - **No tap-outside-to-close on anything holding a form.** A stray touch while
 *   scrolling a list inside it is indistinguishable from a deliberate dismissal,
 *   and it throws away everything typed.
 * - **A refusal keeps it open.** Most of what this app does can be turned down
 *   by the database, and the sentence explaining why is the only part of the
 *   interaction that matters. Close on `ok`, never on submit.
 * - **Destructive actions confirm in a dialog, never inline.** An inline "are
 *   you sure?" grows the row and shoves every row below it down the screen, so
 *   the thing being aimed at moves while the question is being read.
 */
export function Dialog({ open, onClose, title, description, children, footer, dismissable = false }) {
  return (
    <Modal
      visible={open}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={s.backdrop}>
        {dismissable ? (
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        ) : null}

        <View style={s.sheet}>
          <View style={s.sheetGrip} />
          <View style={s.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Title style={{ fontSize: type.h2 }}>{title}</Title>
              {description ? <Body muted style={{ marginTop: 4 }}>{description}</Body> : null}
            </View>
            <IconButton name="cross" label="Close" onPress={onClose} />
          </View>

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={s.sheetBody}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>

          {footer ? <View style={s.sheetFooter}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

/* ---------------------------------------------------------------- table -- */

/**
 * A table on a phone is a list of cards.
 *
 * The desktop app scrolls its tables sideways inside their own box. That works
 * with a mouse and a 1200px window; on a 360dp screen a five-column table is
 * six columns of nothing legible. So a row becomes a card with its figures
 * labelled, which is the same information without the horizontal scroll that
 * hides a column under a pinned one.
 */
export function DataRow({ onPress, children, style, muted = false }) {
  const content = (
    <View style={[s.dataRow, muted && { opacity: 0.55 }, style]}>{children}</View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {content}
    </Pressable>
  );
}

/** A labelled figure inside a row card. The label is always present. */
export function Cell({ label, children, align = "left", flex = 1 }) {
  return (
    <View style={{ flex, alignItems: align === "right" ? "flex-end" : "flex-start", gap: 2 }}>
      {/* Two lines, not one. Three of these across a 360dp screen truncates
          "Owes in total" to "OWES IN TO…", which is a figure with no label --
          the same failure as a colour with no word beside it. */}
      <Text
        style={[s.cellLabel, align === "right" && { textAlign: "right" }]}
        numberOfLines={2}
      >
        {label}
      </Text>
      {typeof children === "string" ? <Body>{children}</Body> : children}
    </View>
  );
}

export function KeyValue({ label, children, style }) {
  return (
    <View style={[s.keyValue, style]}>
      <Text style={s.cellLabel}>{label}</Text>
      <View style={{ flexShrink: 1, alignItems: "flex-end" }}>
        {typeof children === "string" ? <Body>{children}</Body> : children}
      </View>
    </View>
  );
}

/* --------------------------------------------------------------- styles -- */

const s = StyleSheet.create({
  title: { fontSize: type.h1, fontWeight: "700", color: colors.heading, letterSpacing: -0.4 },
  heading: { fontSize: type.h2, fontWeight: "600", color: colors.heading, letterSpacing: -0.2 },
  body: { fontSize: type.body, color: colors.text, lineHeight: type.body * 1.45 },
  small: { fontSize: type.small, color: colors.text, lineHeight: type.small * 1.4 },
  muted: { color: colors.textLight },
  label: { fontSize: type.small, fontWeight: "600", color: colors.textLight },
  hint: { fontSize: type.small, color: colors.textLight, lineHeight: type.small * 1.4 },

  row: { flexDirection: "row", alignItems: "center", gap: space.sm },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row", alignItems: "flex-start", gap: space.md,
    paddingHorizontal: space.lg, paddingVertical: space.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  divider: { height: 1, backgroundColor: colors.border },

  stat: {
    flex: 1, minWidth: 150,
    backgroundColor: colors.surface,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
    padding: space.md, gap: 2,
  },
  statTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  statLabel: { flex: 1, fontSize: type.tiny, fontWeight: "600", color: colors.textLight, textTransform: "uppercase", letterSpacing: 0.4 },
  statValue: { fontSize: type.h1, fontWeight: "700", color: colors.heading, marginTop: 2 },
  statSub: { fontSize: type.small, color: colors.textLight, lineHeight: type.small * 1.35 },

  chip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: radius.pill, alignSelf: "flex-start",
  },
  chipText: { fontSize: type.small, fontWeight: "600" },

  notice: {
    flexDirection: "row", gap: space.sm, alignItems: "flex-start",
    padding: space.md, borderRadius: radius.lg,
  },

  empty: { alignItems: "center", paddingVertical: space.xxl, paddingHorizontal: space.lg },

  button: {
    minHeight: TOUCH_TARGET,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm,
    paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1,
  },
  buttonSmall: { minHeight: 38, paddingHorizontal: space.md, borderRadius: radius.sm },
  buttonText: { fontSize: type.body, fontWeight: "600" },

  iconButton: {
    minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET,
    alignItems: "center", justifyContent: "center",
  },

  input: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    paddingHorizontal: space.md, paddingVertical: space.sm,
    fontSize: type.body, color: colors.text, backgroundColor: colors.surface,
  },

  choice: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  choiceOption: {
    minHeight: 42,
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: space.md, paddingVertical: space.sm,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  choiceText: { fontSize: type.small, color: colors.text, fontWeight: "500" },

  backdrop: { flex: 1, backgroundColor: "rgba(20,24,15,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    maxHeight: "92%", paddingBottom: space.lg,
  },
  sheetGrip: {
    width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border,
    alignSelf: "center", marginTop: space.sm,
  },
  sheetHeader: {
    flexDirection: "row", alignItems: "flex-start", gap: space.sm,
    paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm,
  },
  sheetBody: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
  sheetFooter: {
    flexDirection: "row", gap: space.sm, justifyContent: "flex-end",
    paddingHorizontal: space.lg, paddingTop: space.md,
    borderTopWidth: 1, borderTopColor: colors.border,
  },

  dataRow: {
    paddingHorizontal: space.lg, paddingVertical: space.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
    gap: space.sm,
  },
  cellLabel: {
    fontSize: type.tiny, color: colors.textLight,
    textTransform: "uppercase", letterSpacing: 0.4, fontWeight: "600",
  },
  keyValue: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    gap: space.md, paddingVertical: space.sm,
  },
});
