/**
 * The committee's terms, the logins, and the backup.
 *
 * Changing a term only affects what happens next. A contribution records the
 * amount actually paid; a withdrawal records the term and installment it was
 * issued under. Somebody halfway through repaying does not have his monthly
 * figure changed by a vote taken afterwards -- and the screen says so, because
 * it is the first thing anybody worries about before pressing Save.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Link, router } from "expo-router";

import Screen from "../../src/components/ui/Screen.js";
import {
  Body, Button, Card, CardHeader, Chip, DataRow, Dialog, Field, Icon, Input,
  KeyValue, MoneyInput, Notice, Small,
} from "../../src/components/ui/index.js";
import { useLedger, useSession } from "../../src/lib/session.js";
import {
  getSettings, getSettingsHistory, getUsers, getDashboard,
} from "../../src/db/data-service.js";
import { updateSettings } from "../../src/db/actions.js";
import { getDatabase } from "../../src/db/handle.js";
import { changePassword, createUser, resetPassword } from "../../src/db/auth.js";
import { examineBackup, restoreBackup, shareBackup, databasePath } from "../../src/db/backup.js";
import { money } from "../../src/lib/format-helpers.js";
import { dateTime } from "../../src/lib/date-helpers.js";
import { siteConfig } from "../../src/lib/siteConfig.js";
import { colors, space } from "../../src/lib/theme.js";

export default function SettingsScreen() {
  const { user, readOnly, revise, signOut } = useSession();
  const { data } = useLedger(() => ({
    settings: getSettings(),
    history: getSettingsHistory(12),
    users: getUsers(),
    summary: getDashboard(),
  }));

  if (!data?.settings) return <Screen title=" " />;
  const { settings, history, users, summary } = data;

  return (
    <Screen title="Settings" description={siteConfig.committeeName} onRefresh={revise}>
      <Card>
        <View style={s.who}>
          <View style={{ flex: 1 }}>
            <Body style={{ fontWeight: "700" }}>{user.full_name}</Body>
            <Small>{user.role === "manager" ? "Committee manager — full control" : "Read-only"}</Small>
          </View>
          <Button icon="signout" onPress={() => { signOut(); router.replace("/login"); }}>
            Sign out
          </Button>
        </View>
      </Card>

      {readOnly ? (
        <Notice icon="lock">
          You are signed in as a viewer. You can read everything and change nothing.
        </Notice>
      ) : null}

      <TermsCard settings={settings} readOnly={readOnly} onDone={revise} />

      <BackupCard summary={summary} onDone={revise} onRestored={signOut} />

      {!readOnly ? <LoginsCard users={users} currentUser={user} onDone={revise} /> : null}

      <PasswordCard user={user} />

      {history.length > 0 ? (
        <Card>
          <CardHeader
            title="What has been changed"
            description="Money settings are the kind of thing that gets changed at 11pm and then argued about in the morning."
          />
          {history.map((row) => (
            <DataRow key={row.id}>
              <Body>
                <Body style={{ fontWeight: "600" }}>{LABELS[row.field] ?? row.field}</Body>{" "}
                changed from {row.old_value} to {row.new_value}
              </Body>
              <Small>{`${dateTime(row.changed_at)} · ${row.changed_by_name ?? "unknown"}`}</Small>
            </DataRow>
          ))}
        </Card>
      ) : null}

      <View style={s.links}>
        <Link href="/(app)/help" asChild>
          <Button icon="help" style={{ flex: 1 }}>Guide</Button>
        </Link>
        <Link href="/(app)/activity" asChild>
          <Button icon="activity" style={{ flex: 1 }}>Activity</Button>
        </Link>
      </View>
    </Screen>
  );
}

const LABELS = {
  contribution_amount: "The monthly contribution",
  repayment_term_months: "The repayment term",
  max_payout_amount: "The agreed withdrawal",
  safety_buffer: "The cushion",
  projection_horizon_months: "How far ahead to look",
  rounding_step: "Rounding",
  started_on: "The start month",
};

function TermsCard({ settings, readOnly, onDone }) {
  const [form, setForm] = useState({
    contributionAmount: String(settings.contribution_amount),
    maxPayoutAmount: String(settings.max_payout_amount),
    repaymentTermMonths: String(settings.repayment_term_months),
    safetyBuffer: String(settings.safety_buffer),
    projectionHorizonMonths: String(settings.projection_horizon_months),
  });
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  const set = (key) => (value) => { setForm({ ...form, [key]: value }); setState(null); };

  function submit() {
    setPending(true);
    setTimeout(() => {
      const result = updateSettings(form);
      setState(result);
      setPending(false);
      if (result.ok) onDone?.();
    }, 0);
  }

  return (
    <Card>
      <CardHeader
        title="The committee's terms"
        description="What the members have agreed. Any of it can be changed by vote."
      />
      <View style={{ padding: space.lg, gap: space.md }}>
        <Field label="Each person pays, per month">
          <MoneyInput value={form.contributionAmount} onChangeText={set("contributionAmount")} editable={!readOnly} />
        </Field>
        <Field label="The agreed amount handed over each month">
          <MoneyInput value={form.maxPayoutAmount} onChangeText={set("maxPayoutAmount")} editable={!readOnly} />
        </Field>
        <Field label="A withdrawal is repaid over (months)">
          <Input
            value={form.repaymentTermMonths}
            onChangeText={(v) => set("repaymentTermMonths")(v.replace(/[^\d]/g, ""))}
            keyboardType="number-pad"
            editable={!readOnly}
          />
        </Field>
        <Field
          label="The account must never drop below"
          hint="The cushion. A withdrawal that would take the account under it is refused unless you record a reason."
        >
          <MoneyInput value={form.safetyBuffer} onChangeText={set("safetyBuffer")} editable={!readOnly} />
        </Field>
        <Field label="How far ahead to look (months)" hint="Between 6 and 240.">
          <Input
            value={form.projectionHorizonMonths}
            onChangeText={(v) => set("projectionHorizonMonths")(v.replace(/[^\d]/g, ""))}
            keyboardType="number-pad"
            editable={!readOnly}
          />
        </Field>

        <Notice icon="info">
          Changing these only affects what happens next. Every contribution already recorded keeps
          the amount actually paid, and every withdrawal keeps the term and installment it was
          issued under.
        </Notice>

        {state ? (
          <Notice tone={state.ok ? "in" : "danger"} icon={state.ok ? "check" : "warning"}>
            {state.message}
          </Notice>
        ) : null}

        {!readOnly ? (
          <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Saving…">
            Save the terms
          </Button>
        ) : null}
      </View>
    </Card>
  );
}

/**
 * The backup, and the warning that has to come with it.
 *
 * Uninstalling this app deletes the committee's records, and nothing in
 * Android's own uninstall dialog says so. Everything else in this app can be
 * corrected by writing an opposite entry; that one cannot.
 */
