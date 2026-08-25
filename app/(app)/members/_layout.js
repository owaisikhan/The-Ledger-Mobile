import { Stack } from "expo-router";
import { colors } from "../../../src/lib/theme.js";

export default function MembersLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.surfaceAlt },
      }}
    />
  );
}
