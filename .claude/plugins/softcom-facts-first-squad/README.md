# Softcom Facts-First Squad

A Claude Code plugin for 3-4 engineer squads across **all Softcom Tribes — eGov, Energy, Mobility** — and for **personal / local-first desktop projects** (Personal CRM / Local-first Desktop, e.g. PersonalFLOW). Treats **verifiable facts** — passing Gherkin scenarios, contract tests, schema validations, performance budgets — as the **atomic truth**, not the spec.

> _A spec is a hypothesis. A fact is a verified statement. The squad's source of truth is green facts on main — not the document._

---

## TL;DR — five lines

1. Install the `.plugin` → Claude Code picks up six `/commands` and six auto-trigger skills.
2. Type `/softcom-charter` once to anchor your squad on the principles.
3. Type `/softcom-frame <one-liner>` to start any new slice (beat 1).
4. Type `/softcom-check <spec-path>` between _plan_ and _tasks_ — this is the gate that stops aspirational specs.
5. The non-negotiable: **if code and spec diverge, fix the spec in the SAME commit.** No "next sprint".

---

## Commands at a glance

The plugin exposes six explicit slash commands plus the same six skills that auto-trigger from natural language. Use commands when you want to be deliberate; rely on skills when you're already in flow.

| Command                                         | Beat  | What it does                                                                                                          | Use when…                                                                       |
| ----------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `/softcom-charter [section]`                    | —     | Loads the charter — atomic principle, the non-negotiable, the three rules, the 4-beat loop, anti-patterns.            | First-time onboarding; squad disagrees on process; you need a quick refresher.  |
| `/softcom-frame <one-liner-or-path>`            | **1** | Walks the five Frame prompts (Outcome · Appetite · Tribe + No-gos · Out-of-scope · Open questions). Saves `frame.md`. | Starting any new slice.                                                         |
| `/softcom-sectors <tribe> [file]`               | —     | Loads the Tribe-specific reference pack — standards, no-go preset, worked Gherkin, contract sketch.                   | After framing; when invoking standards (eCH-0046, OCPP, GTFS, KG, IPC, …).      |
| `/softcom-templates <template> [filled\|blank]` | 2 / 4 | Hands you a ready-to-fill template — frame-doc, gherkin, contract-sketch, pr-description, adr.                        | Beat 2 (contract sketch + Gherkin) and beat 4 (PR DoD).                         |
| `/softcom-check <spec-path-or-paste>`           | **2** | Audits a spec line-by-line: each statement → `fact` (with method) / `commentary` / `delete`. MD + HTML output.        | **Between `/plan` and `/tasks`** in spec-kit. Also re-runnable to detect drift. |
| `/softcom-render <md-path> [tribe]`             | Any   | Renders any Facts-First MD report as a Softcom-branded, self-contained HTML view (per-Tribe accent).                  | Sharing reports outside review tools — Tribe lead, client readout, wall print.  |

Skills (auto-triggered, no slash needed):

| Skill                       | Triggered when you say…                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `facts-first-charter`       | _"facts vs spec"_, _"squad charter"_, _"spec drift"_, _"is this done"_, _"BMAD plus spec-kit"_                        |
| `squad-frame`               | _"frame a slice"_, _"start a new slice"_, _"kick off"_, _"I am about to start coding"_                                |
| `facts-first-sectors`       | _"eGov standards"_, _"Energy preset"_, _"Mobility no-gos"_, _"PersonalFLOW pack"_, or any standard name (OCPP, eCH-…) |
| `facts-first-templates`     | _"frame doc template"_, _"gherkin template"_, _"PR template"_, _"contract sketch"_, _"ADR template"_                  |
| `contract-check`            | _"audit this spec"_, _"is this spec verifiable"_, _"check this PRD"_, _"contract check"_                              |
| `facts-first-html-renderer` | _"render as HTML"_, _"scannable view"_, _"Softcom-branded report"_, _"wall view"_                                     |

---

## Logical steps — day-in-the-life

The full 4-beat loop, with the exact command you run at each step. Follow it the first few times; once it's muscle memory, drop in wherever you are stuck.

### Day 0 — Onboarding (run once per squad)

```bash
/softcom-charter                           # read the one-pager with your squad
/softcom-sectors <your-tribe>              # load the no-go preset for your Tribe
```

That's it. The charter and sector pack are reference material — you don't need to fork them. Re-run when you want a refresher.

