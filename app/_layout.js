/**
 * The root.
 *
 * Opens the database and applies the migrations before anything renders, which
 * is why every screen below this can read synchronously and none of them needs
 * a loading state. If that fails there is nothing worth showing but the reason,
 * so it is shown in full -- an offline app that cannot open its own books has
 * no second place to look.
 */
import { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { openDatabase } from "../src/db/connection.js";
import { SessionProvider } from "../src/lib/session.js";
import { colors, space, type } from "../src/lib/theme.js";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    try {
      openDatabase();
      setReady(true);
    } catch (caught) {
      setError(caught);
    } finally {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, []);

  if (error) {
    return (
      <SafeAreaProvider>
        <ScrollView contentContainerStyle={s.fatal}>
          <Text style={s.fatalTitle}>The app could not open its records</Text>
          <Text style={s.fatalBody}>
            Nothing has been lost — this is the app failing to start, not the books failing. Close
            it and open it again. If it keeps happening, restore the most recent backup from
            another device.
          </Text>
          <Text style={s.fatalDetail}>{String(error?.message ?? error)}</Text>
        </ScrollView>
      </SafeAreaProvider>
    );
  }

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" backgroundColor={colors.surface} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.surfaceAlt },
            animation: "fade",
          }}
        />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  fatal: { flexGrow: 1, justifyContent: "center", padding: space.xl, gap: space.md, backgroundColor: colors.surfaceAlt },
  fatalTitle: { fontSize: type.h1, fontWeight: "700", color: colors.heading },
  fatalBody: { fontSize: type.body, color: colors.text, lineHeight: type.body * 1.5 },
  fatalDetail: { fontSize: type.small, color: colors.textLight, fontFamily: "monospace", marginTop: space.md },
});
