---
description: Load a Tribe's sector reference pack — standards landscape, no-go preset, worked Gherkin, contract sketch
argument-hint: "<egov|energy|mobility|personalflow>  [optional: which file — standards | no-gos | gherkin | contract]"
---

The user wants the sector reference pack for a specific Softcom Tribe (or the Personal CRM / Local-first Desktop preset). Invoke the `facts-first-sectors` skill.

**Parse `$ARGUMENTS`:** the first token is the Tribe (`egov` / `energy` / `mobility` / `personalflow`); an optional second token names which file to surface (`standards` / `no-gos` / `gherkin` / `contract`).

**If the Tribe is missing:** ask *"Which Tribe — eGov, Energy, Mobility, or PersonalFlow (Personal CRM / Local-first Desktop)?"* and stop.

**If the Tribe is `personalflow`**, also surface the cross-Tribe notes from `skills/facts-first-sectors/SKILL.md` — specifically that the nLPD log scanner (eGov) applies for Swiss users and GeoAdmin API is preferred over cloud geocoders to stay local-first.

**Files to load (from `skills/facts-first-sectors/references/<tribe>/`):**

- `standards.md` — foundational stack, domain schema families, glossary, cross-Tribe references.
- `no-go-preset.md` — six universal no-gos with concrete Tribe checks; slice-specific extras.
- `gherkin-example.feature` — worked Gherkin scenario native to the Tribe.
- `contract-sketch-example.md` — worked contract sketch native to the Tribe.

**Default behaviour:**

- If the second arg is provided, present **only** that file with a short framing paragraph.
- If only the Tribe is provided, present:
  1. A one-line summary of the Tribe's foundational stack (from `standards.md` top section).
  2. The full six-no-go table from `no-go-preset.md` rendered inline.
  3. Pointers to `gherkin-example.feature` and `contract-sketch-example.md` with a one-sentence preview of each.

**End with:** *"Want the worked Gherkin? Run `/softcom-sectors <tribe> gherkin`. Want the contract sketch? `/softcom-sectors <tribe> contract`. Ready to audit your spec? `/softcom-check <path-or-paste>`."*
