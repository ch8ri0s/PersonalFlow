# Spike: SQLite driver v13 (Node-API) to end the double native build

Date: 2026-11-13. Branch `spike/sqlite-v13-napi`, cut from `origin/dev` at `7e1788b1c`.
An experiment to collect evidence, not a change to ship. Machine: macOS (darwin-arm64), Node 26.12.1 (ABI 147),
npm 11.20.0, Electron 42.11.12 (ABI 146, embeds Node 24.19.0).

**Question:** if we move `better-sqlite3-multiple-ciphers` (the app's encrypted driver) and `better-sqlite3` (what the
tests load) to their Node-API v13 line, do we still need to build the binding once for Electron and once for Node?

**Answer:** no. One prebuilt `.node` loaded unchanged under Node 26, Node 24 and Electron 42, and in the packaged
app. Encrypted databases created by v12 open under v13, and v13 databases open under v12. The project's
test suites pass with no rebuild step. Recommendation: **GO WITH CONDITIONS** (see the end). The version bump has
to ship together with the script cleanup, because two dev scripts break on the bump alone.

All timings below are single wall-clock runs (`time`) on this machine with warm npm, prebuild and Electron caches.
Treat them as indications, not benchmarks.

## 1. Baseline (v12.11.1)

```
npm ci                                  # 17.5 s wall, exit 0
```

`postinstall` ran `electron-builder install-app-deps` (@electron/rebuild, `buildFromSource=false`) and then
`scripts/rebuild-native.cjs electron`, which deleted the cipher binding and fetched the Electron-ABI one again.
Both packages also ran their own `prebuild-install || node-gyp rebuild` install scripts.

State after install (loading each package with `node -e` and with `ELECTRON_RUN_AS_NODE=1 electron -e`):

| package                         | Node 26                   | Electron 42               |
| ------------------------------- | ------------------------- | ------------------------- |
| better-sqlite3 (plain)          | loads                     | fails, wrong ABI          |
| better-sqlite3-multiple-ciphers | fails, compiled for ABI 146 | loads                   |

A real-SQLite test run before the switch:

```
SKIP_REBUILD=true NODE_ENV=test npx vitest run \
  tests/integration/database-encryption-persistence.test.ts \
  tests/integration/migrations/migration-chain-with-data.test.ts \
  tests/unit/repositories/SavedViewRepository.test.ts
# Tests 14 failed | 6 passed — "compiled against NODE_MODULE_VERSION 146. This version of Node.js requires 147"
npm run rebuild:node                    # 1.9 s wall (prebuilds were cached)
# same command again: Tests 20 passed
```

`node scripts/native-cache-manager.cjs ensure node` took 0.08 s once the binding was already on the Node ABI. The
1.9 s is a warm-cache number. A comment in `.github/workflows/optimized-unified-ci-cd.yml` (line 242) gives about
3 min for `rebuild:node` when the CI cache misses.

Baseline real-SQLite run, used for comparison in step 6:

```
SKIP_REBUILD=true NODE_ENV=test npx vitest run tests/integration tests/unit/database tests/unit/repositories
# Test Files 223 passed | Tests 3576 passed, 18 skipped | 44.3 s wall
```

## 2. Upgrade

`npm view` on 2026-11-13:

| package                         | latest | engines.node | dependencies          | install script | gypfile |
| ------------------------------- | ------ | ------------ | --------------------- | -------------- | ------- |
| better-sqlite3-multiple-ciphers | 13.0.3 | `>=22`       | node-addon-api ^8.0.0 | none           | false   |
| better-sqlite3                  | 13.1.1 | `>=22`       | node-addon-api ^8.0.0 | none           | false   |

Release notes (`gh release view`):

- **Fork 13.0.3:** built on better-sqlite3 13.0.3, SQLite 3.53.4, SQLite3MultipleCiphers 2.4.0 (v12.11.1 used 3.53.2
  and 2.3.5). The breaking changes it lists: Linux prebuilds need glibc >= 2.35, Windows x86 and Linux armv7 builds
  are dropped, Electron < 35 is no longer supported. It warns that every platform's binary now ships inside the
  package.
- **better-sqlite3 13.1.0:** carries the warning "NOT A VIABLE RELEASE" (the Windows arm64 build was failing).
  13.1.1 came out 2026-11-11. **Decision:** pin the plain package to **13.0.3**, the same base the fork uses. Tests
  then run the same driver code the app runs.