### Beat 1 — Frame (15-30 min, whole squad)

```bash
/softcom-frame "A canton agent can issue a residence certificate in <90s"
```

The command walks the five prompts, one at a time. It asks for the Tribe, preloads the matching no-go preset, and saves `frame.md` under the _least disruptive_ path in your repo:

- Repo has `docs/plans/` → saves to `docs/plans/<slice>/frame.md`.
- Repo has `docs/05-implementation/` → saves to `docs/05-implementation/<slice>/frame.md`.
- Repo has only `docs/` (no convention) → scaffolds `docs/slices/<slice>/frame.md`.
- No `docs/` folder → offers to scaffold one.

The command echoes the chosen path back so you can override.

**Beat 1 is green when:** outcome ✓ · appetite ✓ · no-gos (all with named checks) ✓ · out-of-scope ✓ · pair named ✓.

### Beat 2 — Contract (½ – 1 day, a pair)

```bash
/softcom-templates contract-sketch         # API contract draft (or skip if OpenAPI is the source)
/softcom-templates gherkin                 # acceptance scenarios — one per outcome
```

Or, if you're already using **spec-kit**:

```bash
# (spec-kit)  /specify  →  /plan
/softcom-check docs/<your-slice>/plan.md    # ← THE GATE between /plan and /tasks
# (spec-kit)  /tasks    ← feed the cleaned doc from contract-check
```

`/softcom-check` tags every line of the plan as `→ fact` (with a verification method), `→ commentary` (move under a separate section), or `→ delete` (aspirational fluff, implementation detail, truism). It also renders an HTML companion automatically. **Do not skip this step** — without it, `/tasks` generates work for commentary.

**Beat 2 is green when:** schema · API contract · Gherkin `.feature` files are all in the repo, every spec line is tagged, no `manual review gate` is left unowned.

### Beat 3 — Facts (½ day, solo owner)

Write the failing tests against the Gherkin / OpenAPI / schemas. No production code yet. Tools like **superpowers** shine here — feed it the contract, let it generate the red tests.

