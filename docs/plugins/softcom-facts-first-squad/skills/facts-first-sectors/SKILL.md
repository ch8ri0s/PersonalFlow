---
name: facts-first-sectors
description: >
  This skill should be used when a Softcom squad needs the sector-specific
  reference pack for its Tribe — the concrete Swiss / European standards,
  the no-go preset with named checks, the domain vocabulary, and a worked
  Gherkin example native to the Tribe. Trigger phrases include the
  generic ones ("eGov sector pack", "Energy preset", "Mobility no-gos",
  "Personal CRM pack", "local-first preset", "sector reference", "which
  standards apply for my Tribe", "personal project preset") and the
  standard / pattern names themselves ("eCH-0046", "sedex", "I14Y",
  "AGOV", "FHIR Swiss profile", "Zefix", "OCPP", "OCPI", "ISO 15118",
  "OSCP", "OpenADR", "IEC 61850", "DLMS/COSEM", "OBIS", "EIC code",
  "SDat", "GTFS", "NeTEx", "SIRI", "GBFS", "Hastus", "IVU", "Tenix
  Charge", "Hubject", "OICP", "opentransportdata.swiss", "GeoAdmin API",
  "Swiss Federal API Guidelines", "PersonalFLOW", "Knowledge Graph",
  "Electron", "local-first", "IPC channel", "ServiceResult", "soft
  delete", "Transformers.js", "all-MiniLM-L6-v2"). Loads the Tribe-
  specific pack from
  `references/{egov|energy|mobility|personalflow}/`. Sits on top of the
  universal Facts-First charter — the charter defines the six no-go
  categories, this skill maps each category to the Tribe's named check.
metadata:
  version: "0.2.0"
  author: "Softcom Technologies"
---

# Facts-First — Sector Reference Packs

Universal Facts-First charter defines six no-go categories (accessibility, privacy, audit, domain conformance, performance/SLO, backward compatibility). This skill provides the **concrete check** that fills each category for each Softcom Tribe — anchored in the Swiss and European standards landscape the Tribe operates in.

## How to use

When a squad asks "which standards do I have to honor for my Tribe?" or names a specific protocol (OCPP, eCH-0046, GTFS, etc.), do this:

1. **Identify the Tribe.** eGov, Energy, or Mobility. If the standard name itself names the Tribe, use that.
2. **Load the matching pack.** Read the four reference files for that Tribe:
   - `references/<tribe>/standards.md` — the standards landscape + glossary.
   - `references/<tribe>/no-go-preset.md` — the six universal no-gos with concrete Tribe checks.
   - `references/<tribe>/gherkin-example.feature` — a worked Gherkin scenario native to the Tribe.
   - `references/<tribe>/contract-sketch-example.md` — a worked contract sketch native to the Tribe.
3. **Answer in the squad's terms.** Name the standard, the version, the schema family, and the check that enforces it.
4. **Cross-reference when relevant.** Multiple Tribes share standards (OCPP appears in Energy and Mobility; AGOV is eGov but used by Energy and Mobility services when citizen authentication is needed). Surface those cross-references.

## The four packs at a glance

| Tribe                                       | Foundational stack                                                                                                                                                                            |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **eGov**                                    | eCH (data contracts) · sedex (transport) · I14Y (catalog) · Swiss Federal API Guidelines · AGOV (e-ID)                                                                                        |
| **Energy**                                  | IEC 61850 · OCPP · OCPI · GeoAdmin API · EIC codes (ENTSO-E / Swissgrid) · OBIS · SDat · DLMS/COSEM                                                                                            |
| **Mobility**                                | opentransportdata.swiss (GTFS / NeTEx / SIRI) · SBB Swiss Mobility APIs · Tenix Charge · OCPP / ISO 15118 · OCPI / OICP (Hubject) · OSCP / OpenADR · SDAT-CH / eBIX · GBFS / sharedmobility.ch |
| **Personal CRM / Local-first Desktop**      | Knowledge Graph (entities · relations · observations) · Electron (main / renderer / IPC) · SQLite + FTS5 · local LLM (Transformers.js / Ollama) · `IConnectorPlugin` / `IPluginContext`        |

Many Tribes share components. The packs note overlaps explicitly:

- **OCPP** appears in both Energy and Mobility (charging stations exist in both).
- **OCPI** roaming straddles Energy (utility view) and Mobility (operator view).
- **AGOV** is owned by eGov but consumed by Energy and Mobility services when authenticating Swiss citizens; a Personal CRM slice may consume it for enterprise variants.
- **GeoAdmin API** is geo-foundational and used across all three Softcom Tribes and is the preferred geocoder for Personal CRM slices that need to keep address resolution local-first.
- **SDat / SDAT-CH** is the Swiss energy data exchange standard, used by Energy primarily and by Mobility for charging metering.
- **nLPD log scanner** is owned by eGov but the regex bank applies verbatim to Personal CRM slices serving a Swiss user.

## When a slice spans Tribes

Hand the squad both packs' standards maps and ask which Tribe owns the **no-go preset** for the slice. A slice that publishes GTFS-RT to passengers and ingests OCPP charging metering is Mobility-led, but the Energy no-go preset applies to the charging side. The Frame doc names both Tribes and inherits no-gos from both packs.

## Integration with the rest of the plugin

- **`facts-first-charter`** points at this skill for the concrete preset whenever it mentions "Tribe-specific check".
- **`squad-frame`** asks the Tribe up front and loads the no-go preset from this skill into the Frame doc.
- **`contract-check`** uses the Tribe's standards list to check that the spec mentions the relevant ones (e.g., an Energy slice that touches meters but doesn't mention DLMS/COSEM is a red flag).
- **`facts-first-templates`** uses the Tribe's worked Gherkin and contract-sketch examples as starting points instead of the eGov-default examples.
- **`facts-first-html-renderer`** picks up the Tribe automatically (via the Frame doc's `Tribe:` field) and switches the accent color.

## Adding a new Tribe

If a fifth Tribe emerges (Healthcare? Defense? Finance?), the structure is:

1. Create `references/<new-tribe>/` with the same four files.
2. Add the Tribe to the table in this SKILL.md and to the trigger phrase list.
3. Register the Tribe's accent color in `facts-first-html-renderer/references/design-tokens.md` and add the matching `[data-tribe="<id>"]` rule to `base-template.html`.
4. Update the universal six no-go categories *only if* the new Tribe genuinely surfaces a seventh (rare). The Personal CRM pack added a **portability** slice-specific no-go without changing the six universal categories — follow that pattern.

The pattern is deliberately extensible — the charter is universal, the packs are pluggable.

## What this skill does NOT do

- It does **not** maintain the standards themselves — those are owned by their respective bodies (Bundesamt für Informatik for eCH/sedex/I14Y/AGOV, Swissgrid for EIC, ENTSO-E for energy market codes, Open Charge Alliance for OCPP/OCPI, ISO/IEC for hardware standards, opentransportdata.swiss for transit). When a standard's version moves, update the pack's `standards.md` only.
- It does **not** automate compliance. The checks named in the no-go preset still need to be wired into CI by the squad.
- It does **not** override the universal charter. If a squad disagrees with a no-go category, that conversation happens at the charter level, not the pack level.

## Versioning

`0.2.0` — adds the **Personal CRM / Local-first Desktop** pack (`references/personalflow/`) covering the Knowledge Graph + Electron + local LLM architecture pattern. Bundled with `softcom-facts-first-squad` v0.5.0. Swiss / European standards versions captured as of May 2026; check the source bodies for the latest before quoting a specific revision in a Frame doc. The Personal CRM pack's "standards" are architectural invariants rather than external standards — they version with the host project.

`0.1.0` — initial release with eGov, Energy, and Mobility packs. Bundled with `softcom-facts-first-squad` v0.4.0.
