/**
 * Tokens.
 *
 * Named by role, never by hue, so setting the app up for a different committee
 * is a token swap and nothing in the markup says "green" when the new one wants
 * blue. These are the desktop app's own values -- the same committee, the same
 * two colours meaning the same two things.
 *
 * ## Colour has exactly two jobs
 *
 * `in` (green) is money arriving in the committee account.
 * `out` (amber) is money leaving it, or owed back to it.
 *
 * That is the whole system. When a palette grows a hue per KIND of thing rather
 * than per MEANING, it reads as a rainbow and stops carrying anything the label
 * did not already say. `danger` is reserved for a refusal or a figure below
 * zero, and is never a fourth category.
 *
 * **Colour is never the only cue.** Money in and money out are green and amber
 * AND have opposite arrows. A status is a colour AND a word. This is not only
 * for colourblind readers -- it is for a cheap phone screen in bad light, in
 * sunlight, which is where this app gets used.
 *
 * ## No dark mode
 *
 * Same reasoning as the desktop, and one more: this app is opened for a few
 * minutes a month, against a bank slip. A second palette is surface area with
 * no reader asking for it. `app.json` pins `userInterfaceStyle: light` so the
 * phone's own setting cannot half-apply one.
 */

export const colors = {
  primary: "#0d5c63",
  primaryHover: "#0a464c",
  primarySoft: "#e6f2f2",

  surface: "#ffffff",
  surfaceAlt: "#f6f7f5",
  surfaceSunk: "#eef0ec",
  border: "#dcdfd8",
  borderStrong: "#b9bfb2",

  text: "#23261f",
  textLight: "#5d6357",
  heading: "#14180f",

  in: "#15803d",
  inSoft: "#e7f5ec",
  out: "#b45309",
  outSoft: "#fdf1e3",

  danger: "#b91c1c",
  dangerSoft: "#fdeaea",
  warning: "#a16207",
  warningSoft: "#fdf6e3",

  white: "#ffffff",
};

/**
 * Type.
 *
 * A notch larger than a website's, for the same reason the desktop app is: this
 * is read next to a bank slip, often by somebody over forty, often in poor
 * light. On a phone there is a second reason -- a figure at 13px on a 5-inch
 * screen held at arm's length is not a figure anybody checks, it is a figure
 * they take on trust, and this app exists so that nobody has to.
 */
export const type = {
  display: 30,
  h1: 23,
  h2: 19,
  h3: 17,
  body: 16,
  small: 14,
  tiny: 12.5,
};

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
};

/**
 * Every tappable thing is at least this tall.
 *
 * 48dp is Android's own minimum and it is not negotiable here: the single most
 * common action in this app is ticking ten members off a list, one after
 * another, with a phone in one hand. A 36dp row means mis-taps, and a mis-tap
 * on this screen writes a contribution against the wrong man.
 */
export const TOUCH_TARGET = 48;

export const shadow = {
  card: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  raised: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
};

/**
 * Tabular figures.
 *
 * A column of money where the digits do not line up is a column nobody can scan
 * for the odd one out. `fontVariant: ['tabular-nums']` works on iOS and on
 * Android from API 26; below that it is ignored rather than breaking, and the
 * monospace fallback in `mono` is there for anything that genuinely must align.
 */
export const numeric = {
  fontVariant: ["tabular-nums"],
};

export const mono = {
  fontFamily: "monospace",
};
