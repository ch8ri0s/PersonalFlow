# Epic 95 Context: Who knows whom, and who can introduce me

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Let users record how their contacts are related, using one shared list of person-to-person relation types. Each relation shows on both profiles. Users mark the contacts they know personally ("I know them") and can ask how to reach a person, or someone at an organisation. The answer is a ranked set of local intro paths over the user's own graph, naming whom to ask first. Assistants get the same paths from the same service and may propose relations, which the user accepts. Today the app and MCP use different vocabularies, path finding is forked (MCP follows outgoing edges only; the app runs a separate unweighted BFS), paths have no origin in "You", and the existing path UI is not mounted anywhere. This epic closes those gaps without leaking any hidden-source signal. Cloud N+2 introductions between PersonalFLOW users (Epics 19–22) remain out of scope.

## Stories

- Story 95.1: One person-to-person vocabulary
- Story 95.2: Relations on the contact profile
- Story 95.3: "I know them"
- Story 95.4: How can I reach this person?
- Story 95.5: How can I reach someone at this organisation?
- Story 95.6: Assistants find the same intro paths
- Story 95.7: Assistants propose relations

## Requirements & Constraints

- **Ten person types, one list:** knows, colleague_of, classmate_of, neighbor_of, family_of (symmetric); reports_to ↔ manages, mentored_by (inverse wording "mentors"), referred_by ("referred"), introduced_by ("introduced") (directed). The app, import paths and MCP all accept exactly this list. Directed types are worded from the viewing contact's side (for example "reports to Ana" on one profile, "manages Ben" on the other).
- **One row per relation, never two.** Symmetric types are read in both directions. `reports_to(A,B)` and `manages(B,A)` are the same fact. Creating a relation when its reverse or inverse is already current is refused as a duplicate, and the refusal names the existing relation. Users see that relation by name, never an error code.
- Person types are valid only between two Person entities.
- On the profile the user can add a relation, end it (it stays in history under "Past", no confirmation) or delete one entered by mistake (soft delete, confirmed once). A change shows on both profiles at once.
- **"I know them"** is set by the user only. No contact is ever marked automatically, on a fresh install or on upgrade. Marked contacts are the only origins of intro paths.
- **Intro paths:**
  - up to 5 paths, at most 4 introductions long, each starting from a marked contact;
  - only current person relations and current `works_at` links are used, traversed in both directions;
  - ranking: path length first, then the sum of relation-type weights, then the recency of the first hop's last interaction recorded by the user or an assistant;
  - the answer comes within 1 s on a graph of 10,000 contacts.
- **Organisation target:** paths end at any current employee (`works_at` with `properties.is_current`). An employee the user already knows is listed first.
- **Hidden sources:** nothing from a hidden source and no inferred connection may change which paths appear or their order. That excludes Gmail and calendar interactions, `met_at` edges inferred behind the experimental flag, and hidden-only relation types. Relations that came from a hidden source stay listed and editable like any other. The new surfaces are part of the release walkthrough for hidden-source leaks.
- **Assistants:**
  - `find-path` returns the same paths and the same "ask first" person as the app, for a person or an organisation target;
  - `AgentReadScope` and redaction apply: a hidden or sensitive node is never expanded or named;
  - `link-contacts` only proposes, and nothing changes in the graph until the user accepts;
  - assistants cannot end or delete relations: `remove-relation` stays unserved.

## Technical Decisions

- **Closed vocabulary:** `src/shared/relations/personRelationTypes.ts` holds the list, the symmetric set and the inverse map. It is the single source for the IPC Zod schema (`relationSchemas.ts`), the MCP vocabulary (`LINK_RELATION_TYPES`) and the `RelationType` union. New code passes a union member, never a free string. A test fails if any of the three drifts from the module.
- **Schema:** no new tables. One idempotent forward migration renames legacy `colleagues` rows to `colleague_of`, keeping ids, properties and dates. No CHECK constraint is added, because legacy free-string rows of other kinds exist. Validation stays at the IPC and service boundary (`RelationshipValidator`).
- **"I know them" storage:** a `knows` relation from the single existing `User` entity to the contact. It is not listed as a person relation. Assistants read it as `known_personally: true|false`.
- **New IPC:**
  - `kg:relation:end` sets `valid_to` to today and `is_current = 0`;
  - `kg:relation:delete` soft-deletes the relation;
  - both follow the factory-handler ritual, and the renderer calls them through the typed IPC client.
