---
title: 'Story 95.5: How can I reach someone at this organisation?'
type: 'feature'
created: '2026-12-30'
status: 'done'
baseline_commit: 'dc3500bf706593bc641bfac8d62b51a53340b3e0'
route: 'dispatch'
review_loop_iteration: 0
story_key: '95-5-how-can-i-reach-someone-at-this-organisation'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-95-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-95-4-how-can-i-reach-this-person.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '46e8030aab8d5393ec2e96a53cc3ee4e25da06ec'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 95.4 answers "how can I reach this person?" but not "how can I reach someone at this organisation?". `IntroPathService` takes only a contact target, so a company id silently returns no path.

**Approach:** `IntroPathService` also accepts a company target. Its targets are the company's current employees, and it follows every 95.4 rule unchanged. Employees the user already knows come back as their own list. A "How can I reach someone at {org}?" card on the company page reuses the 95.4 card. It names the person to ask first and the employee each path reaches, lists known employees first as "You already know {name} there", and says so when there are no current employees.

## Boundaries & Constraints

**Always:**

- **Employees:** a company's employees are the live contacts whose `works_at` to it is current, read from the same edge list as 95.4 (`IntroPathRepository.listPathEdges`). Rows from a hidden source or `inferred` therefore never make someone an employee.
- **Targets:** the target set is the unknown employees.
  - A path ends at the first employee it reaches and never passes through the company itself.
  - It never passes through a marked contact or another employee.
  - Length, weights, recency, the stable order, the depth limit of 4, the candidate heap and the single edge read are all 95.4's, unchanged.
- **Known employees:** they never start a path. They are returned as `known_employee_ids`, ordered by `last_interaction_at` (most recent first, empty last), then id.
- **Response:** additive only.
  - `target_kind` is `'contact'` or `'company'`.
  - `known_employee_ids` is empty for a contact.
  - `no_employees` is true when the company has no current employee.
  - Each path already ends with its employee id.
  - A contact target behaves exactly as in 95.4.
- **Card:** it shows the known employees first, each a link, then the paths. Each path reads "Ask {first} first", followed by "to reach {employee}". It searches only on "Find a way". All strings are in en and fr, and the result goes to a polite live region.

- Decisions (user, 2026-12-30):
  - The up-to-5 paths reach different employees: one best path per employee, ranked by 95.4's rules.
  - The card sits on the company's Contacts tab, above the employee list.

**Never:**

- MCP `find-path` (95.6).
- New tables or migrations.
- A second search. The company case is a multi-target run of the same walk.
- Reading `relationship_scores`.

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                           | Expected Output / Behavior                       | Error Handling                                 |
| ----------------- | ------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------- |
| Employee path     | Ana marked; Ana `colleague_of` Ben; Ben current at Acme | path [Ana, Ben]; employee Ben; ask Ana           | N/A                                            |
| Known employee    | Cleo marked and current at Acme                         | `known_employee_ids: [cleo]`; Cleo not an origin | N/A                                            |
| Known + paths     | Cleo known at Acme; Ana marked → Ben at Acme            | known [cleo], then path [Ana, Ben]               | N/A                                            |
| Ended job         | Ben's Acme `works_at` not current                       | Ben is not a target                              | N/A                                            |
| No employees      | Acme has no current `works_at`                          | `no_employees: true`                             | Card says the company has no current employees |
| Not via company   | Dan marked, works at Acme too                           | Dan is known, never Dan → Acme → Ben             | N/A                                            |
| Stops at employee | Ana → Ben (Acme) → Eve (Acme)                           | only [Ana, Ben]                                  | N/A                                            |
| No origins        | nobody marked, Acme has employees                       | `no_origins: true`                               | Offers "Mark people you know"                  |
| Hidden seed       | Acme `works_at` with `source = 'linkedin'`              | that person is not an employee                   | N/A                                            |
| Contact target    | 95.4 inputs                                             | identical 95.4 results                           | N/A                                            |

</frozen-after-approval>

## Code Map

- `src/services/kg/search/IntroPathService.ts` (486 lines, so split if it grows past the 500-line lint limit):
  - generalise `distancesToTarget` to seed every target at distance 0;
  - generalise `walk`'s target test to set membership, and block the company and the other targets as transit;
  - in `findPaths`, branch on the target kind;
  - reuse `CandidateHeap` and `compareIntroPaths`, keeping only the best candidate per employee before slicing;
  - the employees are the company's `employer` steps in `buildIntroGraph`.
