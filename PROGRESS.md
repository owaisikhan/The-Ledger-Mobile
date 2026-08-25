# Where this stands

Written so the next session — or the next person — can tell the difference
between what has been proven and what merely compiles. The desktop app has a
file like this for the same reason, and its opening line applies here too: a
build that succeeded is not evidence.

## What has actually been run

**The money rules, exhaustively.** `npm run check:sql` — 85 checks, all passing.
It runs the real migrations, the real `data-service.js` and the real
`actions.js` against `node:sqlite`, through the same interface the phone uses.
Most of it asserts that a rule refuses.

Among them, the ones worth naming:

- The closed-form fund simulation is compared step by step against a
  transcription of the desktop's PL/pgSQL loop, over 200 randomised committees —
  random member counts, contributions, terms, part-paid months, existing
  withdrawals both from earlier months and from the month in progress.
- The projection and the refusal are asserted to agree: for five amounts, what
  the screen predicts and what the trigger does are checked to match. A refusal
  that contradicts the app's own chart is the bug that destroys trust in the
  whole thing.
- Every refusal is asserted to come back as a sentence, never a constraint name
  or an unmapped code.
- PBKDF2, HMAC and SHA-256 are checked against Node's own `crypto`.

**Every screen renders.** `npm run check:screens` — 31 checks, all passing.
Each screen is mounted with the demo committee behind it, and what each must say
is asserted, along with what a viewer must not be offered.

**Every screen has been looked at.** `npm run screenshots`, at 360×760. It
caught three bugs the other two checks passed: the projection chart never drew
its first frame, three column labels truncated to "OWES IN TO…", and the backup
button read "Back up …". None of them scroll sideways.

**The Android bundle builds.** `npx expo export --platform android` — 1450
modules, 3.2MB of Hermes bytecode. Every import resolves.

## What has NOT been run

**No Android device. No emulator. No APK.** Nothing in this repo has executed on
Android. That is the headline, and everything below is a consequence of it.

In particular:

- **`expo-sqlite` has never opened a database on a phone.** Every check here
  runs against `node:sqlite`. The two are the same SQLite, and the schema uses
  nothing exotic (generated columns are 3.31+, `RAISE(ABORT)` and partial
  indexes are far older), but the *binding* is a different piece of software.
  The synchronous API (`execSync`, `getAllSync`) is what every screen depends on
  — if it behaves differently under load, it shows up everywhere at once.
- **Backup and restore have never moved a real file.** `serializeSync()`,
  `File.write()`, the share sheet, `File.pickFileAsync()`, and deleting the
  `-wal` and `-shm` sidecars before writing over the database — all of it is
  stubbed in the checks. This is the one destructive action in the app and the
  one most in need of a real trial. **Try it on a phone with a demo committee
  before trusting it with a real one.**
- **The PDF share has never produced a PDF.** `expo-print`'s HTML-to-PDF and
  `expo-sharing`'s sheet are both stubbed. The HTML itself is ordinary and
  printed by the same code path on any device, but nobody has seen the output.
- **Urdu has never been rendered by Android's text engine.** The guide is fully
  translated and the layout is right-to-left, but Urdu shaping is a real
  typographic job and the system font on an Android 9 handset may or may not do
  it well. Look at the guide on the actual phone.
- **Android 9 specifically.** React Native 0.86 sets `minSdkVersion 24` and
  `app.json` pins it, so it should install and run. Nothing has confirmed it.
- **Performance on an old phone.** Signing in runs 10,000 rounds of PBKDF2 in
  JavaScript — about 200ms on a developer laptop, so expect over a second under
  Hermes on a 2018 handset. That is acceptable for something typed once a
  sitting, but it has not been measured. The iteration count is stored in the
  hash, so it can be lowered without locking anybody out.
- **`react-native-svg` on a device.** The screenshots render the chart through a
  stub that emits the same SVG elements react-native-svg produces on the web.
  The real library on Android draws with its own native renderer.

## Expo Go is not an option on Android 9

Confirmed on the target phone: *"Project is incompatible with this version of
Expo Go. This project requires a newer version."* Expo Go only runs the SDK
versions compiled into it, and the Play Store serves an older Expo Go to an
older Android, so there is no update that fixes it.

Everything below therefore needs a real build. `eas build --profile
development` gives the same hot-reload loop Expo Go would have; `--profile
preview` gives the standalone APK, and is the only build in which the backup
share and the PDF share behave the way they will in Arshad's hands.

## The first hour on a real phone

In this order, because a later step's failures are much harder to read if an
earlier one is still broken.

1. `npm run apk` (or `eas build -p android --profile preview`), install it.
2. Open it. The setup screen should appear. Press **Fill with example data**,
   then sign in as `arshad` / `committee2026`.
3. Check the dashboard's figures against `npm run seed:demo`. They should be
   identical: Rs 420,534 in the account, Rs 125,500 safe, the trough −Rs 77,645
   in May 2027.
4. Try to hand over Rs 145,000. It must refuse, name May 2027, and offer the
   reason box. Try Rs 500,000 — it must refuse and offer nothing.
5. **Back up.** Check the file arrives wherever you sent it.
6. **Restore it,** on the same phone, and check the figures are unchanged. Then
   restore it onto a second phone if there is one.
7. Share a month summary and a member statement. Open both PDFs.
8. Read the guide in Urdu.
9. Close the app, reopen it. It must ask for the password again.

Only after 5 and 6 is it safe to set up the real committee.

## Dependency pins that are not cosmetic

Two, and both will look like arbitrary version-fiddling to anybody who has not
hit them:

- **`@babel/preset-react` must stay on `^7`.** Its 8.x line requires
  `@babel/core@^8` while everything else in an Expo project is on Babel 7.
  Installing "latest" makes every subsequent `npm install` fail with ERESOLVE —
  and the first casualty is EAS installing `expo-dev-client` mid-build, which
  fails the build with a wall of Babel peer-dependency warnings that name
  neither the cause nor this file.
- **`react-dom` must match `react` exactly**, or expo-router's web support
  resolves a newer one and does the same thing.

With both pinned, plain `npm install` works with no flags. If a future change
makes `--legacy-peer-deps` necessary again, that is the signal something has
been unpinned, not a reason to add the flag.

## Known rough edges

- **Nothing warns before the phone fills up.** A committee of ten writes about a
  dozen rows a month, so the database will not reach a megabyte in a decade —
  this is theoretical, but it is not handled.
- **No way to edit the committee's start month** after setup. Everything else in
  Settings can be changed; that one would renumber every cycle.
- **The activity screen caps at 300 entries** with no pager. That is over two
  years for this committee, and the desktop app's reasoning about capping a list
  you are going to total does not apply here (nothing is totalled on that
  screen) — but a committee that runs for a decade will eventually lose the tail.
- **Restoring a backup does not verify the two identities hold** before
  overwriting. It checks the file is this app's database, with this app's
  migrations, and has members in it. It does not check that the stakes still add
  up to the balance. They cannot fail to, given the rules, unless the file was
  edited outside the app — but that is exactly when somebody would be restoring.
- **`expo-sqlite`'s web build cannot run this app.** It needs synchronous calls
  from the main thread, which browsers do not allow off a worker. That only
  affects `npx expo start --web`; it does not affect the checks, which use
  `node:sqlite`, or Android, which uses the native binding.

## Version

0.1.0 — the first port. Ported from Offline Committee Manager 0.2.0, whose
fifteen migrations are collapsed into six here, with the lessons of its bug-fix
migrations (011, 013, 015) built in rather than replayed. Each is cited in the
migration that carries it.
