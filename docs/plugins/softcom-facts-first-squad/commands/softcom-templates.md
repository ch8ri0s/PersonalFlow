---
description: Get a Facts-First template — frame-doc · gherkin · contract-sketch · pr-description · adr
argument-hint: "<frame-doc|gherkin|contract-sketch|pr-description|adr>  [optional: filled or blank]"
---

The user needs a Facts-First template. Invoke the `facts-first-templates` skill.

**Parse `$ARGUMENTS`:** the first token is the template name; the optional second token is `filled` (default) or `blank`.

**Template map (files live in `skills/facts-first-templates/references/`):**

| Token in `$ARGUMENTS`              | File                          | Beat  | Use when                                                   |
| ---------------------------------- | ----------------------------- | ----- | ---------------------------------------------------------- |
| `frame-doc` / `frame`              | `frame-doc.md`                | 1     | Start of every slice. One file per slice.                  |
| `gherkin` / `feature` / `scenario` | `gherkin-scenario.feature`    | 2     | One per outcome from the Frame doc.                        |
| `contract-sketch` / `contract`     | `contract-sketch.md`          | 2     | API contract draft when OpenAPI / SDL is not yet warranted.|
| `pr-description` / `pr` / `dod`    | `pr-description.md`           | 4     | Every PR. The DoD checklist of green facts.                |
| `adr` / `adr-on-demand`            | `adr-on-demand.md`            | Any   | Architecture decision with a one-page rationale.           |

**If no token is provided** or it doesn't match the map, list the table above and ask which template the user wants.

**`filled` mode (default):**

- If there is a `frame.md` already in the current slice folder (find with `find docs -name frame.md -newer docs/plugins -type f 2>/dev/null | tail -1` or similar), pull the Tribe, slice name, owner, and date from it and pre-fill the matching placeholders. Otherwise ask the user for those metadata fields in a single batched prompt before rendering.

**`blank` mode:** render the template verbatim with `<placeholder>` markers untouched.

**Save path:** apply the same adaptive three-step rule from `squad-frame` — mirror host vocabulary (`plans/`, `stories/`, …), sit under the topical parent (`05-implementation/`, …), or fall back to `docs/slices/`. Save next to the existing `frame.md` whenever possible.

**End with:** the next-step in the 4-beat loop. After `frame-doc` → suggest `contract-sketch` and `gherkin`. After `contract-sketch` → suggest `/softcom-check` against the contract. After `pr-description` → suggest `/softcom-render` to ship the DoD dashboard.