function BackupCard({ summary, onDone, onRestored }) {
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);
  const [candidate, setCandidate] = useState(null);

  async function backUp() {
    setPending(true);
    try {
      setState(await shareBackup());
    } catch (error) {
      setState({ ok: false, message: `The backup could not be made: ${error.message}` });
    } finally {
      setPending(false);
    }
  }

  async function pick() {
    setState(null);
    try {
      const found = await examineBackup();
      if (found.cancelled) return;
      if (!found.valid) { setState({ ok: false, message: found.reason }); return; }
      setCandidate(found);
    } catch (error) {
      setState({ ok: false, message: `That file could not be opened: ${error.message}` });
    }
  }

  function confirmRestore() {
    setPending(true);
    setTimeout(() => {
      const result = restoreBackup(candidate.bytes);
      setPending(false);
      setCandidate(null);
      setState(result);

      /*
       * Signing out is not politeness, it is correctness. The signed-in user
       * came from the database that has just been replaced -- his id may name
       * nobody in the restored one, or worse, somebody else. Everything that
       * asks "may this person write?" reads that id.
       */
      if (result.ok) {
        onRestored?.();
        onDone?.();
        router.replace("/login");
      }
    }, 0);
  }

  return (
    <Card>
      <CardHeader title="Backing up" description="The committee's records live on this phone and nowhere else." />
      <View style={{ padding: space.lg, gap: space.md }}>
        <Notice tone="warn" icon="warning" title="Uninstalling this app deletes the books">
          <Body>
            They are kept in the app&rsquo;s own storage, which Android removes with the app, and
            they are not in any photo or document backup. A lost or broken phone is the same thing.
            Send a backup to yourself now and again — WhatsApp, email, a memory card, anywhere that
            is not this phone.
          </Body>
        </Notice>

        <View style={{ flexDirection: "row", gap: space.sm }}>
          <Button variant="primary" icon="save" onPress={backUp} pending={pending} pendingLabel="Preparing…" style={{ flex: 1 }}>
            Back up
          </Button>
          <Button icon="restore" onPress={pick} style={{ flex: 1 }}>
            Restore
          </Button>
        </View>

        <Small>
          One file, and it holds everything — every entry, every member and the logins too. There is
          no second half to remember.
        </Small>

        <KeyValue label="Kept at">
          <Small style={{ fontFamily: "monospace" }}>{databasePath()}</Small>
        </KeyValue>
        <KeyValue label="Right now">
          <Small>{`${summary.member_count} members · ${money(summary.balance)} in the account`}</Small>
        </KeyValue>

        {state ? (
          <Notice tone={state.ok ? "in" : "danger"} icon={state.ok ? "check" : "warning"}>
            {state.message}
          </Notice>
        ) : null}
      </View>

      <Dialog
        open={Boolean(candidate)}
        onClose={() => setCandidate(null)}
        title="Replace the records on this phone?"
        description="This is the one thing in the app that cannot be undone by writing an opposite entry."
        footer={
          <>
            <Button onPress={() => setCandidate(null)}>Cancel</Button>
            <Button variant="danger" onPress={confirmRestore} pending={pending} pendingLabel="Restoring…">
              Replace everything
            </Button>
          </>
        }
      >
        <Notice tone="danger" icon="warning" title="Everything on this phone is written over">
          <Body>
            {`The ${summary.member_count} members and ${money(summary.balance)} currently on this ` +
             `phone are replaced. If they are worth keeping, back them up first — this cannot be ` +
             `reversed.`}
          </Body>
        </Notice>

        <Card flat>
          <View style={{ padding: space.md }}>
            <Small style={{ fontWeight: "700", color: colors.text }}>The backup contains</Small>
            <KeyValue label="Members">{String(candidate?.members ?? 0)}</KeyValue>
            <KeyValue label="Entries">{String(candidate?.entries ?? 0)}</KeyValue>
            <KeyValue label="In the account">{money(candidate?.balance ?? 0)}</KeyValue>
          </View>
        </Card>

        {candidate?.needsMigrating ? (
          <Notice icon="info">
            This backup was made by an older version. It will be brought up to date as it is opened.
          </Notice>
        ) : null}

        <Notice icon="info">
          Afterwards the logins are the ones from the backup, not whatever was set up on this phone.
          You will be asked to sign in again.
        </Notice>
      </Dialog>
    </Card>
  );
}

