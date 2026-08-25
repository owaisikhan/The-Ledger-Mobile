/**
 * Everybody in the committee, and where each of them stands.
 *
 * The figure that matters on this screen is the stake -- what a man has put in
 * less what he still owes -- because it is the one that answers "what would I
 * get if we wound this up today". It can be negative, and that gets the amber
 * treatment and an arrow rather than a bare minus sign, which is thin for
 * something that important.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Link } from "expo-router";

import Screen from "../../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Cell, Chip, DataRow, Dialog, EmptyState,
  Field, Icon, Input, Money, Notice, Small, StatCard,
} from "../../../src/components/ui/index.js";
import { useLedger, useSession } from "../../../src/lib/session.js";
import { getMemberPositions, getDashboard } from "../../../src/db/data-service.js";
import { addMember } from "../../../src/db/actions.js";
import { money } from "../../../src/lib/format-helpers.js";
import { colors, space } from "../../../src/lib/theme.js";

export default function MembersScreen() {
  const { readOnly, revise } = useSession();
  const { data } = useLedger(() => ({
    members: getMemberPositions(),
    summary: getDashboard(),
  }));

  if (!data) return <Screen title=" " />;
  const { members, summary } = data;

  const active = members.filter((m) => m.is_active);
  const departed = members.filter((m) => !m.is_active);

  return (
    <Screen
      title="Members"
      description={`${active.length} paying in. Everyone's stake adds up to the ${money(summary.balance)} in the account.`}
      onRefresh={revise}
      actions={!readOnly ? <AddMemberButton onDone={revise} /> : null}
    >
      <View style={s.stats}>
        <StatCard
          label="In the account"
          value={money(summary.balance)}
          icon="cash-in"
          sub="The sum of every stake below"
        />
        <StatCard
          label="Owed back"
          value={money(summary.total_outstanding)}
          icon="cash-out"
          tone={summary.total_outstanding > 0 ? "out" : "neutral"}
          sub="Across every open withdrawal"
        />
      </View>

      <Card>
        <CardHeader title="Paying in" description="Tap anybody to see his whole history." />
        {active.map((member) => <MemberRow key={member.id} member={member} />)}
      </Card>

      {departed.length > 0 ? (
        <Card>
          <CardHeader
            title="Left the committee"
            description="Their history stays on the books — the account balance is the sum of exactly these rows too."
          />
          {departed.map((member) => <MemberRow key={member.id} member={member} />)}
        </Card>
      ) : null}
    </Screen>
  );
}

function MemberRow({ member }) {
  const negative = member.equity < 0;

  return (
    <Link href={`/(app)/members/${member.id}`} asChild>
      <DataRow onPress={() => {}}>
        <View style={s.top}>
          <View style={{ flex: 1, gap: 4 }}>
            <Body style={{ fontWeight: "600" }} numberOfLines={1}>{member.full_name}</Body>
            <View style={s.chips}>
              {member.turns_taken === 0
                ? <Chip tone="in" icon="trophy">never taken it</Chip>
                : <Chip tone="quiet">{`${member.turns_taken} ${member.turns_taken === 1 ? "turn" : "turns"} taken`}</Chip>}
              {member.paid_this_cycle
                ? <Chip tone="in" icon="check">paid this month</Chip>
                : member.is_active ? <Chip tone="warn" icon="clock">not paid yet</Chip> : null}
            </View>
          </View>
          <Icon name="chevron" size={18} color={colors.borderStrong} />
        </View>

        <View style={s.figures}>
          <Cell label="Put in">
            <Money value={member.contributed} />
          </Cell>
          <Cell label="Still owes" align="right">
            {member.outstanding > 0
              ? <Money value={member.outstanding} tone="out" />
              : <Body muted>nothing</Body>}
          </Cell>
          {/* Colour is never the only cue: a stake below zero also gets an
              arrow and, for a screen reader, a sentence of its own. */}
          <Cell label="His stake" align="right">
            <View style={s.stake}>
              {negative ? <Icon name="cash-out" size={15} color={colors.out} /> : null}
              <Money value={member.equity} tone={negative ? "out" : undefined} bold />
            </View>
          </Cell>
        </View>

        {negative ? (
          <Small
            accessibilityLabel={`${member.full_name}'s stake is below zero: he has taken out more than he has put in so far.`}
          >
            Below zero — he has taken out more than he has put in so far, and it climbs back as he
            repays.
          </Small>
        ) : null}
      </DataRow>
    </Link>
  );
}

/**
 * Adding a member is a set-up-once job, so it is a button that opens a sheet.
 * A permanent three-field form for the rare job crowds out the daily one.
 */
function AddMemberButton({ onDone }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = addMember({ fullName, phone, notes });
      setState(result);
      setPending(false);
      if (result.ok) {
        setOpen(false);
        setFullName(""); setPhone(""); setNotes(""); setState(null);
        onDone?.();
      }
    }, 0);
  }

  return (
    <>
      <Button icon="plus" onPress={() => setOpen(true)}>Add a member</Button>

      <Dialog
        open={open}
        onClose={() => { setOpen(false); setState(null); }}
        title="Add a member"
        description="Somebody who pays in. He does not need a login."
        footer={
          <>
            <Button onPress={() => { setOpen(false); setState(null); }}>Cancel</Button>
            <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Adding…">
              Add him
            </Button>
          </>
        }
      >
        <Field label="Name">
          <Input value={fullName} onChangeText={setFullName} autoFocus placeholder="Full name" />
        </Field>
        <Field label="Phone" hint="Optional">
          <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        </Field>
        <Field label="Note" hint="Optional">
          <Input value={notes} onChangeText={setNotes} placeholder="Anything worth remembering" />
        </Field>

        <Notice icon="info">
          A new member starts from today. He is not marked as having paid the months before he
          joined, and the projection counts him from the next month onwards.
        </Notice>

        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  top: { flexDirection: "row", alignItems: "center", gap: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  figures: { flexDirection: "row", gap: space.sm },
  stake: { flexDirection: "row", alignItems: "center", gap: 4 },
});
