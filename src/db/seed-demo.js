/**
 * A committee that looks like a real one.
 *
 * Not fixtures for a test -- data to LOOK at. Lorem ipsum hides exactly the
 * bugs worth finding, so this uses long names, seven-figure sums, a member who
 * has missed a month, a member repaying two withdrawals at once, an
 * over-payment and a reversed entry. Every one of those has a different shape
 * on screen and at least one of them will break a layout.
 *
 * It lives in `src/db/` rather than in `scripts/` because both the phone (the
 * "fill with example data" button on the setup screen) and `check:sql` use it,
 * and a demo committee that the checks never exercise is a demo committee that
 * quietly stops working.
 */

import { createUser, setCurrentUser } from "./auth.js";
import {
  bootstrapCommittee, markContribution, recordPayout, recordRepayment,
  closeCycle, reverseEntry,
} from "./actions.js";
import { getMemberPositions, getCycleEntries, getCurrentCycleNo } from "./data-service.js";

export const DEMO_MEMBERS = [
  "Muhammad Arshad",
  "Abdul Rehman Qureshi",
  "Muhammad Iqbal Hussain",
  "Naveed Akhtar",
  "Tariq Mehmood Chaudhry",
  "Shahid Iqbal",
  "Zulfiqar Ali Bhatti",
  "Kamran Yousaf",
  "Rashid Minhas",
  "Bilal Ahmed Sheikh",
];

export const DEMO_LOGINS = {
  manager: { username: "arshad", fullName: "Muhammad Arshad", password: "committee2026" },
  viewer: { username: "ammar", fullName: "Ammar Sagheer", password: "viewer2026" },
};

function must(result, what) {
  if (!result?.ok) throw new Error(`Seeding failed at ${what}: ${result?.message}`);
  return result;
}

/**
 * @param db  the handle from `handle.js`
 * @returns   a short description of what was created, for the caller to print
 */
export function seedDemo(db) {
  if (db.get("select 1 as x from members limit 1")) {
    return { seeded: false, message: "There is already a committee in this database." };
  }

  const manager = createUser(db, { ...DEMO_LOGINS.manager, role: "manager" });
  createUser(db, { ...DEMO_LOGINS.viewer, role: "viewer" });
  setCurrentUser(db, manager.id);

  // Thirteen months collected, month 14 open -- the real starting position.
  must(bootstrapCommittee({
    memberNames: DEMO_MEMBERS,
    startMonth: "2025-05",
    monthsCollected: 13,
    contribution: 4000,
    termMonths: 15,
    maxPayout: 145000,
    safetyBuffer: 50000,
  }), "bootstrap");

  const byName = (prefix) => {
    const found = getMemberPositions().find((m) => m.full_name.startsWith(prefix));
    if (!found) throw new Error(`No demo member starting "${prefix}"`);
    return found.id;
  };
  const everyone = () => getMemberPositions().map((m) => m.id);

  const contributions = (ids) => {
    for (const id of ids) must(markContribution({ memberId: id }), "contribution");
  };

  /* --- month 14: the first hand-over, at what the app says is affordable -- */
  must(recordPayout({ memberId: byName("Abdul Rehman"), amount: 124000 }), "payout 14");
  contributions(everyone());
  must(closeCycle({ cycleNo: 14 }), "close 14");

  /* --- month 15: one installment, and one man paying well over it --------- */
  must(recordPayout({ memberId: byName("Muhammad Iqbal"), amount: 124000 }), "payout 15");
  contributions(everyone());
  must(recordRepayment({
    memberId: byName("Abdul Rehman"), amount: 20000, note: "Paid extra to finish sooner",
  }), "over-payment");
  must(closeCycle({ cycleNo: 15 }), "close 15");

  /* --- month 16: still open, deliberately half-finished ------------------ */
  // Two members have not paid and nobody has been given the committee, so every
  // "not done yet" state on the month screen has something in it.
  contributions(everyone().slice(0, 8));
  must(recordRepayment({ memberId: byName("Abdul Rehman"), amount: 8267 }), "repayment A");
  must(recordRepayment({ memberId: byName("Muhammad Iqbal"), amount: 8267 }), "repayment B");

  // A mistake and its correction, so the reversal path has actually been walked
  // and both halves of a cancelled pair are on screen somewhere.
  const naveed = byName("Naveed");
  const slip = getCycleEntries(getCurrentCycleNo())
    .find((e) => e.member_id === naveed && e.entry_type === "contribution");

  if (slip) {
    must(reverseEntry({ entryId: slip.id, note: "Recorded against the wrong member" }), "reversal");
    must(markContribution({ memberId: naveed, note: "Re-recorded correctly" }), "re-record");
  }

  return {
    seeded: true,
    message: "13 months of history, two hand-overs, an over-payment and a reversed entry.",
  };
}