Tarball contents (`npm pack --dry-run --json`). Both packages ship `prebuilds/{darwin-arm64,darwin-x64,linux-arm64,
linux-x64,linuxmusl-arm64,linuxmusl-x64,win32-arm64,win32-x64}.node`, which includes darwin-arm64 and linux-x64.
Unpacked size is 34.4 MB for the fork and 27.3 MB for plain. Most of the rest is `deps/` (SQLite source).

Install:

```
npm install --ignore-scripts better-sqlite3-multiple-ciphers@13.0.3 better-sqlite3@13.0.3   # 1.9 s wall
# added 1, removed 14, changed 2
```

The 14 removed packages are `prebuild-install` and what it pulls in (bindings, tar-fs, simple-get, …). The one
added package is `node-addon-api`. Nothing compiled. At runtime, `lib/binding.js` picks
`prebuilds/<platform>-<arch>.node` (`linuxmusl-*` on musl) and only looks at `build/Release` when no prebuild exists.

The bump is commit `139dae059`.

## 3. One binary, two runtimes

Probe script (outside the repo): opens `:memory:`, creates a table, inserts, selects, loads `sqlite-vec` the way
`src/main/db/helpers/vector-extension-loader.ts` does and runs a vec0 KNN query. It prints `process.versions`
and reads the mapped `.node` path from `process.report`. No rebuild between runs. The SHA-256 of both
`prebuilds/darwin-arm64.node` files was the same before and after the runs.

| package                         | runtime                    | modules | napi | loaded file                         | result              |
| ------------------------------- | -------------------------- | ------- | ---- | ----------------------------------- | ------------------- |
| better-sqlite3-multiple-ciphers | node 26.12.1               | 147     | 10   | `…/prebuilds/darwin-arm64.node`     | CRUD + vec0 KNN ok  |
| better-sqlite3-multiple-ciphers | electron 42.11.12 (run-as-node) | 146 | 10 | same file, same inode               | CRUD + vec0 KNN ok  |
| better-sqlite3                  | node 26.12.1               | 147     | 10   | `…/prebuilds/darwin-arm64.node`     | CRUD + vec0 KNN ok  |
| better-sqlite3                  | electron 42.11.12 (run-as-node) | 146 | 10 | same file, same inode               | CRUD + vec0 KNN ok  |

Node 24.15.0 (ABI 137) also loaded the same files. Node 22.x (what CI uses) was not available locally, so it was not
tested (see the risks section).

## 4. Encryption

How the app keys the database: `src/services/database/security/DatabaseEncryptionService.ts`
`getEncryptionPragmas()` runs `PRAGMA cipher = 'aes256cbc'` and then `PRAGMA key = "x'<64 hex>'"`.
`MainDatabaseService` runs both with `exec` right after opening, then the standard pragmas (WAL and so on). Plain
databases get encrypted in place with `cipher` + `PRAGMA rekey`. The probe does exactly this with a 32-byte test key
in a temp directory.

| scenario                                                                 | right key        | wrong key           | no key              |
| ------------------------------------------------------------------------ | ---------------- | ------------------- | ------------------- |
| v13 creates (Electron), reopened in Node and in Electron                 | opens, 100 rows  | `SQLITE_NOTADB`     | `SQLITE_NOTADB`     |
| **v12.11.1 creates (WAL, checkpointed), v13 opens** (Node + Electron)    | opens, 100 rows  | `SQLITE_NOTADB`     | `SQLITE_NOTADB`     |
| v12 in-place `rekey` of a plain DB, v13 opens                            | opens            | `SQLITE_NOTADB`     | `SQLITE_NOTADB`     |
| v13 in-place `rekey` of a plain DB, reopened in Electron                 | opens, `integrity_check` ok | `SQLITE_NOTADB` | `SQLITE_NOTADB` |
| v13 creates, **v12 opens** (rollback direction, throwaway v12 install)   | opens, 100 rows  | `SQLITE_NOTADB`     | `SQLITE_NOTADB`     |

The v12 databases came from the worktree's v12 install before the bump and from a throwaway
`better-sqlite3-multiple-ciphers@12.11.1` install in the temp directory.

