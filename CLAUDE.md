# Working in this repo

Committee Manager is an offline Android app for one man — Muhammad Arshad — to
run the monthly committee he manages for ten people. It is a port of the Windows
desktop version in `Offline-Committee-Manager-App`, and the two are meant to
stay recognisably the same product.

There is no cloud, no Supabase, no internet, and no server. Read `README.md` for
what a committee is and what the rules mean. This file is how to work here.

## Who reads the screens

One person, once a month, standing up, on a cheap Android phone, usually with a
bank slip or a notebook in his other hand. That is why the type is a notch
larger than a website's, why every tappable thing is at least 48dp, why nothing
is hidden behind a long-press, and why colour is never the only thing carrying a
meaning.

Nine other people never open the app at all — what they see is a PDF he shares
into the WhatsApp group, so `src/print/` is a real feature, not a stylesheet
bolted on at the end.

## The rule that decides most arguments

**The money rules live in the database, not in React.** The append-only ledger,
the repayment ceiling, the one-payout-a-month rule, the solvency refusal — all
of them are triggers, constraints or partial indexes in `src/db/migrations/`. An
application check is a courtesy that a restored backup or a future refactor
walks straight past.

Two consequences, both non-negotiable:

- **Never add a money rule in `actions.js`.** If it matters, it goes in a
  migration. `actions.js` passes what was typed and hands the database's own
  refusal back to the screen.
- **Never move a rule into a screen** so it can show a nicer message. Add the
  message to `refusals.js` instead; see below.

### What the desktop repo said, and why this one is not a violation of it

`Offline-Committee-Manager-App/CLAUDE.md` says, in as many words: *"Never swap
Postgres for SQLite. Every rule above disappears silently and nothing in the UI
complains, because the UI check was only ever the courtesy."*

Android leaves no choice about the engine. What that instruction is actually
protecting is the rules, not Postgres — so the rules came too, rather than being
reimplemented in JavaScript on the way past:

| | Desktop | Here |
|---|---|---|
| Append-only ledger | trigger | trigger |
| One payout a month | partial unique index | partial unique index |
| One contribution per member per month | partial unique index | partial unique index |
| Repayment ≤ outstanding | trigger | trigger |
| Nothing into a closed month | trigger | trigger |
| Nothing against a departed member | trigger | trigger |
| Whole rupees | check constraint | check constraint |
| `fund_delta` | generated column | generated column |
| Overdrawn refusal | trigger | trigger |
| Over-ceiling refusal | trigger | trigger |
| **Solvency refusal** | trigger calling a PL/pgSQL simulation | trigger with the simulation compiled into its WHEN clause |
| Settings audit | one trigger looping over columns | one trigger per column, generated from the same list |
| Password hashing | pgcrypto, inside the database | PBKDF2 in `src/lib/pbkdf2.js` |
| Refusal wording | built by the trigger, with figures | `CODE\|sentence` from the trigger, figures added by `refusals.js` |

Only the last two moved out, and both are named in the migration that gave them
up. Everything that decides whether money may move is still in the database.

## The two things that were genuinely hard

### The fund simulation, as arithmetic

`src/db/sql/simulation.js` is the month-by-month projection, written as one SQL
statement. The desktop writes it as a PL/pgSQL loop, which SQLite cannot run —
and rewriting it as a JavaScript loop would have moved the solvency rule out of
the database, so it was rewritten as a closed form instead.

It works because the simulation is linear: nothing in it reads the running
balance, so no step depends on the one before it. A withdrawal of A repaid at
`ceil(A / term)` a month has repaid exactly `min(inst * n, A)` after n months —
exact, not approximate, because the schedule pays a full installment every month
until the last one, which is whatever is left.

**The subtle half:** the withdrawal handed out in step 1 contributes the
*difference* of that expression between consecutive steps, but the recurring
withdrawals from step 2 onwards contribute the *expression itself* at `k - 2` —
because step k is collecting one installment from each of the k−2 withdrawals
before it. Writing the second as a difference too, by symmetry with the first,
reads perfectly plausibly and under-counts the repayment stream badly enough to
refuse withdrawals the fund can easily afford. `check:sql` compares every step
against a transcription of the original PL/pgSQL loop over 200 randomised
committees, which is the only reason that was caught.

The statement is compiled into the solvency trigger at migration time. Changing
the builder does **not** change a trigger already created on somebody's phone —
exactly as a Postgres function body is fixed once applied. Altering the
arithmetic means a new numbered migration that drops and recreates that trigger.

### Refusal messages

`RAISE(ABORT, ...)` takes a string literal, so a SQLite trigger cannot name a
person or a figure. The desktop's refusals are its best writing and losing them
was not acceptable, so triggers raise `CODE|a sentence that reads properly with
no figures in it`, and `src/db/refusals.js` re-queries the figures and rebuilds
the fuller sentence.

If that layer is ever bypassed, what surfaces is still a sentence. And nothing
in `refusals.js` decides anything — if it wrongly believed a payout was fine,
the payout would still have been refused.

## Load-bearing things

