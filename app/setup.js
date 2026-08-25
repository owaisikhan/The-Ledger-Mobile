/**
 * First run.
 *
 * There is no dashboard anywhere to create the first account from, so the app
 * has to do it itself -- the most commonly forgotten piece of an offline build.
 *
 * The months already collected are written as real months of contributions
 * rather than one opening balance, because "how much has Iqbal put in" is a
 * question that gets asked, and an opening balance cannot answer it. Any month
 * somebody actually missed is unticked afterwards on the month screen.
 *
 * It is one screen in three steps rather than three screens: on a phone, a
 * wizard that loses what was typed when you go back to check something is worse
 * than a long scroll.
 */
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Body, Button, Card, CardHeader, Field, Icon, IconButton, Input, MoneyInput,
  Notice, Small, Title,
} from "../src/components/ui/index.js";
import { useSession } from "../src/lib/session.js";
import { getDatabase } from "../src/db/handle.js";
import { createUser } from "../src/db/auth.js";
import { bootstrapCommittee } from "../src/db/actions.js";
import { seedDemo } from "../src/db/seed-demo.js";
import { colors, space, type } from "../src/lib/theme.js";
import { thisMonthStart } from "../src/lib/date-helpers.js";
import { siteConfig } from "../src/lib/siteConfig.js";

export default function SetupScreen() {
  const { adopt } = useSession();
  const insets = useSafeAreaInsets();

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const [names, setNames] = useState(["", ""]);
  const [startMonth, setStartMonth] = useState(thisMonthStart().slice(0, 7));
  const [monthsCollected, setMonthsCollected] = useState("0");

  const [contribution, setContribution] = useState("4000");
  const [term, setTerm] = useState("15");
  const [maxPayout, setMaxPayout] = useState("");
  const [buffer, setBuffer] = useState("50000");

  const [state, setState] = useState(null);
  const [pending, setPending] = useState(false);

  const setName = (index, value) =>
    setNames((all) => all.map((n, i) => (i === index ? value : n)));

  function submit() {
    if (password !== confirm) { setState({ ok: false, message: "The two passwords do not match." }); return; }
    setState(null);
    setPending(true);

    setTimeout(() => {
      const db = getDatabase();
      let manager;
      try {
        manager = createUser(db, {
          username, fullName: fullName || "Committee Manager", password, role: "manager",
        });
      } catch (error) {
        setPending(false);
        setState({ ok: false, message: String(error.message ?? error).split("|").pop() });
        return;
      }

      // Adopt the new login before bootstrapping: every ledger row it writes
      // needs a created_by, and the database will not take one without.
      adopt(manager);

      const result = bootstrapCommittee({
        memberNames: names, startMonth, monthsCollected,
        contribution, termMonths: term, maxPayout, safetyBuffer: buffer,
      });

      setPending(false);
      setState(result);
      if (result.ok) router.replace("/(app)");
    }, 30);
  }

  function loadDemo() {
    setPending(true);
    setTimeout(() => {
      const db = getDatabase();
      const result = seedDemo(db);
      setPending(false);
      if (!result.seeded) { setState({ ok: false, message: result.message }); return; }
      router.replace("/login");
    }, 30);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[s.page, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 4 }}>
          <Title style={{ fontSize: type.display }}>Set up the committee</Title>
          <Body muted>
            Once, on this phone. Everything after this is the monthly routine.
          </Body>
        </View>

        <Card>
          <CardHeader title="Your login" description="You will be the manager — the only person who can record anything." />
          <View style={s.body}>
            <Field label="Your name">
              <Input value={fullName} onChangeText={setFullName} placeholder={siteConfig.managerName} />
            </Field>
            <Field label="Username" hint="What you type to sign in. At least 3 characters.">
              <Input value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="arshad" />
            </Field>
            <Field label="Password" hint="At least 6 characters.">
              <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
            </Field>
            <Field label="Password again">
              <Input value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" />
            </Field>
          </View>
        </Card>

        <Card>
          <CardHeader
            title="The members"
            description="Everybody who pays in, including you. They do not need logins."
          />
          <View style={s.body}>
            {names.map((name, index) => (
              <View key={index} style={s.nameRow}>
                <Input
                  value={name}
                  onChangeText={(value) => setName(index, value)}
                  placeholder={`Member ${index + 1}`}
                  style={{ flex: 1 }}
                />
                {names.length > 2 ? (
                  <IconButton
                    name="cross"
                    label={`Remove member ${index + 1}`}
                    onPress={() => setNames((all) => all.filter((_, i) => i !== index))}
                  />
                ) : null}
              </View>
            ))}
            <Button icon="plus" onPress={() => setNames((all) => [...all, ""])}>
              Add another member
            </Button>
          </View>
        </Card>

        <Card>
          <CardHeader
            title="The committee's terms"
            description="What the members have agreed. All of it can be changed later, by vote."
          />
          <View style={s.body}>
            <Field label="Each person pays, per month">
              <MoneyInput value={contribution} onChangeText={setContribution} />
            </Field>
            <Field label="The agreed amount handed over each month" hint="What one person receives when it is his turn.">
              <MoneyInput value={maxPayout} onChangeText={setMaxPayout} placeholder="145000" />
            </Field>
            <Field label="A withdrawal is repaid over (months)">
              <Input value={term} onChangeText={(v) => setTerm(v.replace(/[^\d]/g, ""))} keyboardType="number-pad" />
            </Field>
            <Field
              label="The account must never drop below"
              hint="The cushion. The app refuses a withdrawal that would take the account under it, unless you record a reason."
            >
              <MoneyInput value={buffer} onChangeText={setBuffer} />
            </Field>
          </View>
        </Card>

        <Card>
          <CardHeader
            title="History"
            description="If the committee has been running a while, say so and the months are written in as real contributions."
          />
          <View style={s.body}>
            <Field label="The month it started" hint="Four digits, a dash, two digits — for example 2025-05.">
              <Input
                value={startMonth}
                onChangeText={setStartMonth}
                placeholder="2025-05"
                keyboardType="numbers-and-punctuation"
                autoCorrect={false}
              />
            </Field>
            <Field
              label="Months already collected"
              hint="Everybody is marked as having paid these months. Untick anybody who actually missed one afterwards, on the month screen."
            >
              <Input
                value={monthsCollected}
                onChangeText={(v) => setMonthsCollected(v.replace(/[^\d]/g, ""))}
                keyboardType="number-pad"
              />
            </Field>
          </View>
        </Card>

        {state?.ok === false ? <Notice tone="danger" icon="warning">{state.message}</Notice> : null}

        <Button variant="primary" full onPress={submit} pending={pending} pendingLabel="Setting up…">
          Set the committee up
        </Button>

        <Card flat>
          <View style={s.body}>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <Icon name="info" size={20} color={colors.textLight} />
              <Body muted style={{ flex: 1 }}>
                Just looking? Load a worked example — ten members, thirteen months of history, two
                hand-overs, an over-payment and a corrected mistake.
              </Body>
            </View>
            <Button onPress={loadDemo} pending={pending} pendingLabel="Building it…">
              Fill with example data
            </Button>
            <Small>
              It signs in as <Body style={{ fontWeight: "700" }}>arshad</Body> /{" "}
              <Body style={{ fontWeight: "700" }}>committee2026</Body>. To start again for real,
              clear the app&rsquo;s storage in Android settings.
            </Small>
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: space.lg, gap: space.lg },
  body: { padding: space.lg, gap: space.md },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
