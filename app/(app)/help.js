/**
 * The guide, in English and Urdu.
 *
 * Urdu is laid out right-to-left properly rather than just having the words
 * swapped in: `writingDirection: "rtl"` on the text and `flexDirection:
 * "row-reverse"` on the heading, so the icon sits where the eye starts. Getting
 * that wrong produces a page that is technically translated and physically
 * unreadable.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import Screen from "../../src/components/ui/Screen.js";
import { Body, Button, Card, Heading, Icon } from "../../src/components/ui/index.js";
import { GUIDE } from "../../src/components/committee/guide.js";
import { colors, space, type } from "../../src/lib/theme.js";

export default function HelpScreen() {
  const [lang, setLang] = useState("en");
  const rtl = lang === "ur";

  return (
    <Screen
      title="Guide"
      back
      description="What each screen does, and the order the month happens in."
      actions={
        <>
          <Button
            variant={lang === "en" ? "primary" : "default"}
            onPress={() => setLang("en")}
            accessibilityLabel="Read the guide in English"
          >
            English
          </Button>
          <Button
            variant={rtl ? "primary" : "default"}
            onPress={() => setLang("ur")}
            accessibilityLabel="Read the guide in Urdu"
          >
            اردو
          </Button>
        </>
      }
    >
      {GUIDE.map((section, index) => {
        const copy = section[lang];
        return (
          <Card key={index}>
            <View style={[s.body, rtl && { alignItems: "flex-end" }]}>
              <View style={[s.head, rtl && { flexDirection: "row-reverse" }]}>
                <View style={s.badge}>
                  <Icon name={section.icon} size={19} color={colors.primary} />
                </View>
                <Heading style={[{ flex: 1 }, rtl && s.rtlText]}>{copy.title}</Heading>
              </View>

              {copy.body.map((paragraph, i) => (
                <Text key={i} style={[s.paragraph, rtl && s.rtlText]}>
                  {paragraph}
                </Text>
              ))}
            </View>
          </Card>
        );
      })}

      <Body muted style={{ textAlign: "center", marginBottom: space.lg }}>
        Committee Manager — the records live on this phone and nowhere else.
      </Body>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { padding: space.lg, gap: space.sm },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, marginBottom: 2 },
  badge: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center",
  },
  paragraph: {
    fontSize: type.body, color: colors.textLight,
    // Urdu needs the extra leading: the script has deeper descenders and the
    // default line height crowds them into the row beneath.
    lineHeight: type.body * 1.6,
  },
  rtlText: { writingDirection: "rtl", textAlign: "right", lineHeight: type.body * 1.9 },
});