function LoginsCard({ users, currentUser, onDone }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ username: "", fullName: "", password: "", role: "viewer" });
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);
  const [resetting, setResetting] = useState(null);
  const [newPassword, setNewPassword] = useState("");

  function submit() {
    setPending(true);
    setTimeout(() => {
      try {
        createUser(getDatabase(), form);
        setOpen(false);
        setForm({ username: "", fullName: "", password: "", role: "viewer" });
        setState({ ok: true, message: `${form.fullName || form.username} can now sign in.` });
        onDone?.();
      } catch (error) {
        setState({ ok: false, message: String(error.message ?? error).split("|").pop() });
      } finally {
        setPending(false);
      }
    }, 30);
  }

  function doReset() {
    setPending(true);
    setTimeout(() => {
      try {
        resetPassword(getDatabase(), resetting.id, newPassword);
        setState({ ok: true, message: "Password reset. Tell them the new one." });
        setResetting(null);
        setNewPassword("");
      } catch (error) {
        setState({ ok: false, message: String(error.message ?? error).split("|").pop() });
      } finally {
        setPending(false);
      }
    }, 30);
  }

  return (
    <Card>
      <CardHeader
        title="Who can open this app"
        description="A viewer can read everything and change nothing — for handing the phone to a member who wants to check a figure."
      />

      {users.map((u) => (
        <DataRow key={u.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Body style={{ fontWeight: "600" }}>{u.full_name}</Body>
              <Small>{u.username}{u.last_login_at ? ` · last signed in ${dateTime(u.last_login_at)}` : " · never signed in"}</Small>
            </View>
            <Chip tone={u.role === "manager" ? "primary" : "quiet"} icon={u.role === "manager" ? "settings" : "lock"}>
              {u.role === "manager" ? "manager" : "viewer"}
            </Chip>
          </View>
          {u.id !== currentUser.id ? (
            <Button small onPress={() => setResetting(u)}>Reset password</Button>
          ) : null}
        </DataRow>
      ))}

      <View style={{ padding: space.lg, gap: space.md }}>
        <Button icon="plus" onPress={() => { setOpen(true); setState(null); }}>Add a login</Button>
        {state ? (
          <Notice tone={state.ok ? "in" : "danger"} icon={state.ok ? "check" : "warning"}>{state.message}</Notice>
        ) : null}
      </View>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add a login"
        footer={
          <>
            <Button onPress={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Creating…">Create</Button>
          </>
        }
      >
        <Field label="Their name">
          <Input value={form.fullName} onChangeText={(v) => setForm({ ...form, fullName: v })} />
        </Field>
        <Field label="Username">
          <Input
            value={form.username}
            onChangeText={(v) => setForm({ ...form, username: v })}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>
        <Field label="Password" hint="At least 6 characters.">
          <Input
            value={form.password}
            onChangeText={(v) => setForm({ ...form, password: v })}
            secureTextEntry
            autoCapitalize="none"
          />
        </Field>
        <Field label="What they may do">
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <Button
              small
              onPress={() => setForm({ ...form, role: "viewer" })}
              style={form.role === "viewer" ? { borderColor: colors.primary, backgroundColor: colors.primarySoft } : null}
            >
              Read only
            </Button>
            <Button
              small
              onPress={() => setForm({ ...form, role: "manager" })}
              style={form.role === "manager" ? { borderColor: colors.primary, backgroundColor: colors.primarySoft } : null}
            >
              Full control
            </Button>
          </View>
        </Field>
      </Dialog>

      <Dialog
        open={Boolean(resetting)}
        onClose={() => { setResetting(null); setNewPassword(""); }}
        title={`Reset the password for ${resetting?.full_name ?? ""}`}
        description="You are setting it yourself — there is no email to send a link to."
        footer={
          <>
            <Button onPress={() => { setResetting(null); setNewPassword(""); }}>Cancel</Button>
            <Button variant="primary" onPress={doReset} pending={pending} pendingLabel="Resetting…">Reset it</Button>
          </>
        }
      >
        <Field label="New password" hint="At least 6 characters. Tell them what it is.">
          <Input value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" />
        </Field>
      </Dialog>
    </Card>
  );
}

function PasswordCard({ user }) {
  const [open, setOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    if (newPassword !== confirm) { setState({ ok: false, message: "The two new passwords do not match." }); return; }
    setPending(true);
    setTimeout(() => {
      try {
        changePassword(getDatabase(), user.id, oldPassword, newPassword);
        setOpen(false);
        setOldPassword(""); setNewPassword(""); setConfirm("");
        setState({ ok: true, message: "Password changed." });
      } catch (error) {
        setState({ ok: false, message: String(error.message ?? error).split("|").pop() });
      } finally {
        setPending(false);
      }
    }, 30);
  }

  return (
    <Card>
      <CardHeader title="Your password" />
      <View style={{ padding: space.lg, gap: space.md }}>
        <Button icon="lock" onPress={() => { setOpen(true); setState(null); }}>Change my password</Button>
        {state ? (
          <Notice tone={state.ok ? "in" : "danger"} icon={state.ok ? "check" : "warning"}>{state.message}</Notice>
        ) : null}
      </View>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Change your password"
        footer={
          <>
            <Button onPress={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onPress={submit} pending={pending} pendingLabel="Changing…">Change it</Button>
          </>
        }
      >
        <Field label="Your current password">
          <Input value={oldPassword} onChangeText={setOldPassword} secureTextEntry autoCapitalize="none" />
        </Field>
        <Field label="New password" hint="At least 6 characters.">
          <Input value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" />
        </Field>
        <Field label="New password again">
          <Input value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" />
        </Field>
        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}
      </Dialog>
    </Card>
  );
}

const s = StyleSheet.create({
  who: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg },
  links: { flexDirection: "row", gap: space.sm },
});
