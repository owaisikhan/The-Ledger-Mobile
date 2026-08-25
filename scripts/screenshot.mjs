/**
 * Look at the screens.
 *
 * `check:sql` proves the rules and `check:screens` proves the screens run. This
 * is the third thing, and the desktop app this is a port of is blunt about why
 * it matters: "A DOM assertion can pass while a figure wraps across two lines
 * or a column sits under a pinned one; three real bugs in this repo were
 * invisible to a clean build and obvious in a screenshot."
 *
 * It renders each screen through react-native-web, with react-native-web's own
 * stylesheet, at the size of a cheap Android handset, and photographs it.
 *
 * ## What this is and is not
 *
 * It is a way to catch a figure that wraps, a card that overflows, a control
 * that has collapsed to nothing, a colour that turned out illegible. Those are
 * real and they are most of what goes wrong on a screen.
 *
 * It is NOT the phone. react-native-web lays out with CSS and a device lays out
 * with Yoga, and the two disagree at the edges -- most often about how a flex
 * child shrinks. Anything this shows as broken is broken; something it shows as
 * fine may still need looking at on the device.
 *
 * Playwright is not a dependency of the app:
 *
 *   npm i --no-save playwright
 *   node scripts/screenshot.mjs [outDir]
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import babel from "@babel/core";

const require_ = createRequire(import.meta.url);
const ROOT = path.resolve(fileURLToPath(import.meta.url), "..", "..");
const BUILD = path.join(ROOT, ".screenshot-build");
const OUT = process.argv[2] ?? path.join(ROOT, "screenshots");

const STUBBED = new Set([
  "expo-sqlite", "expo-print", "expo-sharing", "expo-file-system",
  "expo-splash-screen", "expo-status-bar", "expo-router",
  "react-native-safe-area-context", "react-native-svg",
]);

const stubFor = (name) => pathToFileURL(path.join(ROOT, "scripts", "stubs", `${name}.mjs`)).href;

/**
 * Same rewriting as `check-screens.mjs`, including the react-native-svg stub.
 *
 * The stub emits ordinary `<svg>`, `<path>`, `<circle>` tags with the
 * attributes passed straight through -- which is what react-native-svg itself
 * renders to on the web. So the chart and the icons are really drawn here, not
 * approximated. (The library's own web build cannot be imported directly:
 * its compiled modules use extensionless specifiers that Node's ESM resolver
 * refuses, and its source is TypeScript inside node_modules.)
 */
function rewrite() {
  return ({ types: t }) => ({
    visitor: {
      "ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration"(nodePath) {
        const source = nodePath.node.source;
        if (!source) return;
        if (source.value === "react-native") source.value = "react-native-web";
        else if (STUBBED.has(source.value)) source.value = stubFor(source.value);
      },
      CallExpression(nodePath) {
        const { callee, arguments: args } = nodePath.node;
        if (callee.name !== "require" || args.length !== 1 || !t.isStringLiteral(args[0])) return;
        nodePath.replaceWith(t.objectExpression([
          t.objectProperty(t.identifier("uri"), t.stringLiteral(args[0].value)),
        ]));
      },
    },
  });
}

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith(".js")) yield full;
  }
}

await rm(BUILD, { recursive: true, force: true });
for (const dir of ["app", "src"]) {
  for await (const file of walk(path.join(ROOT, dir))) {
    const source = await readFile(file, "utf8");
    const { code } = await babel.transformAsync(source, {
      filename: file, babelrc: false, configFile: false, sourceType: "module",
      presets: [[require_.resolve("@babel/preset-react"), { runtime: "automatic" }]],
      plugins: [rewrite()],
    });
    const target = path.join(BUILD, path.relative(ROOT, file));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, code);
  }
}

const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const { AppRegistry } = await import("react-native-web");
const routerStub = await import("./stubs/expo-router.mjs");
const sqliteStub = await import("./stubs/expo-sqlite.mjs");

const load = (relative) => import(pathToFileURL(path.join(BUILD, relative)).href);

