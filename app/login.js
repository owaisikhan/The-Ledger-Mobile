/**
 * Signing in.
 *
 * Asked for on every cold start, on purpose -- see `src/db/auth.js`. The screen
 * says why in one line, because an app that asks for a password every time
 * without explaining itself reads as broken rather than careful.
 */
import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Body, Button, Field, Input, Notice, Small, Title } from "../src/components/ui/index.js";
import { useSession } from "../src/lib/session.js";
import { siteConfig } from "../src/lib/siteConfig.js";
import { colors, space, type } from "../src/lib/theme.js";

export default function LoginScreen() {
  const { signIn } = useSession();
  const insets = useSafeAreaInsets();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  function submit() {
    if (!username || !password) {
      setError("Enter your username and password.");
      return;
    }
    setError(null);
    setPending(true);

    // Hashing is a deliberately slow loop on the JS thread. Yielding a frame
    // first lets the button actually paint its spinner, instead of the screen
    // freezing for a second with no sign it heard the tap.
    setTimeout(() => {
      const found = signIn(username, password);
      setPending(false);
      if (found) router.replace("/(app)");
      else setError("That username and password do not match.");
    }, 30);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[s.page, { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.brand}>
          <Image source={require("../assets/icon.png")} style={s.logo} />
          <Title style={{ fontSize: type.display }}>{siteConfig.name}</Title>
          <Body muted>{siteConfig.committeeName}</Body>
        </View>

        <View style={s.form}>
          <Field label="Username">
            <Input
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              placeholder="arshad"
              returnKeyType="next"
            />
          </Field>

          <Field label="Password">
            <Input
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          </Field>

          {error ? <Notice tone="danger" icon="warning">{error}</Notice> : null}

          <Button variant="primary" full onPress={submit} pending={pending} pendingLabel="Checking…">
            Sign in
          </Button>

          <Small>
            The committee&rsquo;s records are kept on this phone and nowhere else. Signing in every
            time is what stops somebody who is handed the phone from recording a payment in your
            name.
          </Small>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: space.xl, gap: space.xxl, justifyContent: "center" },
  brand: { alignItems: "center", gap: 6 },
  logo: { width: 84, height: 84, borderRadius: 20, marginBottom: space.sm },
  form: { gap: space.md },
});
