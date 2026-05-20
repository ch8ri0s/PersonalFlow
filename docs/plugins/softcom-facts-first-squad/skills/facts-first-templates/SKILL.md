---
name: facts-first-templates
description: >
  This skill should be used when a Softcom squad (or a solo engineer on
  a personal / local-first desktop project) applying the Facts-First
  charter needs a ready-to-copy template. Trigger phrases include
  "frame doc template", "gherkin template", "PR description template",
  "definition of done checklist", "contract sketch", "ADR template",
  "ADR on demand", "scaffold a slice", "start a frame", "Facts-First
  templates", "where do slice docs live". Provides five canonical
  templates used in the Frame → Contract → Facts → Code beats:
  frame-doc, gherkin-scenario, pr-description (DoD checklist),
  contract-sketch, and adr-on-demand. The "where to store filled-in
  templates" section detects existing docs/ conventions and adapts the
  slice path (e.g. PersonalFLOW's numbered docs/) rather than imposing a
  one-size-fits-all layout.
metadata:
  version: "0.2.0"
  author: "Softcom Technologies"
---

# Facts-First — Templates

This skill provides the five canonical templates used by squads applying the Facts-First charter. Templates live in `references/` and are designed to be copied directly into the squad's repo (typically under `docs/slices/<slice-name>/`).

## How to use

When a squad asks for a template, do **not** paste it inline. Instead:

1. Identify which template they need from the table below.
2. Read the matching file from `references/`.
3. Render it back to the user with the placeholders filled (or with `<placeholder>` markers if they want a blank version).
4. Offer to save it to the squad's repo.

## Templates available

| Beat        | Template                              | When to use                                                                    |
| ----------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| 1 — Frame   | `frame-doc.md`                        | Start of every slice. One file per slice.                                      |
| 2 — Contract| `gherkin-scenario.feature`            | One per outcome from the Frame doc.                                            |
| 2 — Contract| `contract-sketch.md`                  | API contract draft when OpenAPI / SDL is not yet warranted.                    |
| 3 — Facts   | (no template — see beat-3-facts.md)   | Tests are written in code; templates would over-constrain.                     |
| 4 — Code    | `pr-description.md`                   | Every PR. The DoD checklist of green facts.                                    |
| Any         | `adr-on-demand.md`                    | Architecture decision that needs a one-page rationale.                         |

## Customization rules

- **Always keep the structure.** The shape of each template is part of the charter (e.g., the five fields of `frame-doc.md` are non-negotiable). Add content, do not remove fields.
- **Replace placeholders, do not delete them.** A placeholder left blank is a signal that beat 1 / beat 2 is not yet done.
- **Public-sector context.** When in eGov context, copy the relevant no-go defaults from the `one-pager.md` in the `facts-first-charter` skill rather than re-listing them.

## Where to store filled-in templates — adaptive, three-step rule

The `squad-frame` skill detects existing `docs/` conventions and picks
the least disruptive slice path. The same rule applies to every template
this skill produces: **respect what the repo already has; only scaffold
when there is nothing to respect.** The `slices/` interstitial is added
only when no other parent unambiguously groups work-units.

### Canonical layout (greenfield repos only)

When the repo has no `docs/` convention, scaffold the canonical layout
— `slices/` is justified here because it *is* the parent category.

```
repo-root/
├── docs/
│   ├── adr/
│   │   ├── 0001-use-formaccelerator.md
│   │   └── 0002-event-bus-choice.md
│   └── slices/
│       └── 2026-05-residence-certificate/
│           ├── frame.md
│           ├── contract-sketch.md
│           ├── pr-description.md (kept in PR; copy here on merge)
│           └── scenarios.feature
└── specs/
    ├── api.openapi.yaml
    └── form-schema.json
```

### Adaptive layouts — drop the redundant `slices/`

When the repo already documents itself, the host's own folder is the
parent. Example for a PersonalFLOW-style numbered layout — note **no**
`slices/` folder, because `05-implementation/` already means "this is
where work-units live":

```
repo-root/
├── docs/
│   ├── 00-vision/
│   ├── 02-epics/
│   ├── 04-specification/
│   │   └── patterns/
│   ├── 05-implementation/
│   │   └── 2026-05-linkedin-capture/             # no `slices/` interstitial
│   │       ├── frame.md
│   │       ├── contract-sketch.md
│   │       ├── pr-description.md (kept in PR; copy here on merge)
│   │       └── scenarios.feature
│   ├── plans/                                    # alt. host vocabulary
│   │   └── 2026-05-linkedin-capture/             # reuse `plans/`, not `slices/`
│   └── architecture-decisions/                   # already-existing ADR home
└── specs/                                         # if the repo already has one
    └── linkedin-capture.openapi.yaml
```

### The three-step decision rule (mirrors `squad-frame`)

**Step 1 — Mirror the host repo's plural-folder vocabulary** when one
matches "slice" semantics:

| Host folder spotted              | Slice folder lives at                          |
| -------------------------------- | ---------------------------------------------- |
| `docs/plans/`                    | `docs/plans/<slice>/`                          |
| `docs/stories/`                  | `docs/stories/<slice>/`                        |
| `docs/sprints/`                  | `docs/sprints/<slice>/`                        |
| `docs/work-items/` / `tickets/`  | `docs/work-items/<slice>/`                     |
| `docs/features/`                 | `docs/features/<slice>/`                       |

**Step 2 — Sit directly under a numbered or topical parent** that
already implies "this is where work-units go" — drop the `slices/`
interstitial:

| Host folder spotted                                | Slice folder lives at                          |
| -------------------------------------------------- | ---------------------------------------------- |
| `docs/05-implementation/` (e.g. PersonalFLOW)      | `docs/05-implementation/<slice>/`              |
| `docs/04-specification/` only                      | `docs/04-specification/<slice>/`               |
| `docs/specs/` or `docs/specifications/`            | `docs/specs/<slice>/`                          |

**Step 3 — Scaffold the canonical `docs/slices/`** only when there is
nothing to respect:

| Host state                                                       | Slice folder lives at                          |
| ---------------------------------------------------------------- | ---------------------------------------------- |
| `docs/adr/` or `docs/decisions/` only (flat ADR-style layout)    | `docs/slices/<slice>/`                         |
| Other `docs/` with no clear sub-convention                       | `docs/slices/<slice>/`                         |
| No `docs/` folder at all                                         | Offer to scaffold `docs/slices/<slice>/` + `docs/README.md` stub |
| Monorepo with `<package>/docs/`                                  | Re-apply steps 1-3 inside `<package>/docs/`; ask which package owns the slice |

The Gherkin `.feature` files and the schema / OpenAPI files are *also*
the repo's executable contract — they get pulled into CI directly, not
just kept as docs. Wherever they end up (`specs/`, `tests/contract/`,
or alongside the slice folder), CI must read from the same path.

### What never moves

Regardless of the docs/ layout, **the contract artifacts the runtime
executes against** stay where the build expects them. The slice folder
is the human-facing index — it can link to the canonical specs, but it
does not own them. Symlinks are fine; copies are not (they drift).
