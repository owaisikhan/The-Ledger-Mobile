# Committee Manager — mobile

An offline Android app for running a monthly committee. It keeps its books in a
SQLite database on the phone, and never touches the internet.

Built for Muhammad Arshad, who manages a committee of ten. It is a port of
[Offline Committee Manager](../Offline-Committee-Manager-App), the Windows
desktop version, and shares its rules, its wording and its icon.

<p>
  <img src="docs/screenshots/dashboard.png" width="240" alt="The dashboard: the balance, what is safe to hand over, and why the agreed amount does not fit">
  <img src="docs/screenshots/this-month.png" width="240" alt="This month: who has paid, and the withdrawal card">
  <img src="docs/screenshots/one-member.png" width="240" alt="One member: his stake, what he has taken, and every entry">
</p>

## What a committee is

Ten people each pay Rs 4,000 a month into a shared account. Each month the pot
is handed to one of them, in turn. The person who takes it repays it month by
month **on top of** his ordinary contribution, and when the rotation comes round
again he takes another. It runs indefinitely, until the members agree to wind it
up and divide what is left.

Two things make this one harder than it looks:

- **The repayment is flexible.** If a man's installment is Rs 8,267 he may pay
  Rs 20,000. That does not lower the installment — it ends the withdrawal
  sooner, which puts the money back in the account earlier.
- **The withdrawal is flexible.** He can take less than the agreed amount.

## The timing problem the app exists for

With ten members the turn comes round every ten months, but a withdrawal is
repaid over fifteen. So for the first year and a bit, full-size payouts go out
while the repayment stream behind them is still building up, and the savings
already banked have to cover the gap.

**This is invisible from the bank balance.** On the demo committee's figures —
Rs 420,534 in the account — handing over the agreed Rs 145,000 a month bottoms
out at −Rs 77,645 in May 2027. Rs 125,500 holds. Four hundred thousand rupees
looks like plenty right up to the month it is not.

It is also temporary. Once every member is repaying more than one withdrawal at
a time, the repayments arriving each month add up to the whole payout going out,
and the account grows by the month's contributions — Rs 40,000 — whatever the
payout is. There is no permanent ceiling; there is only the ramp. So "cannot
afford this" and "cannot afford this yet" are different answers, and the app
says which one it means.

`maxSafePayout()` binary-searches the real month-by-month simulation for the
largest amount that never breaches the cushion. `payoutLevers()` sizes the three
ways out: hand over less, repay faster, or everyone contributes more.

## What the database will not let you do

All of this is triggers, constraints and partial indexes in
`src/db/migrations/`, not checks in React.

**The ledger is append-only.** No update, no delete, for anybody. A mistake is
corrected by writing the opposite entry; both stay visible and cancel out in
every total.

**A withdrawal larger than the account holds is refused outright**, and no
override gets past it. The money is not there.

**A withdrawal that would run the account below its cushion is refused too** —
but that one is policy rather than physics, so it goes through if the manager
types a reason. The reason is kept on the entry for good and reprinted on the
month's summary for the other nine to read.

**One payout a month, one contribution per member per month.** A second is a
typo, or something filed under the wrong heading.

**A repayment cannot exceed what is owed.**

**Nothing posts into a closed month** until it is reopened.

**Every figure is a whole number of rupees**, held there by a check constraint
rather than by rounding on the way to the screen — because ten rows each rounded
to the rupee do not add up to the rounded total.

## Two identities everything rests on

```
bank balance    = sum of every ledger row's fund_delta
member's stake  = what he has put in, less what he still owes
                = the same sum, filtered to his rows
```

So the members' stakes always add up to exactly the money in the account. That
is the figure divided up if the committee is ever wound up, and it cannot drift,
because it is not stored anywhere — it is one sum read two ways. `check:sql`
asserts it after every operation it performs.

A stake can be negative: a man who has taken Rs 124,000 out and put Rs 64,000 in
has a stake of −Rs 31,733 until he repays.

## Running it

```bash
npm install
```

### Expo Go does not work, and cannot be made to

This project is on Expo SDK 57. Expo Go only runs the SDK versions baked into
whatever build of it the Play Store gives you — and on an older Android the Play
Store serves an older Expo Go. On the Android 9 phone this was built for, it
refuses with *"Project is incompatible with this version of Expo Go"*, and there
is no update available to fix it.

