# Softcom Facts-First Squad

A Claude Code plugin for 3-4 engineer squads across **all Softcom Tribes — eGov, Energy, Mobility** — and for **personal / local-first desktop projects** (Personal CRM / Local-first Desktop, e.g. PersonalFLOW). Treats **verifiable facts** — passing Gherkin scenarios, contract tests, schema validations, performance budgets — as the **atomic truth**, not the spec.

> *A spec is a hypothesis. A fact is a verified statement. The squad's source of truth is green facts on main — not the document.*

## The non-negotiable

> **If the implementation diverges from the specification, update the specification. Not tomorrow. Not in the next sprint. Now.**
>
> Specification debt compounds faster than technical debt because it corrupts the input to every future AI generation cycle. Stale spec → corrupted BMAD output → corrupted spec-kit plan → corrupted superpowers code. The fix is cheap today and expensive in three slices.

Both directions, same commit: spec changed → facts updated; code changed → spec updated. If you can't update the spec in the same merge, the change is not ready. The PR template and `contract-check` skill enforce this mechanically.

## Why this plugin exists

Squads at Softcom often combine **BMAD** (spec drafting), **spec-kit** (plan / tasks / implement), and **superpowers** (AI-assisted implementation). All three produce intent very well — but intent rots within days unless every claim is bound to a mechanical check.

This plugin adds a single mandatory gate between *plan* and *tasks*: every line of the spec either becomes a verifiable fact (Gherkin scenario, contract test, schema validation, performance budget, security check) or gets deleted as commentary. That gate is what stops the spec from being aspirational fiction.

The plugin packages:

- The **charter** (principles + 4-beat loop) as a knowledge skill.
- **Templates** for every beat — Frame doc, Gherkin scenarios, PR description (DoD checklist), contract sketch, ADR-on-demand.
- Two **action skills** — `squad-frame` (run beat 1) and `contract-check` (audit a spec before tasks generation).

## Symptoms it addresses

- **Spec drift** — the doc and the code have diverged; nobody trusts the spec after week 2.
- **Over-speccing** — BMAD / spec-kit ceremonies eat days before any code lands.
- **Merge / integration friction** — 3-4 engineers stepping on each other; shared files in conflict.
- **Unclear "done"** — every PR debates whether the slice is finished.

## Components

| Type  | Name                       | Purpose                                                                      |
| ----- | -------------------------- | ---------------------------------------------------------------------------- |
| Skill | `facts-first-charter`      | The principles, the 4-beat loop, the wall-friendly one-pager, anti-patterns. |
| Skill | `facts-first-templates`    | Five copy-paste templates for the beats.                                     |
| Skill | `squad-frame`              | Action: walk a squad through beat 1 (Frame) for a new slice.                 |
| Skill | `contract-check`           | Action: audit a spec / PRD / plan for verifiable facts.                      |
| Skill | `facts-first-html-renderer`| Render any Facts-First MD report as a Softcom-branded HTML view.             |
| Skill | `facts-first-sectors`      | Sector reference packs — eGov / Energy / Mobility / Personal CRM (Local-first Desktop) — standards landscape, no-go preset, worked Gherkin and contract sketch. |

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

## How to use the skills

Once the plugin is installed:

- *"facts vs spec"* / *"squad charter"* / *"spec drift"* → triggers **facts-first-charter**.
- *"frame a slice"* / *"start a new slice"* → triggers **squad-frame**.
- *"audit this spec"* / *"contract check"* / *"is this spec verifiable"* → triggers **contract-check**.
- *"frame doc template"* / *"gherkin template"* / *"PR template"* → triggers **facts-first-templates**.
- *"render as HTML"* / *"scannable view"* / *"Softcom-branded report"* → triggers **facts-first-html-renderer**.
- *"eGov standards"* / *"Energy preset"* / *"Mobility no-gos"* / *"Personal CRM pack"* / *"local-first preset"* / standard or pattern names like *"OCPP"*, *"eCH-0046"*, *"GTFS"*, *"AGOV"*, *"EIC"*, *"Tenix Charge"*, *"Knowledge Graph"*, *"Electron IPC"*, *"PersonalFLOW"* → triggers **facts-first-sectors**.

### Two-surface output

