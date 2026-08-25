/**
 * One member: where he stands, what he owes, and everything ever recorded
 * against him.
 *
 * The statement reads newest-first here, like every screen in the app. The
 * shared PDF reads oldest-first, like a passbook, because somebody checking a
 * running balance is following it downwards. That difference is deliberate and
 * is noted in `src/print/share.js`.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import Screen from "../../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Cell, Chip, DataRow, Dialog, EmptyState,
  Field, Icon, Input, KeyValue, Money, Notice, Small, StatCard,
} from "../../../src/components/ui/index.js";
import { EntryKind, RepaymentDialog } from "../../../src/components/committee/index.js";
import { useLedger, useSession } from "../../../src/lib/session.js";
import {
  getMember, getMemberPosition, getMemberStatement, getMemberLoans, getCurrentCycleNo, getSettings,
} from "../../../src/db/data-service.js";
import { updateMember, deactivateMember } from "../../../src/db/actions.js";
import { shareMemberStatement } from "../../../src/print/share.js";
import { money, months as formatMonths } from "../../../src/lib/format-helpers.js";
import { dayMonth, monthName } from "../../../src/lib/date-helpers.js";
import { colors, space } from "../../../src/lib/theme.js";

export default function MemberScreen() {
  const { id } = useLocalSearchParams();
  const { readOnly, revise } = useSession();
  const [sharing, setSharing] = useState(false);

  const { data } = useLedger(() => ({
    member: getMember(id),
    position: getMemberPosition(id),
    statement: getMemberStatement(id),
    loans: getMemberLoans(id),
    cycleNo: getCurrentCycleNo(),
    settings: getSettings(),
  }), [id]);

  if (!data?.member) return <Screen title="Member not found" back />;

  const { member, position, statement, loans, cycleNo, settings } = data;
  const negative = position.equity < 0;

  async function share() {
    setSharing(true);
    try {
      await shareMemberStatement(id);
    } finally {
      setSharing(false);
    }
  }

  return (
    <Screen
      title={member.full_name}
      back
      description={
        member.is_active
          ? `${formatMonths(position.months_paid)} paid in. ${
              position.turns_taken === 0
                ? "Has never taken the committee."
                : `Has taken it ${position.turns_taken === 1 ? "once" : `${position.turns_taken} times`}.`
            }`
          : `Left the committee on ${dayMonth(member.left_on)}. His history stays on the books.`
      }
      onRefresh={revise}
      actions={
        <>
          <Button icon="share" onPress={share} pending={sharing} pendingLabel="Preparing…">
            Share statement
          </Button>
          {!readOnly && member.is_active ? (
            <>
              <EditMemberButton member={member} onDone={revise} />
              <LeaveButton member={member} position={position} onDone={revise} />
            </>
          ) : null}
        </>
      }
    >
      <View style={s.stats}>
        <StatCard label="Put in altogether" value={money(position.contributed)} icon="cash-in" tone="in" />
        <StatCard label="Taken out" value={money(position.withdrawn)} icon="cash-out" tone={position.withdrawn > 0 ? "out" : "neutral"} />
        <StatCard label="Repaid" value={money(position.repaid)} icon="cash-in" />
        <StatCard
          label="Still owes"
          value={money(position.outstanding)}
          icon={position.outstanding > 0 ? "clock" : "check"}
          tone={position.outstanding > 0 ? "out" : "in"}
        />
      </View>

      <Card>
        <View style={[s.stakePanel, negative && { backgroundColor: colors.outSoft }]}>
          <Small>His stake in the committee</Small>
          <View style={s.stakeRow}>
            {negative ? <Icon name="cash-out" size={22} color={colors.out} /> : null}
            <Money value={position.equity} tone={negative ? "out" : undefined} bold size={30} />
          </View>
          <Body muted>
            What he has put in, less what he still owes. This is his share if the committee were
            wound up today.
            {negative
              ? " It is below zero because he has taken out more than he has put in so far — it climbs back as he repays."
              : ""}
          </Body>
        </View>
      </Card>

      {position.outstanding > 0 && !readOnly ? (
        <Card>
          <View style={{ padding: space.lg, gap: space.md }}>
            <Body>
              {position.installment_due > 0
                ? `${money(position.installment_due)} falls due this month, on top of his ${money(settings.contribution_amount)} contribution.`
                : "He took the committee this month, so his first installment falls due next month."}
            </Body>
            <RepaymentDialog member={position} cycleNo={cycleNo} onDone={revise} />
          </View>
        </Card>
      ) : null}

      {loans.length > 0 ? (
        <Card>
          <CardHeader
            title="What he has taken"
            description="Each withdrawal keeps the installment it was issued under. Paying extra ends one sooner rather than lowering the monthly figure."
          />
          {loans.map((loan) => (
            <DataRow key={loan.id}>
              <View style={s.top}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Body style={{ fontWeight: "600" }}>{monthName(loan.period_month)}</Body>
                  <Small>{`Month ${loan.cycle_no} · repaid over ${loan.term_months} months`}</Small>
                </View>
                <Chip tone={loan.outstanding > 0 ? "out" : "in"} icon={loan.outstanding > 0 ? "clock" : "check"}>
                  {loan.outstanding > 0 ? "still repaying" : "settled"}
                </Chip>
              </View>

              <View style={s.figures}>
                <Cell label="He took"><Money value={loan.paid_out} /></Cell>
                <Cell label="Repaid" align="right"><Money value={loan.repaid} tone="in" /></Cell>
                <Cell label="Left" align="right">
                  {loan.outstanding > 0 ? <Money value={loan.outstanding} tone="out" /> : <Body muted>—</Body>}
                </Cell>
              </View>

              {loan.outstanding > 0 ? (
                <Small>
                  {`${money(loan.installment)} a month — about ${formatMonths(loan.months_remaining)} to go.`}
                </Small>
              ) : null}
            </DataRow>
          ))}
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Everything recorded"
          description="Newest first. A reversed entry and the entry that cancelled it both stay here and cancel out in the totals."
        />

        {statement.length === 0 ? (
          <EmptyState icon="activity" title="Nothing recorded yet" />
        ) : (
          statement.map((entry) => {
            const cancelled = entry.is_reversed || entry.is_reversal;
            return (
              <DataRow key={entry.id} muted={Boolean(cancelled)}>
                <View style={s.top}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <EntryKind entry={entry} />
                    <Small>{`Month ${entry.cycle_no} · ${dayMonth(entry.entry_date)}`}</Small>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <Money value={entry.fund_delta} tone="auto" bold signed />
                    <Small>{`stake ${money(entry.running_equity)}`}</Small>
                  </View>
                </View>
                {entry.note ? <Small>{entry.note}</Small> : null}
                {entry.override_reason ? (
                  <Notice tone="danger" icon="warning">
                    {`Recorded over a refusal: “${entry.override_reason}”`}
                  </Notice>
                ) : null}
              </DataRow>
            );
          })
        )}
      </Card>

      {member.phone || member.notes ? (
        <Card>
          <CardHeader title="Details" />
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
            {member.phone ? <KeyValue label="Phone">{member.phone}</KeyValue> : null}
            {member.notes ? <KeyValue label="Note">{member.notes}</KeyValue> : null}
            <KeyValue label="Joined">{dayMonth(member.joined_on)}</KeyValue>
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}

function EditMemberButton({ member, onDone }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(member.full_name);
  const [phone, setPhone] = useState(member.phone ?? "");
  const [notes, setNotes] = useState(member.notes ?? "");
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = updateMember({ memberId: member.id, fullName, phone, notes });
      setState(result);
      setPending(false);
      if (result.ok) { setOpen(false); setState(null); onDone?.(); }
    }, 0);
  }

  return (
    <>
      <Button onPress={() => setOpen(true)}>Edit</Button>
      <Dialog
        open={open}
        onClose={() => { setOpen(false); setState(null); }}
        title="Edit this member"
        footer={
          <>
            <Button onPress={() => { setOpen(false); setState(null); }}>Cancel</Button>
            <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Saving…">Save</Button>
          </>
        }
      >
        <Field label="Name"><Input value={fullName} onChangeText={setFullName} /></Field>
        <Field label="Phone"><Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></Field>
        <Field label="Note"><Input value={notes} onChangeText={setNotes} /></Field>
        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </>
  );
}

/**
 * Somebody leaves.
 *
 * Never a delete: his months of contributions are the other members' history
 * too, and the account balance is the sum of exactly those rows. The dialog
 * says so, because "remove" is what people expect the button to do.
 */
