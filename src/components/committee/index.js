/**
 * Everything that knows what a committee is.
 *
 * The other half of the boundary described in `../ui/index.js`. A component in
 * here may talk about members, withdrawals, cycles and refusals; a component in
 * `ui/` may not.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  Body, Button, Chip, Dialog, Field, Icon, Input, MoneyInput, Money, Notice, Small,
} from "../ui/index.js";
import { colors, space, type, numeric } from "../../lib/theme.js";
import { money } from "../../lib/format-helpers.js";
import { dayMonth } from "../../lib/date-helpers.js";
import {
  markContribution, recordRepayment, reverseEntry, closeCycle, reopenCycle,
} from "../../db/actions.js";

export { default as ProjectionChart } from "./ProjectionChart.js";
export { default as SafePayoutPanel } from "./SafePayoutPanel.js";
export { default as PayoutCard } from "./PayoutCard.js";

/**
 * What kind of entry this is, in a colour AND a word AND an arrow.
 *
 * A reversed entry and the reversal that cancelled it both stay on the record,
 * so both have to read as cancelled at a glance -- otherwise the statement
 * looks like it double-counts.
 */
export function EntryKind({ entry }) {
  const cancelled = entry.reversed_by_entry_id || entry.reverses_entry_id || entry.is_reversed || entry.is_reversal;

  const kind = {
    contribution: { label: "Contribution", tone: "in", icon: "cash-in" },
    repayment: { label: "Repayment", tone: "in", icon: "cash-in" },
    payout: { label: "Committee taken", tone: "out", icon: "cash-out" },
    adjustment: { label: "Adjustment", tone: "quiet", icon: "info" },
  }[entry.entry_type] ?? { label: entry.entry_type, tone: "quiet", icon: "info" };

  if (cancelled) {
    const isReversal = entry.reverses_entry_id || entry.is_reversal;
    return (
      <Chip tone="quiet" icon="undo">
        {isReversal ? `${kind.label} — reversal` : `${kind.label} — reversed`}
      </Chip>
    );
  }
  return <Chip tone={kind.tone} icon={kind.icon}>{kind.label}</Chip>;
}

/**
 * Ticking a member off.
 *
 * The most-repeated action in the app -- ten of them, once a month, one-handed
 * -- so it is a single tap on a full-width control in the row itself, not a
 * dialog. The desktop app applies the same test: how often is the job done, not
 * how big the form is.
 */
export function ContributionButton({ memberId, memberName, cycleNo, amount, onDone }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  function mark() {
    setPending(true);
    setTimeout(() => {
      const result = markContribution({ memberId, cycleNo });
      setPending(false);
      if (result.ok) { setError(null); onDone?.(); }
      else setError(result.message);
    }, 0);
  }

  return (
    <View style={{ gap: 6 }}>
      <Button
        small
        variant="default"
        icon="check"
        onPress={mark}
        pending={pending}
        pendingLabel="Marking…"
        accessibilityLabel={`Mark ${memberName} as paid`}
      >
        {`Mark paid · ${money(amount)}`}
      </Button>
      {error ? <Small style={{ color: colors.danger }}>{error}</Small> : null}
    </View>
  );
}

/** A repayment, which may clear more than one withdrawal at once. */
export function RepaymentDialog({ member, cycleNo, onDone }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  const suggested = member.installment_due > 0 ? member.installment_due : member.outstanding;

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = recordRepayment({ memberId: member.id, amount, cycleNo, note });
      setState(result);
      setPending(false);
      // A refusal keeps the sheet open: the sentence explaining why is the only
      // part of this interaction that matters.
      if (result.ok) {
        setOpen(false);
        setAmount(""); setNote(""); setState(null);
        onDone?.();
      }
    }, 0);
  }

  return (
    <>
      <Button
        small
        icon="cash-in"
        onPress={() => { setAmount(String(suggested || "")); setOpen(true); }}
        accessibilityLabel={`Record a repayment from ${member.full_name}`}
      >
        Repayment
      </Button>

      <Dialog
        open={open}
        onClose={() => { setOpen(false); setState(null); }}
        title={`Repayment from ${member.full_name}`}
        description={`He owes ${money(member.outstanding)} in total${
          member.installment_due > 0 ? `, with ${money(member.installment_due)} due this month` : ""
        }.`}
        footer={
          <>
            <Button onPress={() => { setOpen(false); setState(null); }}>Cancel</Button>
            <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Recording…">
              Record it
            </Button>
          </>
        }
      >
        <Field label="How much has he paid">
          <MoneyInput value={amount} onChangeText={setAmount} autoFocus />
        </Field>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {member.installment_due > 0 ? (
            <Button small onPress={() => setAmount(String(member.installment_due))}>
              {`This month's installment · ${money(member.installment_due)}`}
            </Button>
          ) : null}
          <Button small onPress={() => setAmount(String(member.outstanding))}>
            {`Everything he owes · ${money(member.outstanding)}`}
          </Button>
        </View>

        <Notice icon="info">
          Paying more than the installment does not lower it — it ends the withdrawal sooner, which
          puts the money back in the committee account earlier.
          {member.active_loans > 1
            ? ` He is repaying ${member.active_loans} withdrawals, so this goes against the oldest first.`
            : ""}
        </Notice>

        <Field label="Note" hint="Optional">
          <Input value={note} onChangeText={setNote} placeholder="e.g. paid in cash" />
        </Field>

        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </>
  );
}

