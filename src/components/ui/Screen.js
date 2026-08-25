/**
 * The frame every screen sits in.
 *
 * One place that knows about the notch, the tab bar and the scroll behaviour,
 * so no screen has to. The header scrolls away with the content rather than
 * pinning: these screens are read top to bottom, and a fixed header costs about
 * a tenth of a small phone's height on every one of them.
 */
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";

import { Body, IconButton, Title } from "./index.js";
import { colors, space, type } from "../../lib/theme.js";

export default function Screen({
  title, description, actions, children, back = false, onRefresh, scroll = true,
}) {
  const insets = useSafeAreaInsets();

  const content = (
    <>
      {title ? (
        <View style={s.header}>
          {back ? (
            <View style={{ marginLeft: -space.md, marginBottom: -space.sm }}>
              <IconButton name="back" label="Go back" onPress={() => router.back()} />
            </View>
          ) : null}
          <Title>{title}</Title>
          {description ? <Body muted>{description}</Body> : null}
          {actions ? <View style={s.actions}>{actions}</View> : null}
        </View>
      ) : null}
      {children}
    </>
  );

  if (!scroll) {
    return (
      <View style={[s.page, { paddingTop: insets.top + space.md }]}>{content}</View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[
        s.page,
        { paddingTop: insets.top + space.md, paddingBottom: space.xxl },
      ]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh
          ? <RefreshControl refreshing={false} onRefresh={onRefresh} tintColor={colors.primary} />
          : undefined
      }
    >
      {content}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: space.lg, gap: space.lg },
  header: { gap: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
});