const { setDatabase } = await load("src/db/handle.js");
const { applyMigrations, applyPragmas } = await load("src/db/migrate.js");
const { seedDemo, DEMO_LOGINS } = await load("src/db/seed-demo.js");
const { authenticate } = await load("src/db/auth.js");
const { SessionProvider } = await load("src/lib/session.js");
const data = await load("src/db/data-service.js");

const native = sqliteStub.openDatabaseSync();
const db = {
  native,
  exec: (sql) => native.execSync(sql),
  all: (sql, params = []) => native.getAllSync(sql, params),
  get: (sql, params = []) => native.getFirstSync(sql, params),
  run: (sql, params = []) => native.runSync(sql, params),
  transaction: (fn) => {
    native.execSync("begin immediate");
    try { const r = fn(); native.execSync("commit"); return r; }
    catch (e) { try { native.execSync("rollback"); } catch { /* unwound */ } throw e; }
  },
};
applyPragmas(db);
applyMigrations(db);
setDatabase(db);
seedDemo(db);

const manager = authenticate(db, DEMO_LOGINS.manager.username, DEMO_LOGINS.manager.password);
const viewer = db.get("select id, username, full_name, role from users where role = 'viewer'");
const memberId = data.getMemberPositions().find((m) => m.outstanding > 0).id;
const cycleNo = data.getCurrentCycleNo();

const screens = [
  ["01-dashboard", "app/(app)/index.js", {}, manager],
  ["02-this-month", "app/(app)/month.js", {}, manager],
  ["03-members", "app/(app)/members/index.js", {}, manager],
  ["04-one-member", "app/(app)/members/[id].js", { id: memberId }, manager],
  ["05-past-months", "app/(app)/months/index.js", {}, manager],
  ["06-one-month", "app/(app)/months/[cycleNo].js", { cycleNo: String(cycleNo - 1) }, manager],
  ["07-projection", "app/(app)/projection.js", {}, manager],
  ["08-activity", "app/(app)/activity.js", {}, manager],
  ["09-settings", "app/(app)/settings.js", {}, manager],
  ["10-guide", "app/(app)/help.js", {}, manager],
  ["11-sign-in", "app/login.js", {}, null],
  ["12-setup", "app/setup.js", {}, null],
  ["13-this-month-viewer", "app/(app)/month.js", {}, viewer],
];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const pages = [];

for (const [name, file, params, user] of screens) {
  routerStub.setParams(params);
  const { default: Component } = await load(file);

  const App = () =>
    React.createElement(SessionProvider, { initialUser: user }, React.createElement(Component));

  AppRegistry.registerComponent(name, () => App);
  const { element, getStyleElement } = AppRegistry.getApplication(name);

  const html = `<!doctype html><html><head><meta charset="utf-8">
    <style>
      html, body { margin: 0; background: #f6f7f5; }
      /* react-native-web sizes the root off the viewport; the screens are
         taller than a phone and the point is to see all of one at once. */
      #root, #root > div { min-height: 100%; height: auto !important; }
    </style>
    ${renderToStaticMarkup(getStyleElement())}
    </head><body><div id="root">${renderToStaticMarkup(element)}</div></body></html>`;

  const page = path.join(BUILD, `${name}.html`);
  await writeFile(page, html);
  pages.push([name, page]);
}

/* ------------------------------------------------------------ photograph -- */

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  process.stdout.write(
    `\n  Playwright is not installed, so the pages were written but not photographed.\n` +
    `  npm i --no-save playwright, then run this again.\n\n`,
  );
  process.exit(0);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium",
});

// A cheap Android handset, which is what this is for.
const page = await browser.newPage({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2 });

for (const [name, file] of pages) {
  await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  const { width } = await page.evaluate(() => ({ width: document.documentElement.scrollWidth }));

  // The page must never scroll sideways. On the desktop this rule is about a
  // column hiding under a pinned one; on a phone it is worse, because there is
  // no visible scrollbar to hint that anything is off to the right at all.
  const sideways = width > 360;
  process.stdout.write(`    ${sideways ? "WIDE" : "ok  "} ${name}${sideways ? ` — ${width}px wide` : ""}\n`);
}

await browser.close();
await rm(BUILD, { recursive: true, force: true });
process.stdout.write(`\n  Screenshots in ${OUT}\n\n`);
