/**
 * Render every screen against a real, seeded database.
 *
 * `npm run check:sql` proves the money rules. This proves the screens actually
 * execute: it mounts each one with the demo committee behind it and fails on
 * anything that throws -- a missing import, a prop read off an undefined row, a
 * helper called with the wrong shape. That class of bug does not show up in a
 * Metro bundle, which resolves modules but never runs them, and on a phone it
 * shows up as a blank red screen in front of the person doing the month.
 *
 * ## What it does not check
 *
 * Layout. It renders through react-native-web, which lays out with CSS, while a
 * phone lays out with Yoga. A figure that wraps onto two lines on a real
 * Android screen looks perfectly fine here. Layout still has to be looked at on
 * a device -- see PROGRESS.md, which says plainly that it has not been.
 *
 * ## How it works
 *
 * The app's source is transpiled into `.screen-check/` first, with JSX compiled
 * and the imports that need a React Native runtime pointed at `scripts/stubs/`.
 * Transpiling ahead of time rather than through a Node module loader is
 * deliberate: a loader runs on its own thread, where Node refuses the
 * synchronous resolution Babel needs to load a preset, and the error it gives
 * ("resolveSync() is not implemented") names nothing that would lead you here.
 *
 *   node scripts/check-screens.mjs
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import babel from "@babel/core";

const require_ = createRequire(import.meta.url);
const ROOT = path.resolve(fileURLToPath(import.meta.url), "..", "..");
const OUT = path.join(ROOT, ".screen-check");

// Everything that only exists inside a React Native runtime. One stub file
// each, for the reason set out in scripts/stubs/README.md -- they stub the
// platform and NOT the database, so the screens under check read the real
// schema, through the real triggers.
const STUBBED = new Set([
  "expo-sqlite", "expo-print", "expo-sharing", "expo-file-system",
  "expo-splash-screen", "expo-status-bar", "expo-router",
  "react-native-safe-area-context", "react-native-svg",
]);

const stubFor = (name) =>
  pathToFileURL(path.join(ROOT, "scripts", "stubs", `${name}.mjs`)).href;

/**
 * Rewrites what cannot resolve outside Metro.
 *
 * Two things: the imports, and `require()` of an image. Metro turns
 * `require("../assets/icon.png")` into an asset reference; plain Node has no
 * `require` in an ES module at all, and the screen dies on it.
 */
function rewriteForNode() {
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

async function transpile() {
  await rm(OUT, { recursive: true, force: true });

  const plugin = rewriteForNode();

  for (const dir of ["app", "src"]) {
    for await (const file of walk(path.join(ROOT, dir))) {
      const source = await readFile(file, "utf8");
      const { code } = await babel.transformAsync(source, {
        filename: file,
        babelrc: false,
        configFile: false,
        sourceType: "module",
        presets: [[require_.resolve("@babel/preset-react"), { runtime: "automatic" }]],
        plugins: [plugin],
      });

      const target = path.join(OUT, path.relative(ROOT, file));
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, code);
    }
  }
}

await transpile();

const React = (await import("react")).default;
const { renderToStaticMarkup } = await import("react-dom/server");
const routerStub = await import("./stubs/expo-router.mjs");
const sqliteStub = await import("./stubs/expo-sqlite.mjs");

const load = (relative) => import(pathToFileURL(path.join(OUT, relative)).href);

const { setDatabase } = await load("src/db/handle.js");
const { applyMigrations, applyPragmas } = await load("src/db/migrate.js");
const { seedDemo, DEMO_LOGINS } = await load("src/db/seed-demo.js");
const { authenticate } = await load("src/db/auth.js");
const { SessionProvider } = await load("src/lib/session.js");
const data = await load("src/db/data-service.js");

/* ------------------------------------------------------------- the check -- */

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

const memberId = data.getMemberPositions()[0].id;
const cycleNo = data.getCurrentCycleNo();

const render = (Component, user) =>
  renderToStaticMarkup(
    React.createElement(SessionProvider, { initialUser: user },
      React.createElement(Component)),
  );

const screens = [
  ["Dashboard", "app/(app)/index.js", {}, manager],
  ["This month", "app/(app)/month.js", {}, manager],
  ["This month (viewer)", "app/(app)/month.js", {}, viewer],
  ["Members", "app/(app)/members/index.js", {}, manager],
  ["One member", "app/(app)/members/[id].js", { id: memberId }, manager],
  ["Past months", "app/(app)/months/index.js", {}, manager],
  ["One month", "app/(app)/months/[cycleNo].js", { cycleNo: String(cycleNo - 1) }, manager],
  ["Activity", "app/(app)/activity.js", {}, manager],
  ["Projection", "app/(app)/projection.js", {}, manager],
  ["Settings", "app/(app)/settings.js", {}, manager],
  ["Settings (viewer)", "app/(app)/settings.js", {}, viewer],
  ["Guide", "app/(app)/help.js", {}, manager],
  ["Sign in", "app/login.js", {}, null],
  ["Setup", "app/setup.js", {}, null],
];