Cipher defaults: both versions report default cipher `chacha20`, and after `PRAGMA cipher='aes256cbc'` both report
`kdf_iter=4001`, `legacy=0`, `legacy_page_size=0`. The app always sets the cipher explicitly, so a default change
would not affect it either way. `sqlite3mc_version()` reports 2.3.5 for v12 and 2.4.0 for v13.

Behaviour change in SQLite3MultipleCiphers 2.4.0: rekeying in WAL mode is now supported, but the old key salt is
kept.

- v12: `PRAGMA rekey` on the app's WAL-mode encrypted DB fails with "Rekeying is not supported in WAL journal mode".
- v13: the same call succeeds, `integrity_check` is ok, and the new key opens the DB while the old key does not.
- v12 can still open a DB that v13 rotated this way.

`DatabaseEncryptionService.rekeyDatabase` (key rotation) therefore never worked on a WAL database before. Nothing
outside tests calls `MainDatabaseService.rekeyDatabase()` (grep for `.rekeyDatabase()` in `src/`), so no shipped
code path changes.

## 5. API surface

The v13.0.0–13.0.3 notes for both packages list no removed or renamed JS API. They add `db.explain()` and
`statement.toString()`, fix `SqliteError` across realms, and fix in 13.0.1 a too-strict parameter-binding regression
from 13.0.0. Driver API use in `src/` (non-test files; `grep -rlE` per method):

- **Used:** `.prepare(`, `.pragma(`, `.transaction(`, `exec`, the constructor with `readonly`/`fileMustExist`, and
  `.loadExtension(` (only in `vector-extension-loader.ts`).
- **Not used:** `.backup(`, `.function(`, `.aggregate(`, `.defaultSafeIntegers(`, `.safeIntegers(`, `.table(`,
  `nativeBinding`. The `.serialize(` and `.iterate(` hits belong to other objects, not the driver.

`loadExtension` with sqlite-vec v0.1.9 worked under v13 in Node, in Electron and in the packaged app (steps 3 and
7). Typecheck is clean (step 6). The fork now ships its own `index.d.ts`. Plain `better-sqlite3` still gets its
types from `@types/better-sqlite3`.

The SQLite traps in `src/database/CLAUDE.md` are schema and query semantics (ON CONFLICT, generated columns, OR and
indexes, backfills). Going from SQLite 3.53.2 to 3.53.4 does not touch them. `src/services/kg/CLAUDE.md` has no
driver-level traps.

## 6. Project tests on v13, no rebuild step

The `pretest*` hooks were bypassed by calling vitest directly with `SKIP_REBUILD=true NODE_ENV=test` (what
`test:dev` does).

```
npm run typecheck                                                                     # exit 0, 10.4 s
SKIP_REBUILD=true NODE_ENV=test npx vitest run tests/integration tests/unit/database tests/unit/repositories
# Test Files 223 passed | Tests 3576 passed, 18 skipped   (identical to the v12 baseline)  43.8 s
npm run test:dev                                                                       # full suite, all projects
# Test Files 1442 passed | Tests 23687 passed, 20 skipped, 2 todo                       2 min 53 s
npm run test:integration          # with its real pretest:integration hook
# Test Files 143 passed | Tests 2175 passed, 18 skipped                                 58 s
```

No new failures. The full `test:dev` run has no v12 baseline because it was only run on v13. The real-SQLite subset
has a baseline and matches it exactly.

**Harness side effects on v13:**

- `native-cache-manager.cjs ensure node` no longer recognises the state (`detectCurrentTarget()` returns `null`). It
  therefore "switches": runs `rebuild-native.cjs node` and writes a tar of the plain package into `.native-cache/`.
- `rebuild-native.cjs` (`node` and `electron`) runs `npm rebuild --force` / @electron/rebuild. node-gyp configures
  `binding.gyp`, the `prebuild_exists` guard leaves an empty target, and no object files are produced (checked with
  `find build -name '*.o'`). The run ends with "✗ … Installed but no native binding found", because the verifier only
  looks in `build/Release`. Exit code is still 0.
- Nothing loads the wrong binary: `prebuilds/` takes priority over `build/Release`.

## 7. Packaging (unsigned, unpublished, darwin-arm64, `--dir` only)

What makes the invocation safe:

