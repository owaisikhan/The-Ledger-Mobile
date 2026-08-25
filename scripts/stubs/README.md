Stand-ins for the modules that only exist inside a React Native runtime, used
only by `scripts/check-screens.mjs`. Nothing here ships.

There is one file per package rather than one shared module, and that is not
tidiness. A shared module can only have one default export, so
`import Svg from "react-native-svg"` and `import * as SQLite from "expo-sqlite"`
would both receive the same thing — and the first would hand React an object
where it wanted a component. The error that produces ("Element type is invalid
… but got: object") names neither the package nor the import, so it is worth a
file each.

Where a stub would change what a screen decides — the database, above all — it
is wired to the real thing instead. `expo-sqlite.mjs` hands back a `node:sqlite`
database, so the screens under check read the actual schema, the actual triggers
and the actual demo committee.
