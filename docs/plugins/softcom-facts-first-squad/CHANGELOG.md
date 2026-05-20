# Changelog

All notable changes to the **softcom-facts-first-squad** plugin. The
canonical source of truth is the MD; HTML is regenerated.

## [0.5.2] — 2026-05-20

### Changed

- **All six slash commands renamed under a single `/softcom-*` prefix**
  for marketplace discoverability and collision avoidance. Coworkers can
  now type `/softcom-` and see every plugin command at once.

  | Was                   | Is now              |
  | --------------------- | ------------------- |
  | `/facts-charter`      | `/softcom-charter`  |
  | `/squad-frame`        | `/softcom-frame`    |
  | `/facts-sectors`      | `/softcom-sectors`  |
  | `/facts-templates`    | `/softcom-templates`|
  | `/contract-check`     | `/softcom-check`    |
  | `/facts-render`       | `/softcom-render`   |

  Command files renamed via `git mv`; all in-plugin references
  (README, skill SKILL.md bodies, charter `references/` files,
  anti-patterns, beat-2-contract, one-pager) updated to point at
  the new commands.

### Not changed

- **Skill identifiers stay as-is** (`facts-first-charter`,
  `facts-first-templates`, `facts-first-html-renderer`,
  `facts-first-sectors`, `contract-check`, `squad-frame`). Skills are
  cross-referenced internally by name; they don't appear in the
  user-facing slash-command palette, so they don't need the prefix.
- **File paths and directory names stay as-is**
  (`skills/contract-check/SKILL.md`, `references/contract-check-pattern.md`,
  generated `contract-check-report.{md,html}` output files). These name
  the concept, not the command — renaming them would be churn without
  benefit.

### Why drop `facts-` from sub-names?

Four of the six commands already started with `facts-`, so a naive
`softcom-` prefix produced `/softcom-facts-charter` and friends —
double-namespaced and verbose. The new scheme consolidates to one
prefix: `/softcom-charter`, `/softcom-check`, etc.

## [0.5.1] — 2026-05-20

### Added

- **Six explicit slash commands** in `commands/`:
  - `/softcom-charter [section]` — load the charter / one-pager
  - `/softcom-frame <one-liner-or-path>` — beat 1 driver
  - `/softcom-sectors <tribe> [file]` — load a Tribe's reference pack
  - `/softcom-templates <template> [filled|blank]` — hand out a template
  - `/softcom-check <spec-path-or-paste>` — the plan ↔ tasks gate
  - `/softcom-render <md-path> [tribe]` — render any report as branded HTML
  Each command wraps the matching skill with an explicit `argument-hint`
  and a deterministic step-by-step body. Skills still auto-trigger from
  natural language — the commands are the deliberate entry points.
- **README rewritten for crystal clarity**: TL;DR five-liner up top, a
  *Commands at a glance* table, a *Logical steps — day-in-the-life*
  walkthrough with the exact command per beat, and the *Where files
  land* adaptive rule documented in the README itself (not just
  buried in the skill files).

### Changed

- **Adaptive docs/ rule refined** in `squad-frame/SKILL.md` and
  `facts-first-templates/SKILL.md`. New three-step rule:
  1. **Mirror the host's plural-folder vocabulary** (`plans/`,
     `stories/`, `sprints/`, `work-items/`, `features/`) — reuse the
     existing noun rather than introducing `slices/`.
  2. **Sit directly under a numbered or topical parent** (`docs/05-
     implementation/`, `docs/04-specification/`, `docs/specs/`) —
     **drop the redundant `slices/` interstitial**.
  3. **Scaffold canonical `docs/slices/`** only when there is nothing
     to respect (flat `docs/adr/` repo, generic `docs/`, no `docs/`).
  For PersonalFLOW the slice now lives at
  `docs/05-implementation/<slice>/` (was: `…/slices/<slice>/`).
- `plugin.json` description updated to advertise the six commands and
  the refined adaptive rule.

### Why drop `slices/`?

