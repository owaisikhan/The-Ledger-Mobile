/**
 * The shell, and the gate.
 *
 * The check lives here rather than in each screen, so everything under it is
 * covered by default rather than by somebody remembering. The manager check
 * inside every write in `actions.js` is the second fence, and the triggers are
 * the one that actually holds.
 *
 * ## Five tabs, not eight
 *
 * The desktop app has eight items in its sidebar. A phone tab bar with eight
 * icons gives each one about 45dp and no room for a legible label, so the three
 * that are read rather than worked -- past months, activity, the guide -- move
 * inside the screens that lead to them. What is left is the monthly routine:
 * the dashboard, this month's work, the members, the projection, and settings.
 */
import { Redirect, Tabs } from "expo-router";
import { Platform, View } from "react-native";

import { useSession } from "../../src/lib/session.js";
import { getSetupState } from "../../src/db/data-service.js";
import Icon from "../../src/components/ui/Icon.js";
import { colors, type, TOUCH_TARGET } from "../../src/lib/theme.js";

function tabIcon(name) {
  // eslint-disable-next-line react/display-name
  return ({ color }) => <Icon name={name} size={23} color={color} />;
}

export default function AppLayout() {
  const { user } = useSession();

  const setup = getSetupState();
  if (!setup.isReady) return <Redirect href="/setup" />;
  if (!user) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textLight,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: TOUCH_TARGET + 26,
          paddingTop: 6,
          paddingBottom: Platform.OS === "ios" ? 0 : 8,
        },
        // The label is always shown. An icon-only tab bar makes people learn
        // five glyphs to use an app they open once a month.
        tabBarLabelStyle: { fontSize: type.tiny, fontWeight: "600" },
        tabBarHideOnKeyboard: true,
        sceneContainerStyle: { backgroundColor: colors.surfaceAlt },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarIcon: tabIcon("dashboard") }} />
      <Tabs.Screen name="month" options={{ title: "This month", tabBarIcon: tabIcon("month") }} />
      <Tabs.Screen name="members" options={{ title: "Members", tabBarIcon: tabIcon("members") }} />
      <Tabs.Screen name="projection" options={{ title: "Projection", tabBarIcon: tabIcon("projection") }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: tabIcon("settings") }} />

      {/* Reached from the screens that lead to them, not from the tab bar. */}
      <Tabs.Screen name="months" options={{ href: null }} />
      <Tabs.Screen name="activity" options={{ href: null }} />
      <Tabs.Screen name="help" options={{ href: null }} />
    </Tabs>
  );
}