- `NODE_ENV=development` makes `electron-builder.config.cjs` drop `afterSign` (`scripts/sign-macos-app.cjs`), drop
  `afterAllArtifactBuild` (notarize) and clear `electronFuses`. `mac.identity` is already `null`. These values were
  printed from the evaluated config before packaging.
- `CSC_IDENTITY_AUTO_DISCOVERY=false`, the `APPLE_*`/`CSC_LINK`/`GH_TOKEN` variables unset, no `.env.local` in the
  worktree, `--publish never`.

```
NODE_ENV=production npx electron-vite build && npm run build:mcp
env -u APPLE_ID … NODE_ENV=development CSC_IDENTITY_AUTO_DISCOVERY=false \
  ./node_modules/.bin/electron-builder --config electron-builder.config.cjs --mac dir --arm64 --publish never
# 15.3 s wall; "skipped macOS code signing reason=identity explicitly is set to null"
```

Findings:

- The `beforePack` hook (`scripts/verify-mac-prebuilt.cjs`) passed. It only checks for ContactsHelper.
  `node scripts/verify-packaged-mac-app.cjs <app>` passed. It checks ContactsHelper and `app.asar`, not SQLite, so
  neither needs a change.
- At pack time electron-builder ran @electron/rebuild (no `npmRebuild` setting exists, so it defaults to on). It
  printed "Building modules: better-sqlite3-multiple-ciphers" and compiled nothing (same empty-target behaviour as
  in step 6).
- `app.asar.unpacked/node_modules/better-sqlite3-multiple-ciphers/` holds all eight prebuilds (20 MB), `deps/`
  (13 MB, also shipped by v12), `lib/` and `src/`, 33 MB in all (`du -sh`). v12 shipped one 2.1 MB `build/` in
  place of the 20 MB of prebuilds, so the bundle grows by about 18 MB unless the other platforms' prebuilds are
  filtered out.
- The packaged Electron binary with `ELECTRON_RUN_AS_NODE=1`, resolving the module through `Resources/app.asar`,
  loaded `app.asar.unpacked/…/prebuilds/darwin-arm64.node` (modules 146, napi 10). It ran CRUD and a vec0 KNN
  query, opened the v12-created encrypted DB with the right key, rejected the wrong key and no key, and created and
  reopened a new encrypted DB. The app UI was never launched.
- **Signing hazard for a real release (not exercised):** `sign-macos-app.cjs` runs `codesign` on every file ending
  in `.node`. On a scratch copy, `codesign --sign -` "succeeded" on the linux-x64 (ELF) and win32-x64 (PE) prebuilds
  by writing `com.apple.cs.*` extended attributes, and signed darwin-x64 normally. Shipping foreign-platform binaries
  that carry xattr signatures inside a notarized bundle has not been tested. Filtering them out at pack time removes
  the question.
- `scripts/verify-packaged-win-app.cjs` line 82 requires
  `…/better-sqlite3-multiple-ciphers/build/Release/better_sqlite3.node`. It **will fail** on v13 and must point at
  `prebuilds/win32-x64.node`.

Side finding, unrelated to v13 and not verified by launching the app: in the packaged layout sqlite-vec sits at
`Resources/app.asar.unpacked/node_modules/sqlite-vec-darwin-arm64/vec0.dylib`. `vector-extension-loader.ts` looks in
`process.resourcesPath/node_modules/…` and `process.cwd()/node_modules/…`, and neither exists in the bundle, so
vector search may be silently disabled in packaged builds.

## 8. What the follow-up PR would delete or change

These lines break on the bump alone and must change in the same PR:

- `package.json:19` `start` and `package.json:20` `predev` call `scripts/verify-native-modules.cjs`, which fails on
  v13: "Installed but not built for Electron" (it reads `build/Release` and `config.gypi`). Run here; exit 1.
  `npm run dev` was not run (safety rule), but `predev` would abort for this reason.
- `scripts/start-mcp-server.cjs` line 21 hard-codes `build/Release/better_sqlite3.node`, and when that is missing it
  calls `native-cache-manager ensure node`.
- `scripts/verify-packaged-win-app.cjs:82` (see step 7).
- `package.json:204` `native:clean` runs `rm -rf node_modules/*/prebuilds`. On v13 that deletes the only binary.

Deletable once the bump is in:

