/**
 * The migrations, in order, applied once each and never edited afterwards.
 *
 * They are JavaScript modules exporting SQL strings rather than `.sql` files
 * for two reasons. A React Native bundle has no filesystem to read a `.sql`
 * file out of, and the Node harness in `scripts/check-sql.js` has to run the
 * exact same text the phone does -- if the checks and the app could drift, the
 * checks would be worth very little.
 *
 * It also buys something Postgres gets for free: migration 002 generates one
 * audit trigger per settings column from a list, and migration 006 compiles the
 * fund simulation into a trigger from the same builder the projection screen
 * uses, so there is one copy of each.
 */

import * as m001 from "./001_identity.js";
import * as m002 from "./002_settings.js";
import * as m003 from "./003_members_and_cycles.js";
import * as m004 from "./004_ledger_and_loans.js";
import * as m005 from "./005_rules.js";
import * as m006 from "./006_solvency.js";

export const migrations = [m001, m002, m003, m004, m005, m006];