/**
 * Reversing an entry.
 *
 * Destructive-looking actions confirm in a dialog, never inline: an inline "are
 * you sure?" grows the row and shoves every row below it down the screen, so
 * the thing being aimed at moves while the question is being read.
 *
 * It is not actually destructive -- nothing is deleted, both rows stay on the
 * record -- and the dialog says so, because "reverse" sounds like "delete" and
 * somebody hesitating over the right action is the failure to avoid here.
 */
export function ReverseEntryButton({ entry, onDone }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = reverseEntry({ entryId: entry.id, note });
      setState(result);
      setPending(false);
      if (result.ok) {
        setOpen(false); setNote(""); setState(null);
        onDone?.();
      }
    }, 0);
  }

  return (
    <>
      <Button small icon="undo" onPress={() => setOpen(true)} accessibilityLabel="Reverse this entry">
        Reverse
      </Button>

      <Dialog
        open={open}
        onClose={() => { setOpen(false); setState(null); }}
        title="Reverse this entry?"
        description={`${entry.full_name} — ${money(entry.amount)} on ${dayMonth(entry.entry_date)}.`}
        footer={
          <>
            <Button onPress={() => { setOpen(false); setState(null); }}>Keep it</Button>
            <Button variant="danger" onPress={submit} pending={pending} pendingLabel="Reversing…">
              Reverse it
            </Button>
          </>
        }
      >
        <Notice icon="info">
          Nothing is deleted. The original stays exactly where it is and a second entry is written
          beside it for the opposite amount, so the two cancel out in every total and both remain on
          the statement.
        </Notice>

        <Field
          label="Why is this being reversed?"
          hint="It stays on the record, so a few words is enough."
        >
          <Input
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Recorded against the wrong member"
            autoFocus
          />
        </Field>

        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </>
  );
}

/**
 * Closing the month.
 *
 * Closing with contributions still missing is allowed -- people genuinely do
 * pay late, and a database that refuses to move on is a database somebody works
 * around. What it will not do is close silently: whoever has not paid is named
 * here, before the button.
 */
export function CloseMonthButton({ cycleNo, unpaidNames, payoutDone, onDone }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = closeCycle({ cycleNo });
      setState(result);
      setPending(false);
      if (result.ok) { setOpen(false); setState(null); onDone?.(); }
    }, 0);
  }

  return (
    <>
      <Button icon="lock" onPress={() => setOpen(true)}>Close month</Button>

      <Dialog
        open={open}
        onClose={() => { setOpen(false); setState(null); }}
        title={`Close committee month ${cycleNo}?`}
        description="Nothing more can be recorded in it until it is reopened, and the next month starts."
        footer={
          <>
            <Button onPress={() => { setOpen(false); setState(null); }}>Not yet</Button>
            <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Closing…">
              Close it
            </Button>
          </>
        }
      >
        {unpaidNames.length > 0 ? (
          <Notice tone="warn" icon="warning" title={`${unpaidNames.length} still to pay`}>
            <Body>{unpaidNames.join(", ")}.</Body>
            <Small>
              You can close anyway — reopen the month later and record a late payment where it
              belongs.
            </Small>
          </Notice>
        ) : (
          <Notice tone="in" icon="check">Everybody has paid for this month.</Notice>
        )}

        {!payoutDone ? (
          <Notice tone="warn" icon="warning">
            Nobody has been given the committee this month. Closing now records a month where the
            pot was not handed over.
          </Notice>
        ) : null}

        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </>
  );
}

export function ReopenMonthButton({ cycleNo, onDone }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = reopenCycle({ cycleNo });
      setPending(false);
      if (result.ok) { setError(null); onDone?.(); } else setError(result.message);
    }, 0);
  }

  return (
    <View style={{ gap: 6 }}>
      <Button icon="unlock" onPress={submit} pending={pending} pendingLabel="Reopening…">
        Reopen this month
      </Button>
      {error ? <Small style={{ color: colors.danger }}>{error}</Small> : null}
    </View>
  );
}

/** An override, reprinted wherever the month is shown. That is the point of it. */
export function OverrideNote({ reason }) {
  if (!reason) return null;
  return (
    <Notice tone="danger" icon="warning" title="Recorded over a refusal">
      <Body>
        The committee&rsquo;s own rules said this withdrawal was too much. It was recorded anyway,
        with this reason:
      </Body>
      <Text style={s.quote}>“{reason}”</Text>
    </Notice>
  );
}

const s = StyleSheet.create({
  quote: {
    fontSize: type.body, color: colors.text, fontStyle: "italic",
    borderLeftWidth: 3, borderLeftColor: colors.danger,
    paddingLeft: space.md, marginTop: 4, lineHeight: type.body * 1.45,
  },
});