- `src/repositories/relation/IntroPathRepository.ts` -- add `entityTypeOf(id)` (one read of a live entity's `type`), so the service can tell a company with no employees from a contact with no path. Add it to its unit test.
- `src/services/kg/SearchService.types.ts` -- `IntroPathsResult` gains `target_kind`, `known_employee_ids` and `no_employees`.
- `src/renderer/src/ipc/operations/contactOperations.ts` -- `IntroPathsResponse` gains the camelCase fields.
- `src/renderer/src/hooks/domain/useAllPaths.ts` -- carry `knownEmployeeIds` (with names resolved through the existing batch read) and `noEmployees`.
- `src/renderer/src/components/ContactDetail/introPaths/` -- `IntroPathCard`/`useIntroPaths` take a target (`{ kind: 'contact' | 'company', id, name }`). Company kind skips `useKnownPersonally`, refreshes with `useRecordChangeRefresh('company', …)`, and adds the known-employee rows, the employee wording and the no-employees state. Keep functions under 100 lines and the file under 500 lines (split a `CompanyIntroPathBody.tsx` if needed).
- `src/renderer/src/components/CompanyDetail/CompanyDetailTabs.tsx` (143 lines) -- mount the card at the top of the Contacts tab (above `CompanyContactsTab`), with `key={company.id}`.
- en/fr `introPaths.company.*` keys; the test i18n catalog already loads `introPaths`.
- Tests: `IntroPathService.test.ts`, `IntroPathRepository.test.ts`, `IntroPathCard.test.tsx` (company states), a `CompanyDetailTabs` mount test, and `tests/integration/intro-paths.integration.test.ts`. That last one covers the company matrix rows on a migrated DB, plus a 10,000-contact company target under 1000 ms.

## Tasks & Acceptance

**Execution:**

- [x] `IntroPathRepository.ts` + test -- `entityTypeOf`.
- [x] `IntroPathService.ts` + tests (every matrix row) -- company targets.
- [x] `SearchService.types.ts`, `contactOperations.ts`, `useAllPaths.ts` + tests -- additive fields.
- [x] `introPaths/*` + tests -- company target, known rows, the no-employees state.
- [x] `CompanyDetailTabs.tsx` + mount test -- the card on the company page.
- [x] `intro-paths.integration.test.ts` -- company rows and the budget.

**Acceptance Criteria:**

- Given a company page with a reachable current employee, when the user clicks "Find a way", then the best path shows "Ask {first} first" and the employee it reaches, each person is a link, and the alternatives can be switched.
- Given a company where the user already knows employees, then they are listed first as "You already know {name} there", each a link.

## Implementation Notes

- Split: the pure parts of the finder (weights, graph, distances, ranking, `CandidateHeap`, `employeesOf`, `byRecency`) moved to the leaf `src/services/kg/search/introPathGraph.ts`; `IntroPathService.ts` keeps the reads and the walk (375 lines) and re-exports the weight constants and `INTRO_CANDIDATE_CAP`.
- Branch: `findPaths` reads `entityTypeOf(target)` once; only `'Company'` takes the company branch, anything else (contact, missing, deleted) runs the 95.4 flow unchanged apart from that one extra read. Every result now carries `target_kind`, `known_employee_ids` and `no_employees`.
- Company flow: employees are the company's adjacency in `buildIntroGraph` (current `works_at` from live contacts, hidden and inferred sources excluded by the one edge read). `blocked` = marked ∪ origins ∪ the company; known employees = employees in `blocked`, targets = the rest. `distancesToTarget` seeds every target at 0; the walk stops at the first target and never steps into a blocked node. `no_origins` is computed from the raw marked set, so a user whose only marks work at the company sees the known rows, not "Mark people you know". `no_employees` wins over `no_origins`.
- One best path per employee is kept as candidates are offered (`BestPerTarget`), then ranked through `CandidateHeap`/`compareIntroPaths`, so a well-connected employee cannot crowd the others out of the 500-candidate cap; the early stop counts distinct employees. For a company `totalPathsFound` is the number of employees reached when the search stopped (it stops once 5 employees are reached at a given length), capped at 500, not every reachable employee. The contact branch keeps the 95.4 heap, all alternatives and its stop rule.
- Recency: one `lastInteractionAt` read covers the reachable origins and the known employees (and is still made for the known employees when no origin is reachable).
- Renderer: `IntroPathCard` takes `target: { kind, id, name }` and dispatches to a contact or company card, so the company card never calls `useKnownPersonally` (rules of hooks). Shared states live in `IntroPathBody.tsx`, wording in `introPathLabels.ts`, company rows in `CompanyIntroPathBody.tsx`. `useAllPaths` resolves the known employees in the same `getBatch` read as the first path.
- The card shows at most 5 known employees plus "and {count} more"; only those 5 (and the first path's ids) go into the `getBatch` read. The live region names the one known employee, or counts them when several.
- Judgment call: when a company has known employees but no path to another employee, the card shows only the known rows (no "No path within 4 introductions" line), since the known employee is already the answer.
- `tests/unit/contracts/ipc/cases/search.cases.ts` call-site line for `useAllPaths.ts` updated (218 → 287).

## Spec Change Log

## Review Triage Log

Iteration 0 — layers: blind-hunter, edge-case-hunter, verification-gap.

| #   | Finding                                                                                                                              | Verdict | Route  | Evidence                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------ | ------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The known-employee list has no cap; ~1,000 ids also push the shared `getBatch` past its 1,000 limit and blank the path names (blind) | medium  | patch  | The user's own employer can easily hold dozens of marked colleagues, so rows pile up above the employee list. Cap at 5 rows plus "and {count} more", and resolve names within the limit. |
| 2   | The live region names only the first known employee (blind, edge)                                                                    | low     | patch  | `companyFound` reads `knownEmployees[0]`. Direct correction: a count-aware en/fr key.                                                                                                    |
| 3   | The company card doesn't refresh after marking someone or adding a relation elsewhere (blind, edge)                                  | low     | reject | Same as 95.4 row 6: marks and relations are edited on other profiles, and the card remounts per company. Ending an employment here announces both endpoints, the company included.       |
| 4   | The step guard can cut company results short (blind)                                                                                 | —       | reject | Already DW-1332.                                                                                                                                                                         |
| 5   | `totalPathsFound` for a company is capped and partial, not "distinct employees reached" (blind, edge)                                | low     | patch  | Direct correction of the `IntroPathsResult` doc comment and the note.                                                                                                                    |
| 6   | `from_entity_id` with a company: `from === to` reads as a contact; marked or origin employees are listed as known (blind, edge)      | low     | reject | No caller passes `from_entity_id` today; 95.6 defines its meaning for MCP.                                                                                                               |
| 7   | The fake store defaults to `'Contact'`, hiding the missing-company case (blind)                                                      | low     | reject | A missing company falls back to the contact flow and finds no path, and its page is not reachable.                                                                                       |
| 8   | Company `noPath`, `error`/Retry and the refresh-keeps-known-rows branch are untested (blind, verification-gap)                       | medium  | patch  | Reverting `showsAnswer` to `showsPaths` fails no test.                                                                                                                                   |
| 9   | `no_employees` beating `no_origins` is not pinned (verification-gap)                                                                 | medium  | patch  | Every no-employees test has someone marked.                                                                                                                                              |
| 10  | The company card's subscription kind is not asserted (verification-gap)                                                              | medium  | patch  | The `subscribe` mock ignores the type, so reverting to `'contact'` passes.                                                                                                               |
| 11  | `introPathGraph.ts` has no direct tests (blind)                                                                                      | low     | reject | Every line runs through the service suite; it is a pure split of tested code.                                                                                                            |
| 12  | Drift: a test named "through the company from an outside origin" can't reach the company; "3,000-employee" seeds ~3,334 (blind)      | low     | patch  | Entering the company needs an employee, who is a target or known, so transit is structural. Rename both titles.                                                                          |
| 13  | Names: `distancesToTarget` takes a set; `IntroPathBody.contactName` gets a company name; two strings differ only by a period (blind) | low     | patch  | Direct renames and one key.                                                                                                                                                              |
| 14  | French "là-bas" reads as a place (blind)                                                                                             | low     | patch  | fr: "Vous connaissez déjà {{name}} chez {{org}}"; en keeps the epic's "there".                                                                                                           |
| 15  | Spec/tracker status and empty logs (blind)                                                                                           | false   | reject | The tracker syncs at step 05; the logs fill during review.                                                                                                                               |

## Verification

**Commands:**

- `npm run typecheck && npm run lint && npm run check:components && npm run check:repo-coverage && npm run validate:i18n` -- expected: all pass
- `npx vitest run tests/integration/intro-paths.integration.test.ts` and the touched unit suites -- expected: pass, company budget under 1 s