The previous decision tree added `slices/` under every parent, which
was redundant whenever the parent itself already grouped work-units.
`docs/05-implementation/slices/2026-05-linkedin-capture/` was a
category word doubled by the slice-name's date prefix. The new rule
respects the host repo's vocabulary instead of imposing the plugin's.

## [0.5.0] — 2026-05-20

### Added

- **Personal CRM / Local-first Desktop** sector pack
  (`skills/facts-first-sectors/references/personalflow/`). Four files:
  `standards.md`, `no-go-preset.md`, `gherkin-example.feature`,
  `contract-sketch-example.md`. Canonical example: **PersonalFLOW**
  (Electron + Knowledge Graph + local LLM CRM).
- Worked Gherkin example: LinkedIn contact capture via Chrome
  extension into the local Knowledge Graph (covers IPC, session auth,
  dedup, soft-delete, audit, privacy, performance, portability).
- Worked contract sketch: the LinkedIn capture flow's three contracts
  (local HTTP API, IPC channel, KG mutations).
- Indigo accent token `--accent-personalflow: #3b5bdb` registered in
  the html-renderer's design-tokens and the base template's
  `[data-tribe="personalflow"]` rule.
- "PersonalFlow" added as a Tribe option in `frame-doc.md` and the
  `squad-frame` Prompt 3.
- Eight new trigger phrases for `facts-first-sectors` covering
  PersonalFLOW / Knowledge Graph / Electron / IPC / ServiceResult /
  Transformers.js / all-MiniLM-L6-v2 / local-first.

### Changed

- **`squad-frame` slice path is now adaptive.** The skill detects the
  repo's existing `docs/` convention and slots the slice folder under
  it (e.g. `docs/05-implementation/slices/<slice>/` for a PersonalFLOW-
  style numbered layout). Falls back to the canonical
  `docs/slices/<slice>/` only when there is nothing to respect. Offers
  to scaffold `docs/` if absent. Never writes to repo root.
- `facts-first-templates` mirrors the same adaptive decision tree in
  its "Where to store filled-in templates" section.
- `facts-first-charter` Tribe-extensions list now includes a fourth
  entry for Personal CRM / Local-first Desktop with the six concrete
  checks.
- `facts-first-sectors` SKILL: "three packs" → "four packs", new
  cross-Tribe note (nLPD log scanner applies to Swiss-user Personal
  CRM slices; GeoAdmin preferred over cloud geocoders to stay
  local-first), "fifth Tribe" extensibility note replaces "fourth".
- README updated end-to-end with the new pack, the new triggers, the
  new Tribe-row in the no-go table, and a corrected "v0.5.0" footer
  *(prior README still carried the stale "0.1.0 — initial release"
  line; fixed)*.
- `plugin.json` description expanded; keywords added (`personal-crm`,
  `local-first`, `electron`, `knowledge-graph`).

### Fixed

- `facts-first-html-renderer/SKILL.md` previously claimed it was
  "Bundled with softcom-facts-first-squad v0.3.0" — corrected to
  v0.4.0 (for the prior release) and v0.5.0 (for this one).
- `facts-first-html-renderer/SKILL.md` referenced a
  `references/drift-pattern.md` file that was never shipped. The table
  now points drift-detection at the existing
  `references/contract-check-pattern.md` (reused with a "drift" mode
  badge — matches the original intent in the contract-check SKILL).
- All modified skills' frontmatter `version` fields bumped from
  `0.1.0` to `0.2.0`. Previously every skill's metadata version stayed
  at `0.1.0` while the plugin shipped 0.4.0 — sub-skill versions now
  evolve with their content.

## [0.4.0] — 2026-05-15

- Initial release of the three-pack core: eGov, Energy, Mobility.
- Six skills: `facts-first-charter`, `facts-first-templates`,
  `squad-frame`, `contract-check`, `facts-first-html-renderer`,
  `facts-first-sectors`.
- Softcom CI/CD v1 brand assets in the renderer.