- **package.json scripts:**
  - `postinstall` (30): drop the `rebuild-native.cjs electron` half. Keep `electron-builder install-app-deps` only
    while other native dependencies need it (onnxruntime-node ships N-API prebuilds; check).
  - `rebuild`, `rebuild:verify`, `debug-rebuilds*`, `rebuild-fast` (32–36).
  - `rebuild:electron`, `rebuild:node`, `rebuild:all`, `rebuild:force` (199–202).
  - `native:*` (203–212).
  - `pretest`, `pretest:fast|unit|mcp|coverage|force` (134–137, 142–143). Keep only the `ensure-mac-helper` half of
    `pretest:integration` (141).
  - The `native-cache-manager ensure …` prefix of `test:integration` (186), `test:e2e` (170) and `test:e2e:ci`
    (171), and of `predev` (20).
  - `SKIP_REBUILD=true` in `test:dev` (146) becomes redundant.
  - `node scripts/rebuild-native.cjs electron && npm run copy-native-deps` in every `build*` script (53–57, 62–65).
  - `copy-native-deps` (66), and `BETTER_SQLITE3_SKIP_PREBUILD_DOWNLOAD=0` in `dev` (21).
- **Scripts:**
  - The four core ones: `scripts/rebuild-native.cjs`, `scripts/native-module-cache.cjs`,
    `scripts/native-cache-manager.cjs`, `scripts/ensure-native-modules.cjs`.
  - Also tied to the switch: `scripts/verify-native-modules.cjs`, `scripts/copy-native-deps.cjs`,
    `scripts/test-native-modules.cjs`, `scripts/rebuild-native-fast.cjs`, `scripts/native-module-cache.js`,
    `scripts/debug-slow-rebuilds.cjs`, `scripts/optimize-rebuilds.cjs`.
  - Simplify `scripts/start-mcp-server.cjs` and fix `scripts/verify-packaged-win-app.cjs`. Drop the rebuild step in
    `scripts/debug-build.sh:62`.
  - `scripts/afterSign.js` looks for the better-sqlite3 binary and is not referenced by the electron-builder config.
    Check before deleting.
- **Cache artefacts:** `.native-cache/` and `node_modules/.native-modules-cache.json` (`.gitignore` lines 38–39).
- **CI** (`grep -nE "run: npm run rebuild:node"`):
  - `optimized-unified-ci-cd.yml` lines 251, 293, 376, 414, 652 (five).
  - `nightly-tests.yml` 65, 92, 173.
  - `agent-evals.yml` 80, `agent-dispatch.yml` 94, `nightly-prompt-eval.yml` 73.
  - The `.native-cache` cache and `native-cache-manager ensure electron` steps: `optimized-unified-ci-cd.yml`
    551–583 and `nightly-tests.yml` 130–139.
- **electron-builder.config.cjs:**
  - The `!node_modules/better-sqlite3/build/Release/better_sqlite3.node` exclusion (64).
  - `mac.extraFiles` copying plain `better-sqlite3/build/Release` (187–191). This is the devDependency, and it does
    not exist on v13.
  - Add per-platform `files` exclusions for the other platforms' `prebuilds/*.node` and for
    `better-sqlite3-multiple-ciphers/{deps,src}`.
  - Consider `npmRebuild: false`.
  - Keep `asarUnpack: '**/*.node'` (still needed) and `electronFuses.runAsNode` (packaged MCP still runs the Electron
    binary as Node). Rewrite the comment at 276–281, which says it is there for the Electron ABI.
- **Source:** `src/database/sqliteLoader.ts` (the module-choice comments, and the `rebuild:node` / `rebuild:electron`
  hints at 63–64). Optional later step: tests load the cipher module too, and the plain `better-sqlite3` devDependency
  goes away.
- **package.json engines (13–14):** `>=22.13.0` becomes `>=22.14.0`. The prebuilds are compiled with
  `NAPI_VERSION=10` (`binding.gyp`), and Node-API 10 first shipped in Node 22.14.0. The packages themselves declare
  `>=22`, which is looser than the binary needs.
- **Docs:** `docs/native-modules-management.md`, `docs/05-implementation/NATIVE_MODULE_STRATEGY.md`,
  `docs/development-guide.md`, `docs/deployment-guide.md`, `tests/e2e/README.md`,
  `.claude/skills/personalflow-testing/gotchas.md`, and the comments in `src/electron/mcp/mcpLaunchConfig.ts`.