let passed = 0;
const failures = [];
const markup = {};

process.stdout.write("\n  Screens\n");

for (const [name, file, params, user] of screens) {
  routerStub.setParams(params);
  try {
    const { default: Component } = await load(file);
    const html = render(Component, user);
    if (!html || html.length < 200) throw new Error(`rendered almost nothing (${html.length} characters)`);

    markup[name] = html;
    passed++;
    process.stdout.write(`    ok   ${name.padEnd(21)} ${String(html.length).padStart(6)} chars\n`);
  } catch (error) {
    failures.push({ name, error });
    process.stdout.write(`    FAIL ${name}\n         ${error.message}\n`);
  }
}

/*
 * A screen that renders is not the same as a screen that says anything. The
 * demo committee cannot afford its agreed withdrawal, so the dashboard MUST
 * carry the advice, the trough and the alternative -- if it rendered a cheerful
 * blank where those belong, every check above would still pass it.
 */
process.stdout.write("\n  And what they say\n");

const says = [
  ["Dashboard", "the balance", "420,534"],
  ["Dashboard", "what is safe to hand over", "125,500"],
  ["Dashboard", "that the agreed amount does not fit", "more than the committee can carry"],
  ["Dashboard", "when it runs out", "May 2027"],
  ["Dashboard", "that the squeeze is temporary", "it is temporary"],
  ["Dashboard", "whose turn it should be", "never taken it"],
  ["This month", "who has not paid", "Mark paid"],
  ["This month (viewer)", "nothing a viewer can press", "not yet"],
  ["One member", "the stake, in words", "less what he still owes"],
  ["Settings", "the uninstall warning", "Uninstalling this app deletes the books"],
  ["Guide", "the Urdu toggle", "اردو"],
];

for (const [screen, what, needle] of says) {
  const html = markup[screen];
  if (html?.includes(needle)) {
    passed++;
    process.stdout.write(`    ok   ${screen} names ${what}\n`);
  } else {
    failures.push({ name: `${screen} names ${what}`, error: new Error(`"${needle}" is not on the screen`) });
    process.stdout.write(`    FAIL ${screen} names ${what}\n         "${needle}" is not on the screen\n`);
  }
}

/* A viewer must not be offered a control that would be refused if pressed. */
process.stdout.write("\n  What a viewer is not offered\n");

for (const [screen, label] of [
  ["This month (viewer)", "Mark paid"],
  ["This month (viewer)", "Close month"],
  ["This month (viewer)", "Reverse"],
  ["Settings (viewer)", "Save the terms"],
  ["Settings (viewer)", "Add a login"],
]) {
  if (!markup[screen]?.includes(label)) {
    passed++;
    process.stdout.write(`    ok   no "${label}"\n`);
  } else {
    failures.push({ name: `viewer is offered "${label}"`, error: new Error("it is on the screen") });
    process.stdout.write(`    FAIL a viewer is offered "${label}"\n`);
  }
}

/*
 * The Urdu is behind a toggle, so it is checked as data rather than as markup.
 * A section that quietly lost its translation would leave a reader who only
 * reads Urdu staring at a heading in English with nothing under it.
 */
process.stdout.write("\n  The guide\n");

const { GUIDE } = await load("src/components/committee/guide.js");
const untranslated = GUIDE.filter(
  (section) =>
    !section.ur?.title ||
    !section.ur?.body?.length ||
    section.ur.body.length !== section.en.body.length,
);

if (untranslated.length === 0) {
  passed++;
  process.stdout.write(`    ok   all ${GUIDE.length} sections have Urdu, paragraph for paragraph\n`);
} else {
  failures.push({ name: "guide Urdu", error: new Error(untranslated.map((s) => s.en.title).join(", ")) });
  process.stdout.write(`    FAIL these sections are missing Urdu: ${untranslated.map((s) => s.en.title).join(", ")}\n`);
}

await rm(OUT, { recursive: true, force: true });

process.stdout.write(`\n  ${passed} of ${passed + failures.length} screen checks passed\n\n`);
if (failures.length) process.exit(1);