So the development loop is a **development build**: the same app with the same
SDK compiled in, which still connects to the dev server with hot reload. It is
built once and then behaves exactly as Expo Go would.

```bash
npm i -g eas-cli
eas login
eas build --platform android --profile development   # once
npm start                                            # then, as usual
```

Scan the QR code with the development build rather than with Expo Go. Install
it once and it is only rebuilt when a native dependency changes; ordinary code
changes just reload.

`expo-dev-client` is already a dependency, so EAS does not have to install it
mid-build. **Two version pins keep `npm install` working without
`--legacy-peer-deps`**, and both were arrived at the hard way:

- `@babel/preset-react` is pinned to `^7`. Its 8.x line requires
  `@babel/core@^8`, and every other Babel package an Expo project pulls in is
  on 7 — installing "latest" poisons the whole tree, and the first thing to
  fail afterwards is EAS trying to add `expo-dev-client`.
- `react-dom` is pinned to exactly React's version, because expo-router's web
  support otherwise resolves a newer one.

On first run the app asks for a manager login and the committee's terms. There
is a "Fill with example data" button on that screen for a worked committee — ten
members, thirteen months of history, two hand-overs, an over-payment and a
corrected mistake. It signs in as `arshad` / `committee2026`, or `ammar` /
`viewer2026` for the read-only view.

## Checking a change

```bash
npm run check        # both of the below
npm run check:sql    # 85 checks against a throwaway SQLite database
npm run check:screens # 31 checks: every screen rendered against real data
```

`check:sql` is the one that matters. Most of it asserts that a rule **refuses**
— a money rule nobody has tried to break is a money rule nobody has tested. Add
to it whenever you add a rule.

Then look at the screens:

```bash
npm i --no-save playwright
npm run screenshots  # every screen at 360x760, into screenshots/
```

Three real bugs in this app were invisible to a clean bundle and obvious in a
screenshot. See `CLAUDE.md` for what that check does and does not prove.

```bash
npm run seed:demo    # prints the demo committee's figures, for the README
```

## Building an APK for the phone

The standalone app, with no dev server attached — this is what Arshad actually
runs, and the only build in which the backup share and the PDF share behave the
way they will in his hands.

```bash
eas build --platform android --profile preview   # or: npm run apk
```

That produces an installable `.apk`. Download it on the phone and open it —
Android will ask you to allow installing from that source.

To build locally instead you need the Android SDK and a JDK:

```bash
npm run prebuild     # generates android/
npm run android      # builds and installs on a connected device
```

**Android 9 works.** React Native 0.86 sets `minSdkVersion 24` (Android 7.0),
and `app.json` pins it explicitly so a future dependency cannot quietly raise
it. Nothing in the app uses an API newer than that.

## Backing up — the thing to actually tell the owner

The books live in the app's private storage. Android deletes that when the app
is uninstalled, and it is not in any photo or document backup. **Uninstalling
this app destroys the committee's records**, and Android's own uninstall dialog
will not say so.

Settings has a "Back up" button that produces one file and opens the share
sheet. Send it to yourself on WhatsApp, by email, onto a memory card — anywhere
that is not this phone. Once a month, after closing the month, is enough.

One file holds everything, including the logins. After restoring, the passwords
are the ones from the backup, not whatever was set up on the phone.

## Who can do what

| | Manager | Viewer |
|---|---|---|
| See everything, share statements | yes | yes |
| Record contributions, payouts, repayments | yes | no |
| Reverse an entry, close or reopen a month | yes | no |
| Change the committee's terms | yes | no |
| Add logins, reset other people's passwords | yes | no |

The app asks for the password every time it opens, and the session does not
survive closing it. That is deliberate: handing somebody the phone to look at a
figure must not hand over the authority to record a payment in your name.

## Layout

```
app/                    the screens (expo-router)
  (app)/                dashboard, month, members, months, activity,
                        projection, settings, guide
  login.js setup.js     outside the shell, because nobody is signed in yet
src/
  db/migrations/        the rules
  db/                   data-service (reads), actions (writes), auth, backup,
                        the fund simulation
  components/ui/        knows nothing about committees
  components/committee/ everything that does
  print/                the PDFs the other nine members receive
  lib/                  theme, dates, money, session
scripts/                the checks, the screenshots, the demo figures
```

See `CLAUDE.md` for how to work in here and `PROGRESS.md` for what has and has
not actually been run.