Suggested order (each step leaves `dev` green):

1. Bump plus the must-change items: `verify-native-modules` removed from `start`/`predev`, `start-mcp-server`,
   `verify-packaged-win-app`, `native:clean`, `engines`. Also the electron-builder prebuild filter, so release size
   and signing are settled in the same PR.
2. CI: delete the `rebuild:node` steps and the `.native-cache` caches, then watch one full PR run and one nightly
   run.
3. Delete the scripts, the `pretest*` and `native:*` entries and the `build*` prefixes.
4. Docs and skills.
5. Optional: tests load the cipher module, and the plain devDependency goes.

## Measured cost, before vs after (this machine, warm caches, single runs)

| step                                   | v12.11.1                                   | v13.0.3                                        |
| -------------------------------------- | ------------------------------------------ | ---------------------------------------------- |
| clean `npm ci` (current postinstall)   | 17.5 s                                     | 25.2 s (tarballs about 25 MB larger; no compile) |
| switch binding to Node before tests    | `rebuild:node` 1.9 s (CI miss: about 3 min per workflow comment) | none needed                        |
| switch back to Electron before app/e2e | postinstall / `ensure electron`            | none needed                                    |

Locally the install is not faster; the larger tarballs cost more than the skipped prebuild download. The gain is
removing the switch and its failure modes, plus the cache-miss compile on CI. None of this was measured on CI.

**npm 11.20.0 still runs an implicit `node-gyp rebuild` on these packages despite `gypfile: false`.** `npm ci`
lists both packages as "install: node-gyp rebuild", and `node_modules/better-sqlite3/build/` appears with a Makefile
and stamp files but no objects. It compiles nothing, but it needs python and make (and on Windows the MSVC
toolchain) to be present. `npm install --ignore-scripts` avoids it.

## Risks this spike could not retire

- **Node 22.x (CI):** not run. NAPI 10 needs >= 22.14. Check the CI `22.x` resolution before relying on it.
- **Windows:** not run. x86 is gone (no impact; we build x64). The packaged path check in
  `verify-packaged-win-app.cjs` must change. Without MSVC, the implicit node-gyp step may fail `npm ci` on a
  developer machine.
- **Linux:** prebuilds need glibc >= 2.35 (Ubuntu 22.04+, Debian 12+). Older distros fall back to a source build at
  install time, which end users of the AppImage/deb/rpm cannot do. Not tested; no Linux build was made.
- **Real upgrade of an existing user's database:** covered only with synthetic DBs that used the app's pragmas. A real
  profile was not touched (by design). Migrations under v13 ran only in the test suites.
- **Auto-update and rollback:** v12 opens v13-written DBs, so a rollback looks safe for the file format. The
  updater's own handling of the larger bundle and of the signed foreign-platform prebuilds was not exercised.
- **macOS signing/notarization** with eight `.node` files, six of them non-Mach-O: not exercised. Filtering them out
  at pack time avoids the question.
- **Packaged sqlite-vec path:** see the side finding in step 7. It predates v13 and is unverified.

## What was not run, and why

- The app (`npm run dev`, `npm start`, the packaged UI), because the user-data path would have to be redirected to a
  temp directory and that redirect was not set up. Every runtime check used `ELECTRON_RUN_AS_NODE=1` with a probe
  script and temp databases.
- Signed or notarized packaging, DMG/zip targets, publish: excluded by the safety limits.
- e2e (Playwright), which launches the app.
- Node 22.x, Windows and Linux: not available on this machine.

## Recommendation: GO WITH CONDITIONS

Move to `better-sqlite3-multiple-ciphers@13.0.3` and `better-sqlite3@13.0.3` (not 13.1.x, which is ahead of the fork
and has a flagged-broken 13.1.0), in one PR that also:

1. fixes the four bump-sensitive items in step 8;
2. filters the other platforms' prebuilds out of each platform's package;
3. sets `engines.node` to `>=22.14.0`.

Before merging, that PR's CI must show:

- the `Integration (related)` and nightly suites on Node 22.x with every `rebuild:node` step removed;
- a Windows package whose verifier passes;
- one signed and notarized mac build from the release pipeline that passes `codesign --verify --deep --strict` and
  Gatekeeper.

Linux support then stays limited to glibc >= 2.35 distributions, and that has to be an accepted product decision.
