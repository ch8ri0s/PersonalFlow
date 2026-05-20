# Beat 2 — Contract

**Time-box:** ½ – 1 day. **Participants:** a pair (typically the slice owner + one peer; QA if available joins for the Gherkin). **Output:** three artifacts committed to the repo.

## Purpose

Negotiate up front the *only* things the squad collectively owns: the boundaries between work. Once these three artifacts are merged to main, parallel work can begin without merge friction.

## The three artifacts

### 1. The schema

Whatever the slice persists or exchanges as data — its canonical shape, with types, constraints, validation rules. Per-Tribe examples:

- **eGov forms (FormAccelerator):** the JSON form schema. Use the `form-accelerator` skill alongside this one.
- **Energy domain models:** IEC 61968 / CIM payloads, meter-reading schemas, time-series ingestion contracts.
- **Mobility data:** GTFS / GTFS-RT feeds, trip / vehicle / stop schemas, partner-exchange contracts.
- **API payloads (any Tribe):** JSON Schema or TypeScript interface.
- **Persistence:** migration file with column types and constraints.
- **Domain events:** the event schema (Avro / JSON Schema / Protobuf).

The schema goes into the repo as code (not a doc). It is enforced by validators.

### 2. The API contract

The interface across which two pieces of code talk. Pick one and commit:

- **HTTP:** OpenAPI 3 YAML / JSON.
- **GraphQL:** the SDL.
- **In-process:** the public TypeScript / Java / C# interface, with explicit input/output types.
- **Async:** the event topic + schema + delivery guarantees.

The API contract goes into the repo as code. It is enforced by contract tests.

### 3. The acceptance scenarios

Gherkin `.feature` files, one per outcome from the Frame doc, with concrete examples. These are not vague intentions — they are specific, executable behavioral assertions.

Use the `gherkin-bdd-tests` skill to write them. Use the `gherkin-scenario.feature` template (in the `facts-first-templates` skill) as a starting point. Each scenario must:

- Cite the user role and the user goal explicitly.
- Provide concrete `Given` data — no placeholders.
- Have a single `When` (the action under test).
- Assert observable behavior in `Then`, not implementation details.
- Cover at least one happy path + one error path + one edge case per outcome.

Acceptance scenarios go into the repo. They are red (failing) at the end of beat 2.

## The "facts-or-delete" gate

For every line in the BMAD PRD or spec-kit plan that survived into this beat, the pair tags it as either:

- `→ fact` — and writes the corresponding scenario / contract test / schema constraint / budget. The fact goes into the repo.
- `→ commentary` — explicitly marked as such. May remain in the doc but is never debated in PR review.

If neither tag applies, the line is **deleted**. This is the moment that prevents spec drift later.

Run the `/contract-check` skill on the plan before leaving beat 2 — it surfaces ungated lines automatically.

## What beat 2 is NOT

- Not internal implementation. Code structure behind the contract is not negotiated.
- Not architecture. ADRs are written on-demand, separately, and only when a decision is non-obvious.
- Not a "spec review meeting." The pair owns the artifacts. They show them to the squad at the end for a 10-minute consent check.

## Exit criteria — green to enter beat 3

Three artifacts are merged to main (yes, merged — they are the contract, others depend on them):

- Schema file committed.
- API contract committed (OpenAPI / SDL / interface).
- Gherkin `.feature` file committed — scenarios are red in CI.
- `/contract-check` reports zero ungated spec lines.
- The squad has done a 10-minute consent review of the three artifacts.

If any artifact is missing, do not start beat 3. The whole point of this beat is that beat 3 onward is parallelizable — if the contract is incomplete, the parallelism breaks.

## Common mistakes

- **Vague Gherkin.** "Given a user, when they do the thing, then it works." Useless. Be concrete: name the actor, the role, the data — e.g., "Given Anna, a canton agent in Vaud, with an active session..." (eGov) / "Given a meter at site SIT-04127 reporting every 15 minutes..." (Energy) / "Given a GTFS-RT feed for line 21 with vehicle V-308 at stop S-44..." (Mobility).
- **Coupling schema to implementation.** The schema describes the data, not how it is stored. Keep DB indices and storage strategy out.
- **Designing the API for the consumer of beat 4.** The API contract should be designed for the *outside* — clients, integrators, the public-sector partner — not for whoever is going to implement it.
- **Skipping the consent review.** 10 minutes saves days.
