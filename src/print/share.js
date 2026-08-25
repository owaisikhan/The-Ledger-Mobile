/**
 * The sheets the other nine members actually see.
 *
 * Nine of the ten never open this app and never will. On the desktop that made
 * `app/print/` a real screen rather than a stylesheet, because a printed or
 * PDF'd sheet was the whole sharing mechanism. On a phone it is better than
 * that: a PDF goes straight into the WhatsApp group, which is where this
 * committee already talks.
 *
 * So these are not a rendering of a screen. They are the document, laid out for
 * paper, generated from the same queries the screens read.
 *
 * Two conventions carried over from the desktop and worth keeping:
 *
 * - **Statements read oldest-first, like a passbook.** Screens read
 *   newest-first. Somebody checking a statement is following a running balance
 *   downwards, and a running total that counts backwards is unreadable.
 * - **An override is reprinted in full, with the reason quoted.** That is the
 *   entire point of having written one down: the other nine see that the rule
 *   said no and a person decided otherwise, and why.
 */
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import {
  getCycle, getCycleEntries, getMember, getMemberPosition, getMemberStatement, getSettings,
} from "../db/data-service.js";
import { money } from "../lib/format-helpers.js";
import { monthName, dayMonth, today } from "../lib/date-helpers.js";
import { siteConfig } from "../lib/siteConfig.js";

const escape = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Print styling, in one string.
 *
 * Deliberately plain: this is going to be read on somebody else's phone, and
 * possibly printed on an office laser printer. Black on white, one accent, no
 * background fills that eat toner, and a table that holds together at A4 and at
 * whatever a phone PDF viewer decides to do with it.
 */
const CSS = `
  @page { margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #23261f; font-size: 12pt; line-height: 1.5; margin: 0;
  }
  h1 { font-size: 18pt; margin: 0 0 2px; color: #14180f; letter-spacing: -0.3px; }
  h2 { font-size: 13pt; margin: 22px 0 6px; color: #14180f; }
  .sub { color: #5d6357; font-size: 10.5pt; margin: 0; }
  .rule { border: 0; border-top: 2px solid #0d5c63; margin: 10px 0 16px; }

  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { padding: 6px 8px; border-bottom: 1px solid #dcdfd8; text-align: left; vertical-align: top; }
  th { font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.5px; color: #5d6357; border-bottom: 1.5px solid #b9bfb2; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  tr.cancelled td { color: #8a8f82; text-decoration: line-through; }
  tfoot td { font-weight: 700; border-top: 1.5px solid #b9bfb2; border-bottom: 0; }

  .grid { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
  .stat { flex: 1 1 30%; border: 1px solid #dcdfd8; border-radius: 8px; padding: 8px 10px; }
  .stat .k { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.5px; color: #5d6357; }
  .stat .v { font-size: 15pt; font-weight: 700; font-variant-numeric: tabular-nums; }

  .override { border: 1.5px solid #b91c1c; border-radius: 8px; padding: 10px 12px; margin-top: 14px; }
  .override .k { color: #b91c1c; font-weight: 700; font-size: 10.5pt; }
  .override blockquote { margin: 6px 0 0; padding-left: 10px; border-left: 3px solid #b91c1c; font-style: italic; }

  .foot { margin-top: 26px; padding-top: 8px; border-top: 1px solid #dcdfd8; color: #5d6357; font-size: 9.5pt; }
  .in { color: #15803d; }
  .out { color: #b45309; }
`;

function page(title, body) {
  return `<!doctype html><html><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escape(title)}</title><style>${CSS}</style></head>
    <body>${body}
      <p class="foot">${escape(siteConfig.printFooter)} Shared ${escape(dayMonth(today()))}.</p>
    </body></html>`;
}

async function shareHtml(html, fileName) {
  const { uri } = await Print.printToFileAsync({ html });

  if (!(await Sharing.isAvailableAsync())) {
    // No share sheet (rare, but it happens on stripped-down Android builds).
    // The file is still written, so say where it is rather than failing mutely.
    return { ok: false, uri, message: `Saved to ${uri}, but this phone has nothing to share it with.` };
  }

  await Sharing.shareAsync(uri, {
    mimeType: "application/pdf",
    dialogTitle: fileName,
    UTI: "com.adobe.pdf",
  });
  return { ok: true, uri };
}

/* ---------------------------------------------------------------- month -- */

