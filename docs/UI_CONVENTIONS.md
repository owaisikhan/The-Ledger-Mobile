# UI conventions

The reader is one man, once a month, standing up, on a cheap Android phone,
usually checking a figure against a bank slip. Every rule here follows from
that, and the ones that differ from the desktop app differ because a phone
changed the answer, not because it was easier.

## Tokens

`src/lib/theme.js`. Named by role, never by hue, so setting the app up for a
different committee is a token swap and nothing in the markup says "green" when
the new one wants blue. The values are the desktop app's own.

Base body size is 16pt, a notch above a website's. There is no dark mode: the
app is opened for a few minutes a month and a second palette is surface area
with no reader asking for it. `app.json` pins `userInterfaceStyle: light` so the
phone's own setting cannot half-apply one.

## Colour has exactly two jobs

`in` (green) is money arriving in the committee account.
`out` (amber) is money leaving it, or owed back to it.

That is the whole system. When a palette grows a hue per *kind of thing* rather
than per *meaning*, it reads as a rainbow and stops carrying anything the label
did not already say. `danger` is reserved for a refusal or a figure below zero,
and is never a fourth category.

**Colour is never the only cue.** Money in and money out are green and amber
*and* have opposite arrows. A status is a colour *and* a word. A selected option
has a tint *and* a tick. This is not only for colourblind readers — it is for a
cheap screen in sunlight, which is exactly where this app gets used.

A negative stake gets the amber `out` treatment, an arrow, a sentence explaining
it, and an `accessibilityLabel` of its own, because a minus sign alone is thin
for something that important.

## Numbers

**A figure never wraps, truncates or clips.** "Rs 2,500,000" breaking after the
"Rs" reads for a moment as two figures. `<Money>` and `<StatCard>` hold a figure
on one line with `numberOfLines={1}` and let the *type* give way through
`adjustsFontSizeToFit`. On the desktop the layout gives way instead — a stat grid
drops from four columns to two — but on a 360dp screen there is no wider layout
to fall back to, so shrinking the glyphs is the only honest option left.

**A button label shrinks rather than truncating**, for the same reason and one
more: "Back up now" arriving as "Back up …" is a control that no longer says
what it does. That happened, and it happened the moment two buttons shared a
row.

**A column label wraps to two lines rather than truncating.** "OWES IN TOTAL"
becoming "OWES IN TO…" is a figure with no label, which is the same failure as a
colour with no word beside it.

`numeric` (tabular figures) on anything in a column. A column of money where the
digits do not line up cannot be scanned for the odd one out.

**The data is bigger than the chrome.** A figure somebody verifies is never
smaller than the label describing it. Getting that backwards is the most common
readability failure there is.

## A table is a list of cards

The desktop scrolls its tables sideways inside their own box. That works with a
mouse and a 1200px window. On 360dp a five-column table is five columns of
nothing legible, and horizontal scroll is worse on a phone than on a desktop
because there is no visible scrollbar to hint that anything is off to the right
at all.

So a row is a card: the name and its status on one line, the figures below in
`<Cell>`s that carry their own labels. `npm run screenshots` asserts that no
screen scrolls sideways.

## Everything tappable is at least 48dp

Android's own minimum, and not negotiable here. The single most common action in
this app is ticking ten members off a list, one after another, one-handed. A
36dp row means mis-taps, and a mis-tap on that screen writes a contribution
against the wrong man.

## Five tabs, not eight

The desktop has eight items in its sidebar. Eight tabs on a phone gives each
about 45dp and no room for a legible label, so the three that are *read* rather
than *worked* — past months, activity, the guide — hang off the screens that
lead to them. What is left is the monthly routine.

Labels are always shown. An icon-only tab bar makes somebody learn five glyphs
to use an app they open once a month.

## Forms: sheet or the screen?

The test is how often the job is done, not how big the form is.

- **Every month** — marking ten contributions, giving out the committee. The
  control is in the row itself, or the form is a card on the screen.
- **Set up once** — adding a member, adding a login, resetting a password. One
  button that opens a bottom sheet.

Three things every dialog in this app does:

- **No tap-outside-to-close on anything holding a form.** A stray touch while
  scrolling a list inside the sheet is indistinguishable from a deliberate
  dismissal, and it throws away everything typed. (The desktop learned the same
  thing from text selection crossing a panel edge.)