- **Graph change:** every mutation emits through the injected `GraphChangePort` after commit, so renderers receive `kg:change` (lowercase `entityType`). Each service write test asserts the emission with a recording port. Proposals emit `entityType: 'suggestion'`. Do not poll, and do not add direct `broadcastKgChange` calls (a CI ratchet only allows that count to shrink).
- **One path implementation:**
  - `IntroPathService` in main is used by `kg:search:findPath` / `findAllPaths` and by MCP `find-path`, so no second BFS remains;
  - the outgoing-only BFS in `RelationshipNetworkService.findPath` is retired;
  - relation-type weights are a constant table in the service: family, colleague, reports_to and manages are strong; knows, mentored, introduced and referred are medium; classmate, neighbour and a shared employer are weak;
  - path ranking never reads `relationship_scores`, which mixes in email and calendar signal.
- **Assistant writes:** `link-contacts` joins `LEDGER_SERVED_WRITE_TOOLS` and writes an `ai_suggestions` row of kind `new_relation` (`source_context = 'agent:<host_id>'`, with a provenance stamp), never a relation. It stays propose under any grant. Types or endpoints that are invalid are refused before any proposal is written. The `new_relation` applier is the only one for that kind and validates against the shared list. Accepting a duplicate is a reported no-op, and approving an unknown kind still throws.
- **Install artefacts:** the catalog snapshot, Skill text and tool descriptions are regenerated, and the committed-artifact SHA test must pass. They name no hidden source.

## UX & Interaction Patterns

- **Relationships card** (Information tab, below the contact details; `contact.relationships.*`):
  - states: empty ("No relationships yet" + Add), list, collapsed "Past", adding (dialog), duplicate notice;
  - each row shows the type worded from this contact's side, the other contact as a link, and the date added;
  - the picker is a searchable command-style contact picker on deterministic search that excludes the current contact.
- **"I know them" toggle** in the contact header (`contact.knowPersonally.*`). The contacts list gains a "People I know" filter.
- **Intro panels** (`introPaths.*`):
  - entry points: "How can I reach {name}?" on the profile and "How can I reach someone at {org}?" on the organisation page;
  - states: loading, path(s) with "Ask {first} first" plus switching between alternatives, already known, no origin (offers "Mark people you know"), no path; the organisation panel adds "no current employees" and "You already know {name} there";
  - reuse `useAllPaths`, `ConnectionPath` and `AlternatePathSelector`, mounted here for the first time.
- **Relation proposal row** in Suggestions (`suggestions.relation.*`): shows "{A} {type wording} {B}" with the assistant's context. States: pending, accepted, dismissed, and duplicate accepted as a no-op.
- **Accessibility and i18n:**
  - each path step is a link with an accessible name such as "Ask Ana Ruiz first, she knows Ben Ortiz";
  - panels announce their result in a polite live region, and the spinner is decorative;
  - the dialog needs a `DialogDescription`, and the picker and type select are keyboard-reachable and labelled;
  - every string is translated (en, fr);
  - build from existing DESIGN.md components (Card, Select, Badge, Dialog); there are no mockups.

## Cross-Story Dependencies

- Order: 95.1 → 95.2 → 95.3 → 95.4 → {95.5, 95.6}. 95.7 can start after 95.1. Each story is a tracer bullet through UI → typed IPC client → handler → service → repository → SQLite, with tests.
- 95.1's vocabulary, duplicate rule and validator are used by every later story, including the 95.7 applier.
- 95.4's `IntroPathService` and ranking are reused unchanged by 95.5 (organisation targets) and 95.6 (MCP).
- Epic 95 runs in parallel with Epic 94; neither gates the other. It reuses the Epic 03 path-finder components (3.5 / 3.7) rather than rewriting them.