This step lives outside the plugin (you're in your test framework, not in Claude Code). When you're done:

```bash
/softcom-check docs/<your-slice>/         # re-run to catch any drift introduced in beat 3
```

**Beat 3 is green when:** every fact from beat 2 is a failing test in CI. Nothing more.

### Beat 4 — Code (rest of the slice, solo owner)

Implement until the red facts turn green. Merge as soon as green. When you open the PR:

```bash
/softcom-templates pr-description          # the DoD checklist — green facts only, no prose
/softcom-render docs/<your-slice>/pr-description.md   # optional: branded HTML for a readout
```

**Beat 4 is green when:** every checkbox in the PR DoD is `[x]`, linked to a CI run.

### Anytime — Drift detection

```bash
/softcom-check docs/<your-slice>/        # re-tags the spec against current code reality
```

Per **THE NON-NEGOTIABLE**, every drift point must be fixed in a same-commit spec update — never "next sprint". If a fix is non-trivial, split into two PRs (spec correction, then implementation).

---

## The 4-beat loop in 30 seconds

```
   Frame  →  Contract  →  Facts  →  Code
   15min     ½-1 day      ½ day     rest
   squad     pair         solo      solo
```

- **Frame** — one outcome, an appetite (time budget), no-gos (with named checks). Replaces the bulky upfront spec.
- **Contract** — three artifacts only: schema, API contract, Gherkin scenarios. Everything else is implementation, owned solo.
- **Facts** — write the failing tests / checks before any production code.
- **Code** — turn red facts green. Merge when green.

The full charter is in `skills/facts-first-charter/SKILL.md`, with deep dives in `references/`.

---

## The non-negotiable

> **If the implementation diverges from the specification, update the specification. Not tomorrow. Not in the next sprint. Now.**
>
> Specification debt compounds faster than technical debt because it corrupts the input to every future AI generation cycle. Stale spec → corrupted BMAD output → corrupted spec-kit plan → corrupted superpowers code. The fix is cheap today and expensive in three slices.

Both directions, same commit: spec changed → facts updated; code changed → spec updated. If you can't update the spec in the same merge, the change is not ready. The PR template and `/softcom-check` enforce this mechanically.

---

## Why this plugin exists

Squads at Softcom often combine **BMAD** (spec drafting), **spec-kit** (plan / tasks / implement), and **superpowers** (AI-assisted implementation). All three produce intent very well — but intent rots within days unless every claim is bound to a mechanical check.

This plugin adds a single mandatory gate between _plan_ and _tasks_: every line of the spec either becomes a verifiable fact (Gherkin scenario, contract test, schema validation, performance budget, security check) or gets deleted as commentary. That gate is what stops the spec from being aspirational fiction.

### Symptoms it addresses

- **Spec drift** — the doc and the code have diverged; nobody trusts the spec after week 2.
- **Over-speccing** — BMAD / spec-kit ceremonies eat days before any code lands.
- **Merge / integration friction** — 3-4 engineers stepping on each other; shared files in conflict.
- **Unclear "done"** — every PR debates whether the slice is finished.

---

## Components

| Type    | Name                        | Purpose                                                                                                                                                         |
| ------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Command | `/softcom-charter`          | Load the charter (anchors the squad).                                                                                                                           |
| Command | `/softcom-frame`            | Beat 1 driver.                                                                                                                                                  |
| Command | `/softcom-sectors`          | Load a Tribe's reference pack.                                                                                                                                  |
| Command | `/softcom-templates`        | Hand out a template.                                                                                                                                            |
| Command | `/softcom-check`            | The plan ↔ tasks gate (and drift detector).                                                                                                                     |
| Command | `/softcom-render`           | Render any MD report as Softcom-branded HTML.                                                                                                                   |
| Skill   | `facts-first-charter`       | The principles, the 4-beat loop, the wall-friendly one-pager, anti-patterns.                                                                                    |
| Skill   | `facts-first-templates`     | Five copy-paste templates for the beats.                                                                                                                        |
| Skill   | `squad-frame`               | Action: walk a squad through beat 1 (Frame) for a new slice. Adaptive docs/ folder detection.                                                                   |
| Skill   | `contract-check`            | Action: audit a spec / PRD / plan for verifiable facts.                                                                                                         |
| Skill   | `facts-first-html-renderer` | Render any Facts-First MD report as a Softcom-branded HTML view.                                                                                                |
| Skill   | `facts-first-sectors`       | Sector reference packs — eGov / Energy / Mobility / Personal CRM (Local-first Desktop) — standards landscape, no-go preset, worked Gherkin and contract sketch. |

### Two-surface output

Generated reports (contract-check, drift detection, PR DoD dashboards) ship as **both** MD and HTML side-by-side. The MD is canonical — it's diffed in git, fed back into the next AI generation cycle, and edited by hand. The HTML is the _generated view_ — branded, scannable, no external dependencies, ready for a Tribe lead's morning review or a client readout. Both are regenerated from the same source; the HTML is **never** edited directly.

### Where files land — the adaptive rule

`/softcom-frame` and `/softcom-templates` save to the least disruptive path in your repo using a three-step rule:

1. **Mirror the host repo's plural-folder vocabulary** when one matches "slice" semantics — reuse `docs/plans/`, `docs/stories/`, `docs/sprints/`, `docs/work-items/`, `docs/features/` rather than introducing a new `slices/` word.
2. **Sit directly under a numbered or topical parent** — `docs/05-implementation/<slice>/`, `docs/04-specification/<slice>/`, `docs/specs/<slice>/`. Drop the redundant `slices/` interstitial.
3. **Scaffold the canonical `docs/slices/<slice>/`** only when there is nothing to respect (flat `docs/adr/` repo, generic `docs/`, or no `docs/` at all).

The chosen path is always echoed back so you can override.

---

## How it integrates with BMAD / spec-kit / superpowers

```
   BMAD  ─────────────────────▶  Frame      (raw PRD/story → distilled 5 fields via /softcom-frame)
   spec-kit  ─/specify, /plan ─▶  Contract  (gate: /softcom-check)
   spec-kit  ─/tasks  ────────▶  Facts      (red tests against the cleaned contract)
   superpowers  ──────────────▶  Code       (turn red facts green)
```

`/softcom-check` is the gate between `/plan` and `/tasks`. Run it; the cleaned doc becomes the input to `/tasks`. Without this gate, `/tasks` generates work for commentary lines.

---

## Tribe-agnostic core, Tribe-specific layers

The charter is universal across all four packs (three Softcom delivery Tribes plus the Personal CRM / Local-first Desktop preset). It ships with **six no-go categories**, each of which every slice must enforce:

| Category                  | Universal definition                                    |
| ------------------------- | ------------------------------------------------------- |
| Accessibility             | Usable by the population the slice serves               |
| Privacy / data protection | Personal data handled per applicable regulation         |
| Audit trail               | Every state change recorded and attributable            |
| Domain conformance        | Outputs validate against the relevant standard / schema |
| Performance / SLO         | The system meets the SLOs that matter to its users      |
| Backward compatibility    | Published contracts evolve safely                       |

The **concrete check** for each category is what varies by Tribe:

- **eGov** — axe-core (WCAG AA) · nLPD log scanner · eCH-NNNN validators · canton data residency. When a slice touches a FormAccelerator form, the JSON form schema _is_ the contract — use the `form-accelerator` skill alongside this plugin.
- **Energy** — real-time grid-operation SLO gates · IEC 61968 / CIM conformance · meter-data integrity · time-sync assertions · safety-critical fences.
- **Mobility** — GTFS / GTFS-RT validators · geographic accuracy bounds · multi-modal partner contracts · passenger-data RGPD log scanner · service-disruption fallbacks.
- **Personal CRM / Local-first Desktop** — desktop a11y (DialogDescription · `aria-label` · axe-core) · local-first egress audit (zero outbound calls with integrations off) · immutable observations + soft-delete (`is_current`, `valid_to`) · Knowledge Graph + IPC + Zod schema conformance · IPC / FTS / embedding latency budgets · forward-only migrations + additive contract diffs · **portability** (lossless export/import round-trip).

Sector reference packs (`/softcom-sectors <tribe>`) provide each Tribe's preset with the exact standards or architectural invariants and the named checks.

---

## Prior art this borrows from

The framework is not new theory — it stitches together battle-tested ideas:

- **Specification by Example** (Gojko Adzic) — the closest match to "facts vs spec." Concrete examples become living documentation through automated acceptance tests.
- **Shape Up** (Basecamp) — appetite + no-gos as up-front constraints.
- **API-first / contract-first** (Stripe) — the shared interface is the only thing negotiated up front.
- **Walking Skeleton** (ThoughtWorks) — get one end-to-end slice with verifiable behavior live before fleshing out.

---

## Installation

This is a self-contained Claude Code plugin. Drop the `.plugin` file into your Cowork or Claude Code plugin marketplace and accept. The six `/commands` register automatically; the six skills auto-load on matching trigger phrases. No configuration required.

After install, validate with:

```bash
/softcom-charter                  # should show the one-pager
/softcom-sectors personalflow     # should load the Personal CRM pack (or pick your Tribe)
```

---

## Versioning

`0.6.0` — **self-contained bundle.** The six commands and six skills (with their
full `references/` and `examples/` trees — charter beats, the four Tribe sector
packs, templates, and the HTML renderer) are now vendored **inside** the plugin
under `commands/` and `skills/`, so it installs and exports as a single portable
unit with no repo-level dependencies. Behaviour is unchanged; this is a packaging
release that makes the layout match what this README has always described
(e.g. `skills/facts-first-charter/SKILL.md`).

`0.5.2` — renames the six slash commands under a single `/softcom-*` prefix for marketplace discoverability and collision avoidance (`/softcom-charter`, `/softcom-frame`, `/softcom-sectors`, `/softcom-templates`, `/softcom-check`, `/softcom-render`). A coworker can now type `/softcom-` and see every plugin command at once. Skill names (used internally for cross-referencing) are unchanged.

`0.5.1` — adds the six explicit slash commands as deliberate entry points alongside the auto-triggered skills. Refines the adaptive docs/ rule to _mirror host vocabulary first_, _sit under numbered/topical parents second_, and only scaffold `docs/slices/` in greenfield. Drops the redundant `slices/` interstitial when the parent already groups work-units.

`0.5.0` — adds the **Personal CRM / Local-first Desktop** sector pack (Knowledge Graph + Electron + local LLM architecture pattern, canonical example: PersonalFLOW) and makes the `squad-frame` slice path adaptive to existing `docs/` conventions.

`0.4.0` — initial three-pack release (eGov · Energy · Mobility), the `facts-first-sectors` skill, and the `facts-first-html-renderer`.

The charter, templates, commands, and skills are designed to evolve based on real squad and personal-project usage. Propose changes via the Softcom marketplace.

---

## License

Internal Softcom Technologies use.

---

_Facts-First Squad — Softcom Technologies — v0.6.0_