Move any of these and something breaks quietly rather than loudly.

| Thing | Where | What breaks |
|---|---|---|
| `pragma foreign_keys = on`, every time a connection opens | `migrate.js` | SQLite defaults it OFF, forever. Half the referential rules become decoration, silently |
| Money stored as `integer` **and** `check (x = cast(x as integer))` | migrations 002, 004 | Type affinity is a suggestion; SQLite stores 8266.67 in an INTEGER column quite happily |
| `fund_delta` is a stored generated column | migration 004 | Every total in the app is a sum of it |
| The solvency trigger's precedence is in its WHEN clauses | migration 006 | SQLite does not promise trigger order. "Overdrawn" must outrank "unsafe", or the refusal offers an override box that cannot work |
| `recordPayout` writes the loan and the entry in one transaction | `actions.js` | The solvency trigger fires on the second write. Without the transaction, a refused withdrawal leaves a loan behind |
| `created_by` is NOT NULL | migration 004 | A column DEFAULT cannot hold a subquery and a trigger cannot assign to NEW, so this is what stops a row being written by nobody |
| `useLedger` reads during render, not in an effect | `lib/session.js` | Every navigation paints once with no data and again with it — a visible blank frame each time |
| The projection chart uses a viewBox, not `onLayout` | `ProjectionChart.js` | Measuring flashes empty on first paint, guesses wrong before the measurement arrives, and cannot be photographed |
| Dates are `'YYYY-MM-DD'` text everywhere | throughout | A calendar month that becomes a JavaScript Date shifts a month backwards for anyone east of Greenwich |
| Positional `?` parameters only | `data-service.js` | expo-sqlite and node:sqlite spell named parameters differently, and this file has to run identically under both |
| `babel.config.cjs`, `metro.config.cjs` | root | `package.json` says `"type": "module"`, so a `.js` config would be parsed as ESM and fail to load |

## How to verify a change

```bash
npm run check          # both of the below
npm run check:sql      # 85 checks against a throwaway SQLite database
npm run check:screens  # 31 checks: every screen rendered against real data
```

`check:sql` runs the real migrations, the real `data-service.js` and the real
`actions.js` through the same small interface the phone uses — see
`src/db/handle.js`. Most of it asserts that a rule **refuses**. Add to it
whenever you add a rule.

`check:screens` mounts every screen with the demo committee behind it and fails
on anything that throws. It also asserts what each screen must actually *say*: a
screen that renders a cheerful blank where the solvency advice belongs passes
every other check there is.

Then look at the screens.

```bash
npm i --no-save playwright
npm run screenshots    # every screen at 360x760, into screenshots/
```

This is the third check and it is not optional. It found three bugs that a clean
bundle and 31 passing render checks did not: the projection chart never drew its
first frame, three column labels truncated to "OWES IN TO…", and the backup
button read "Back up …".

**What it does not prove.** It renders through react-native-web, which lays out
with CSS, while a phone lays out with Yoga. The two disagree at the edges,
usually about how a flex child shrinks. Anything it shows as broken is broken;
something it shows as fine may still need looking at on the device.

```bash
npm run seed:demo      # prints the demo committee's figures
```

Run this after touching the simulation. The figures in `README.md` come from it,
and a claim nothing recomputes is a claim that goes stale.

## Where things go

| | |
|---|---|
| `src/db/migrations/` | numbered, applied in order, **never edited after applying** |
| `src/db/data-service.js` | every read. Nothing queries inline in a screen |
| `src/db/actions.js` | every write, all returning `{ ok, message }` |
| `src/db/sql/simulation.js` | the one copy of the projection arithmetic |
| `src/db/refusals.js` | trigger code → the sentence somebody reads |
| `src/db/auth.js`, `backup.js` | signing in; the one destructive action in the app |
| `src/lib/date-helpers.js`, `format-helpers.js` | dates and money, on both sides |
| `src/lib/session.js` | who is signed in, and when screens re-read |
| `src/components/ui/` | must not know what a committee is |
| `src/components/committee/` | everything that does |
| `src/print/` | the PDFs the other nine members receive |
| `scripts/stubs/` | one file per native module, for the render check only |

Relative imports throughout, with the `.js` extension. `package.json` says
`"type": "module"`, so Node's ESM resolver needs the extension and Metro is
happy either way.

## Migrations are modules, not `.sql` files

Two reasons. A React Native bundle has no filesystem to read a `.sql` file out
of, and the Node harness has to run the exact same text the phone does — if the
checks and the app could drift, the checks would be worth very little.

It also buys something Postgres gets for free: migration 002 generates one audit
trigger per settings column from a list, and migration 006 compiles the fund
simulation into a trigger from the same builder the projection screen uses.

## What has not been tested here

**Nothing has run on an Android device, or in an emulator.** The Metro bundle
builds for Android and every screen renders under Node, but no APK has been
produced and none installed. See `PROGRESS.md`, which lists exactly what that
leaves unproven — the backup and restore path and the PDF share sheet are the
two with real risk in them, because both are the parts a stub cannot stand in
for.