function LeaveButton({ member, position, onDone }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = deactivateMember({ memberId: member.id });
      setState(result);
      setPending(false);
      if (result.ok) { setOpen(false); setState(null); onDone?.(); }
    }, 0);
  }

  return (
    <>
      <Button onPress={() => setOpen(true)}>Mark as left</Button>
      <Dialog
        open={open}
        onClose={() => { setOpen(false); setState(null); }}
        title={`Has ${member.full_name} left the committee?`}
        footer={
          <>
            <Button onPress={() => { setOpen(false); setState(null); }}>No</Button>
            <Button variant="danger" onPress={submit} pending={pending} pendingLabel="Saving…">
              Mark as left
            </Button>
          </>
        }
      >
        <Notice icon="info">
          Nothing is deleted. Every month he paid stays on the books — the committee&rsquo;s balance
          is the sum of exactly those rows, and removing them would change what everybody else is
          owed. What changes is that nothing new can be recorded against him, and the projection
          stops expecting his contribution.
        </Notice>

        {position.outstanding > 0 ? (
          <Notice tone="danger" icon="warning">
            {`He still owes ${money(position.outstanding)}. Settle that first — once he is marked as ` +
             `left, nothing more can be recorded against him, including a repayment.`}
          </Notice>
        ) : null}

        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  stakePanel: { padding: space.lg, gap: 4 },
  stakeRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  top: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  figures: { flexDirection: "row", gap: space.sm },
});