Generated reports (contract-check, drift detection, PR DoD dashboards) ship as **both** MD and HTML side-by-side. The MD is canonical — it's diffed in git, fed back into the next AI generation cycle, and edited by hand. The HTML is the *generated view* — branded, scannable, no external dependencies, ready for a Tribe lead's morning review or a client readout. Both are regenerated from the same source; the HTML is never edited directly.

The skills cross-reference each other — for example, `squad-frame` pulls from `facts-first-templates` to render the Frame doc.

## How it integrates with BMAD / spec-kit / superpowers

```
   BMAD  ─────────────────────▶  Frame   (raw PRD/story → distilled 5 fields)
   spec-kit  ─/specify, /plan ─▶  Contract  (gate: /contract-check)
   spec-kit  ─/tasks  ────────▶  Facts    (red tests against the contract)
   superpowers  ──────────────▶  Code     (turn red facts green)
```

The `contract-check` skill is the gate between `/plan` and `/tasks`. Run it; the cleaned doc becomes the input to `/tasks`. Without this gate, `/tasks` generates work for commentary lines.

## Tribe-agnostic core, Tribe-specific layers

The charter is universal across all four packs (three Softcom delivery Tribes plus the Personal CRM / Local-first Desktop preset). It ships with **six no-go categories**, each of which every slice must enforce:

| Category                  | Universal definition                                            |
| ------------------------- | --------------------------------------------------------------- |
| Accessibility             | Usable by the population the slice serves                       |
| Privacy / data protection | Personal data handled per applicable regulation                 |
| Audit trail               | Every state change recorded and attributable                    |
| Domain conformance        | Outputs validate against the relevant standard / schema         |
| Performance / SLO         | The system meets the SLOs that matter to its users              |
| Backward compatibility    | Published contracts evolve safely                               |

The **concrete check** for each category is what varies by Tribe:

- **eGov** — axe-core (WCAG AA) · nLPD log scanner · eCH-NNNN validators · canton data residency. When a slice touches a FormAccelerator form, the JSON form schema *is* the contract — use the `form-accelerator` skill alongside this plugin.
- **Energy** — real-time grid-operation SLO gates · IEC 61968 / CIM conformance · meter-data integrity · time-sync assertions · safety-critical fences.
- **Mobility** — GTFS / GTFS-RT validators · geographic accuracy bounds · multi-modal partner contracts · passenger-data RGPD log scanner · service-disruption fallbacks.
- **Personal CRM / Local-first Desktop** — desktop a11y (DialogDescription · `aria-label` · axe-core) · local-first egress audit (zero outbound calls with integrations off) · immutable observations + soft-delete (`is_current`, `valid_to`) · Knowledge Graph + IPC + Zod schema conformance · IPC / FTS / embedding latency budgets · forward-only migrations + additive contract diffs · **portability** (lossless export/import round-trip).

Sector reference packs (see the `facts-first-sectors` skill) provide each Tribe's preset — eGov, Energy, Mobility, Personal CRM — with the exact standards or architectural invariants and the named checks.

## Prior art this borrows from

The framework is not new theory — it stitches together battle-tested ideas:

- **Specification by Example** (Gojko Adzic) — the closest match to "facts vs spec." Concrete examples become living documentation through automated acceptance tests.
- **Shape Up** (Basecamp) — appetite + no-gos as up-front constraints.
- **API-first / contract-first** (Stripe) — the shared interface is the only thing negotiated up front.
- **Walking Skeleton** (ThoughtWorks) — get one end-to-end slice with verifiable behavior live before fleshing out.

## Installation

This is a self-contained Claude Code plugin. Drop the `.plugin` file into your Cowork or Claude Code plugin marketplace and accept.

## Versioning

`0.5.0` — adds the **Personal CRM / Local-first Desktop** sector pack (Knowledge Graph + Electron + local LLM architecture pattern, canonical example: PersonalFLOW) and makes the `squad-frame` slice path **adaptive** to existing `docs/` conventions (detects `docs/00-vision`, `docs/04-specification`, `docs/05-implementation`, etc. and adapts; otherwise scaffolds `docs/slices/`).

`0.4.0` — initial three-pack release (eGov · Energy · Mobility), the `facts-first-sectors` skill, and the `facts-first-html-renderer`.

The charter, templates, and skills are designed to evolve based on real squad and personal-project usage. Propose changes via the Softcom marketplace.

## License

Internal Softcom Technologies use.

---

*Facts-First Squad — Softcom Technologies — v0.5.0*