- **A refusal keeps it open.** Most of what this app does can be turned down by
  the database, and the sentence explaining why is the only part of the
  interaction that matters. Close on `ok`, never on submit.
- **Destructive actions confirm in a dialog, never inline.** An inline "are you
  sure?" grows the row and shoves every row below it down the screen, so the
  thing being aimed at moves while the question is being read.

## The refusal is the most important message the app produces

A failed action returns `{ ok: false, message }`, and the message is the
database's own refusal with its figures put back by `src/db/refusals.js`. The
screens show it untouched.

**The reason box does not exist until the database has actually refused
something.** That ordering is the whole design of the payout card: a manager
cannot push past a solvency refusal without first being told, in a sentence,
exactly what he is pushing past — which month the account runs down to what, and
what it could afford instead.

**No reason box appears for an overdrawn account**, because no reason could work.
`overridable` comes back from the write layer, which reads it off the refusal
code the trigger raised; the screen never decides that for itself.

**Success clears; failure stays where it happened.** A success message left in a
form is still there over the next entry, describing something no longer on
screen.

## Pending states

Every control that waits says so — `<Button>` swaps its label for a spinner and
a pending word, and disables.

Writes are synchronous SQLite calls, so they are wrapped in `setTimeout(…, 0)`
before running. Without that the spinner never gets a frame to paint on and the
screen appears to freeze — and the natural response to a frozen button is to
press it again, which queues a second write. Signing in uses 30ms rather than 0,
because PBKDF2 is a genuinely slow loop on the JS thread.

## Reads happen during render

`useLedger` runs its query during render rather than in an effect. Every read is
a synchronous SQLite call, so there is nothing to wait for, and reading in an
effect means every screen paints once with no data and again with it — a visible
blank frame on every navigation.

One consequence worth knowing: `revise()` bumps a single global counter and
every mounted screen re-reads. Working out which screens one withdrawal touches
is a job nobody would get right twice, and re-running a handful of aggregates
over a few thousand rows costs nothing worth measuring.

## Charts

The projection chart draws in a fixed `viewBox` and scales to its container,
rather than measuring with `onLayout`. Measuring flashes empty on the first
paint of every screen that draws one, guesses wrong until the measurement
arrives, and cannot be photographed by the screenshot check.

**The chart is never the only way to read the figures.** Every screen that draws
one lists the months underneath, and that list is the version somebody checks
against a bank slip. A chart on a 360dp screen is for the shape of the thing.

The legend is in words, and the caption names the trough month in prose, so a
reader who cannot resolve two thin lines still gets the answer.

## Sharing, not printing

`src/print/` produces PDFs, laid out for paper, from the same queries the
screens read. Nine of the ten members never open the app, so this is the whole
sharing mechanism — and on a phone it is better than the desktop's printer,
because it goes straight into the group they already talk in.

Two conventions carried over:

- **Statements read oldest-first, like a passbook.** Screens read newest-first.
  Somebody checking a statement is following a running balance downwards, and a
  running total that counts backwards is unreadable.
- **An override is reprinted in full, with the reason quoted, in a red box.**
  That is the entire point of having written one down.

## Icons

One module, `src/components/ui/Icon.js`, mapping a name to a path — the same
paths as the desktop, so the two look like one product. Drawn by hand rather
than pulled from a package: the app has to work with no internet, and a handful
of path strings is smaller and steadier than a dependency with opinions about
React versions.

Every icon sits beside its own label and is hidden from the screen reader. The
exception is an icon-only button, which carries its label in
`accessibilityLabel` — see `<IconButton>`.

## Urdu

The guide is fully translated, not summarised: a viewer who only reads Urdu
should be able to run the whole month from that screen alone. Every sentence
that described a laptop, a printer or a USB stick was rewritten rather than
dropped — a translation that tells somebody to print a sheet on a phone is worse
than no translation, because it reads as though the app has a feature it has
not.

Right-to-left is `writingDirection: "rtl"` on the text *and* `row-reverse` on
the heading, so the icon sits where the eye starts. Urdu also gets extra line
height: the script has deeper descenders and the default crowds them into the
row beneath.

`check:screens` asserts every section has Urdu, paragraph for paragraph.
