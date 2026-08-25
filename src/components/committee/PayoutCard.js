/**
 * The month's one big decision: who gets the committee, and how much.
 *
 * The reason box does not exist until the database has actually refused
 * something. That ordering is the whole design: a manager cannot push past a
 * solvency refusal without first being told, in a sentence, exactly what he is
 * pushing past -- which month the account runs down to what, and what it could
 * afford instead. Then the reason he types is kept on the entry for good and
 * reprinted on the month's summary for the other nine to read.
 *
 * Overdrawing is a different matter and no box appears for it, because the
 * money is simply not in the account. `overridable` comes back from the write
 * layer, which reads it off the refusal code the trigger raised -- the screen
 * never decides that for itself.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  Body, Button, Card, Chip, Dialog, Field, Heading, Icon, Input,
  MoneyInput, Notice, Small,
} from "../ui/index.js";
import { colors, space, radius, type, numeric } from "../../lib/theme.js";
import { money, roundDownTo } from "../../lib/format-helpers.js";
import { recordPayout } from "../../db/actions.js";

export default function PayoutCard({
  members, cycleNo, maxSafe, ceiling, term, contribution, roundingStep = 500,
  readOnly, onDone,
}) {
  const suggested = members[0];

  const [memberId, setMemberId] = useState(suggested?.id ?? null);
  const [amount, setAmount] = useState(String(Math.min(maxSafe || ceiling, ceiling)));
  const [note, setNote] = useState("");
  const [override, setOverride] = useState("");
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);
  const [picking, setPicking] = useState(false);

  const typed = Number(amount) || 0;
  const refused = state?.ok === false && state?.refused;
  const canOverride = refused && state.overridable;
  const chosen = members.find((m) => m.id === memberId);

  const presets = [
    { value: maxSafe, label: "Most it can afford" },
    { value: ceiling, label: "The agreed amount" },
    { value: roundDownTo(ceiling * 0.75, roundingStep), label: "Three quarters" },
    { value: roundDownTo(ceiling * 0.5, roundingStep), label: "Half" },
  ]
    .filter((o) => o.value > 0)
    .filter((o, i, all) => all.findIndex((x) => x.value === o.value) === i);

  function submit() {
    setPending(true);
    // Synchronous underneath, but the spinner has to get a frame to paint on.
    setTimeout(() => {
      const result = recordPayout({
        memberId, amount, cycleNo, note,
        overrideReason: canOverride ? override : null,
      });
      setState(result);
      setPending(false);
      if (result.ok) {
        setOverride("");
        onDone?.();
      }
    }, 0);
  }

  return (
    <Card>
      <View style={s.head}>
        <Heading>Give this month&rsquo;s committee</Heading>
        <Body muted style={{ marginTop: 4 }}>
          The account can afford <Text style={s.figure}>{money(maxSafe)}</Text> a month on its
          present course{maxSafe < ceiling ? ` — below the agreed ${money(ceiling)}` : ""}.
        </Body>
      </View>

      <View style={s.body}>
        <Field label="Who is getting it">
          <Button
            variant="default"
            icon="person"
            onPress={() => setPicking(true)}
            disabled={readOnly}
            style={{ justifyContent: "flex-start" }}
          >
            {chosen ? chosen.full_name : "Choose a member…"}
          </Button>
          {chosen ? (
            <Small>
              {chosen.turns_taken === 0
                ? "Never taken it."
                : `Last took it in month ${chosen.last_payout_cycle}.`}
              {chosen.outstanding > 0 ? ` Still owes ${money(chosen.outstanding)}.` : ""}
            </Small>
          ) : null}
        </Field>

        <Field label="How much">
          <MoneyInput value={amount} onChangeText={setAmount} editable={!readOnly} />
        </Field>

        <View style={s.presets}>
          {presets.map((option) => {
            const active = typed === Math.round(option.value);
            return (
              <Button
                key={option.label}
                small
                variant="default"
                disabled={readOnly}
                onPress={() => setAmount(String(Math.round(option.value)))}
                style={active ? { borderColor: colors.primary, backgroundColor: colors.primarySoft } : null}
              >
                {`${option.label} · ${money(option.value)}`}
              </Button>
            );
          })}
        </View>

        <Field label="Note" hint="Optional">
          <Input value={note} onChangeText={setNote} placeholder="Anything worth remembering" editable={!readOnly} />
        </Field>

        {/* What this actually commits the man to, before anybody presses
            anything. It is the question he will ask out loud. */}
        {typed > 0 && chosen ? (
          <Notice icon="info">
            <Body>
              {chosen.full_name} would repay{" "}
              <Text style={s.figure}>{money(Math.ceil(typed / term))}</Text> a month for {term}{" "}
              months, on top of his <Text style={numeric}>{money(contribution)}</Text> contribution —
              so <Text style={s.figure}>{money(Math.ceil(typed / term) + contribution)}</Text> a
              month in total. He can pay more than that whenever he likes, and finish sooner.
            </Body>
          </Notice>
        ) : null}

        {refused ? (
          <View style={s.refusal}>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <Icon name={canOverride ? "warning" : "blocked"} size={20} color={colors.danger} />
              <Body style={{ flex: 1, color: colors.danger }}>{state.message}</Body>
            </View>

            {canOverride ? (
              <Field
                label="To go ahead anyway, say why"
                hint="This is kept on the entry permanently and printed on the month's summary, so the other members can see it was a decision and not a slip."
              >
                <Input
                  value={override}
                  onChangeText={setOverride}
                  multiline
                  numberOfLines={3}
                  placeholder="e.g. Members voted on 12 Aug to keep the amount at 145,000 this month"
                  style={{ minHeight: 76, textAlignVertical: "top" }}
                />
              </Field>
            ) : null}
          </View>
        ) : null}

        {state?.ok ? <Notice tone="in" icon="check">{state.message}</Notice> : null}
      </View>

      <View style={s.foot}>
        <Small style={{ flex: 1 }}>
          {readOnly ? "You are signed in as a viewer." : "Nothing is recorded until you press this."}
        </Small>
        <Button
          variant={canOverride ? "danger" : "primary"}
          onPress={submit}
          pending={pending}
          pendingLabel="Recording…"
          disabled={readOnly || !memberId || typed <= 0 || (canOverride && override.trim().length < 5)}
        >
          {canOverride ? "Record it anyway" : "Record the withdrawal"}
        </Button>
      </View>

      <Dialog
        open={picking}
        onClose={() => setPicking(false)}
        title="Who is getting it"
        description="Never taken it first, then longest since their last turn. A suggestion only — the committee decides this among themselves."
        dismissable
      >
        {members.map((m) => (
          <Button
            key={m.id}
            variant={m.id === memberId ? "primary" : "default"}
            full
            style={{ justifyContent: "flex-start" }}
            onPress={() => { setMemberId(m.id); setPicking(false); }}
          >
            {`${m.queue_position}.  ${m.full_name}`}
          </Button>
        ))}
      </Dialog>
    </Card>
  );
}

const s = StyleSheet.create({
  head: { padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  body: { padding: space.lg, gap: space.md },
  foot: {
    flexDirection: "row", alignItems: "center", gap: space.md,
    padding: space.lg, borderTopWidth: 1, borderTopColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  figure: { fontWeight: "700", ...numeric },
  refusal: {
    backgroundColor: colors.dangerSoft, borderRadius: radius.lg,
    padding: space.md, gap: space.md,
  },
});