/** Everything that happened in one committee month, for the other nine. */
export async function shareMonthSummary(cycleNo) {
  const cycle = getCycle(cycleNo);
  const entries = getCycleEntries(cycleNo);
  const settings = getSettings();

  const rows = entries
    .map((e) => {
      const cancelled = e.reversed_by_entry_id || e.reverses_entry_id;
      const kind = {
        contribution: "Contribution",
        repayment: "Repayment",
        payout: "Committee taken",
        adjustment: "Adjustment",
      }[e.entry_type] ?? e.entry_type;

      return `<tr class="${cancelled ? "cancelled" : ""}">
        <td>${escape(dayMonth(e.entry_date))}</td>
        <td>${escape(e.full_name)}</td>
        <td>${escape(kind)}${e.reverses_entry_id ? " — reversal" : e.reversed_by_entry_id ? " — reversed" : ""}</td>
        <td class="num ${e.fund_delta < 0 ? "out" : "in"}">${escape(money(e.fund_delta))}</td>
      </tr>`;
    })
    .join("");

  const override = cycle?.override_reason
    ? `<div class="override">
         <div class="k">Recorded over a refusal</div>
         <p>The committee's own rules said this withdrawal was more than the account could carry.
            It was recorded anyway, with this reason:</p>
         <blockquote>${escape(cycle.override_reason)}</blockquote>
       </div>`
    : "";

  const html = page(
    `Committee month ${cycleNo}`,
    `
    <h1>${escape(siteConfig.committeeName)}</h1>
    <p class="sub">${escape(monthName(cycle.period_month))} — committee month ${cycleNo}
       (${escape(cycle.status === "closed" ? "closed" : "still open")})</p>
    <hr class="rule">

    <div class="grid">
      <div class="stat"><div class="k">Contributions in</div><div class="v">${escape(money(cycle.contributions))}</div></div>
      <div class="stat"><div class="k">Repayments in</div><div class="v">${escape(money(cycle.repayments))}</div></div>
      <div class="stat"><div class="k">Handed over</div><div class="v">${escape(money(cycle.payout))}</div></div>
      <div class="stat"><div class="k">Who received it</div><div class="v" style="font-size:12pt">${escape(cycle.payout_member ?? "Nobody this month")}</div></div>
      <div class="stat"><div class="k">Members who paid</div><div class="v">${cycle.contributors}</div></div>
      <div class="stat"><div class="k">In the account at month end</div><div class="v">${escape(money(cycle.closing_balance))}</div></div>
    </div>

    ${override}

    <h2>Every entry</h2>
    <table>
      <thead><tr><th>Date</th><th>Member</th><th>What</th><th class="num">Effect on the account</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4">Nothing was recorded in this month.</td></tr>`}</tbody>
      <tfoot><tr>
        <td colspan="3">Net movement</td>
        <td class="num">${escape(money(cycle.net))}</td>
      </tr></tfoot>
    </table>

    <p class="sub" style="margin-top:14px">
      Each member pays ${escape(money(settings.contribution_amount))} a month. A withdrawal is
      repaid over ${settings.repayment_term_months} months, on top of the ordinary contribution.
      Paying more than the installment does not lower it — it ends the withdrawal sooner.
    </p>
    `,
  );

  return shareHtml(html, `Committee month ${cycleNo}`);
}

/* ------------------------------------------------------------ statement -- */

/** One member's whole history, oldest first, like a passbook. */
export async function shareMemberStatement(memberId) {
  const member = getMember(memberId);
  const position = getMemberPosition(memberId);
  // Screens read newest-first; a statement reads the way the balance was built.
  const statement = [...getMemberStatement(memberId)].reverse();

  const rows = statement
    .map((e) => {
      const cancelled = e.is_reversed || e.is_reversal;
      const kind = {
        contribution: "Contribution",
        repayment: "Repayment",
        payout: "Committee taken",
        adjustment: "Adjustment",
      }[e.entry_type] ?? e.entry_type;

      return `<tr class="${cancelled ? "cancelled" : ""}">
        <td>${e.cycle_no}</td>
        <td>${escape(dayMonth(e.entry_date))}</td>
        <td>${escape(kind)}${e.is_reversal ? " — reversal" : e.is_reversed ? " — reversed" : ""}</td>
        <td class="num ${e.fund_delta < 0 ? "out" : "in"}">${escape(money(e.fund_delta))}</td>
        <td class="num">${escape(money(e.running_equity))}</td>
      </tr>`;
    })
    .join("");

  const html = page(
    `${member.full_name} — statement`,
    `
    <h1>${escape(member.full_name)}</h1>
    <p class="sub">${escape(siteConfig.committeeName)} — statement of account</p>
    <hr class="rule">

    <div class="grid">
      <div class="stat"><div class="k">Put in altogether</div><div class="v">${escape(money(position.contributed))}</div></div>
      <div class="stat"><div class="k">Taken out</div><div class="v">${escape(money(position.withdrawn))}</div></div>
      <div class="stat"><div class="k">Repaid</div><div class="v">${escape(money(position.repaid))}</div></div>
      <div class="stat"><div class="k">Still owes</div><div class="v">${escape(money(position.outstanding))}</div></div>
      <div class="stat"><div class="k">Months paid</div><div class="v">${position.months_paid}</div></div>
      <div class="stat"><div class="k">His stake</div><div class="v">${escape(money(position.equity))}</div></div>
    </div>

    <p class="sub" style="margin-top:12px">
      A stake is what he has put in, less what he still owes. It can be below zero for somebody
      part-way through repaying a withdrawal — that is normal, and it climbs back as he repays.
      Every member's stake added together is exactly the money in the committee account.
    </p>

    <h2>Every entry, oldest first</h2>
    <table>
      <thead><tr>
        <th>Month</th><th>Date</th><th>What</th>
        <th class="num">Amount</th><th class="num">His stake after</th>
      </tr></thead>
      <tbody>${rows || `<tr><td colspan="5">Nothing has been recorded against this member.</td></tr>`}</tbody>
    </table>
    `,
  );

  return shareHtml(html, `${member.full_name} — statement`);
}
