---
title: 'Story 90.6: Assistants find the same contacts as search'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'd6f23f946d601e3a8bcac0630a48892abb4996b5'
route: 'dispatch'
review_loop_iteration: 0
story_key: '90-6-assistants-find-the-same-contacts-as-search'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-90-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-90-3-find-a-contact-by-name-or-email-with-no-model.md'
final_revision: '41a02540354888db9f467725bd64a59eb896c1f4'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The MCP tool `find-contacts` calls `AgentReadService.searchContacts`, which runs `EntityQueryRepository.searchScored`: a `LIKE '%q%'` over the contact's `name` and `properties` JSON. It never reads `Email` or `Phone` entities, so most email lookups and every formatted phone lookup miss contacts that in-app search finds, and its substring match returns contacts in-app search does not (FR-L23).

**Approach:** `AgentReadService.searchContacts` delegates to the in-app deterministic matcher, `SearchService.searchContacts` (`ContactLookupService`, Stories 90.3/90.4), with `entity_types: ['Contact']` and `agent_scope: scope`, then applies the D2 company rule as today. Every leg of that matcher already pushes the agent scope into SQL. A parity test proves the tool and in-app search return the same contact ids.

## Boundaries & Constraints

**Always:**

- One matcher: the tool's name, phone and email lookups go through `ContactLookupService.searchContacts` only. No semantic or NL fallback.
- Scope (sensitive contacts, attachments of sensitive entities, hidden types, D2 hidden-employer matching) is applied in SQL by the matcher's legs; the D2 output rule (`applyCompanyRule`) still runs on the result. Redaction is unchanged: the response filter omits emails, phones and notes per the assistant's settings. A kind the assistant does not receive (in its redacted fields, or every kind under Summaries Only, or no settings on the call) is never matched: no phone leg when phones are hidden, no email leg when emails are hidden, and every text-leg hit (FTS or its LIKE fallback) is kept only if each query token still matches, as an FTS5 prefix phrase, a value of the contact's name or properties after blinding: hidden kinds' keys removed at every depth, and every value the response filter's D8 detector (`textCarries`) flags for a hidden kind removed, so a hit cannot rest on a value the response omits. Keys and JSON syntax never match. As a second layer, a hidden kind's part of the query (the phone run, `@` tokens) is not sent to the text leg. The handler reads the same settings the response filter applies to that call. (Amended 2026-12-11 on the coordinator's security finding; it replaces "matching on an omitted kind is allowed".)
- A matcher failure throws, so the tool answers its existing error response.
- A blank query (empty or whitespace) is not a lookup: it keeps today's `searchScored` listing, so `{query: '', tag}` still lists tagged contacts.
- The `find-contacts` description and its `query` parameter say phone numbers in any format are searched; the skill's "Choosing the right lookup" names phone numbers too. Generated artefacts (skill, proxy catalog snapshot, catalog snapshot) are regenerated, and no text names a hidden source (89.4 test).

**Never:**

- Change the phone/email matchers, `kg:search:contacts` or any IPC channel. `ContactLookupService.searchContacts` gains only the opt-out options `match_phones` / `match_emails` (default `true`, so in-app search is unchanged). The one repository change: with an `agent_scope`, `ContactPhoneRepository.listContactPhones` also requires the Phone entity in scope (as the email leg does for Email); the unscoped in-app path is unchanged.
- Change the tool's input schema, its `tag`/`company` filters or its response shape.
- Touch `search-graph`, the graph or contacts-list empty states (90.8), or the hidden-source inventory (89.6).

## I/O & Edge-Case Matrix

| Scenario              | Input / State                                                                                    | Expected                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Name, accent/case     | `zoe`                                                                                            | same ids as in-app (`Zoé …`)                                     |
| Email on Email entity | `lefevre@exa`                                                                                    | that contact (today: missed)                                     |
| Phone, any formatting | `+41 (79) 123-45-67`, `0791234567`, `4567`                                                       | same ids as in-app                                               |
| Sensitive contact     | its name, email or phone                                                                         | absent from the tool; present in-app                             |
| Sensitive Email       | visible contact's address on a Sensitive Email entity                                            | absent from the tool                                             |
| Sensitive Phone       | visible contact's number on a Sensitive Phone entity, or a Phone shared with a Sensitive contact | absent from the tool (today's phone leg scopes only the contact) |
| Hidden employer       | `Acme` (Sensitive company)                                                                       | no contact matched through the company keys                      |
| Only imported, no AI  | contacts from CSV/vCard, no semantic service, no model                                           | every lookup works                                               |
| Phones hidden         | assistant redacts `phone`; `0791234567`, `4567`                                                  | no contact                                                       |
| Emails hidden         | assistant redacts `email`; `lefevre@exa`                                                         | no contact; names and phones still match                         |
| Blank query + tag     | `{query: '', tag: 'vip'}`                                                                        | tagged in-scope contacts, as today                               |

</frozen-after-approval>

## Code Map

- `src/services/kg/agentSurface/AgentReadService.ts` -- `searchContacts` (line ~187): delegate to `deps.searchService.searchContacts(query, {entity_types: ['Contact'], limit, agent_scope: scope})`; throw on `!success`; blank query → `searchScored` as today. Add `'searchContacts'` to the `searchService` `Pick`.
- `src/services/kg/SearchServiceFacade.ts` `searchContacts` -- reuse; its `ContactLookupService` legs take `agent_scope` (`FullTextSearchService` scoped + D2 blind match; `ContactEmailRepository` scopes contact and Email; `ContactPhoneRepository` scopes the contact).
- `src/repositories/ContactPhoneRepository.ts` `listContactPhones` -- add `agentScopedEntitySql('p')` under `agent_scope`; a case in `tests/unit/repositories/ContactPhoneRepository.test.ts`.
- `src/core/composition/agentSurface/buildAgentSurfaceServices.ts`, `src/mcp/headlessInit.ts` -- already pass the facade as `searchService`; check typecheck only.
- `src/mcp/plugins/contacts/tools/findContacts.ts` -- unchanged logic; header comment names the matcher.
- `src/mcp/catalog/entries.ts` `FIND_CONTACTS` -- description and `query` describe add phone numbers in any format.
- `src/mcp/skill/SKILL.template.md` -- "Choosing the right lookup" line for `find-contacts`.
- Regenerate: `npm run mcp:skill:gen` (SKILL.md, skillContent.ts), `scripts/generate-mcp-proxy-snapshot.ts` (`src/mcp/proxy/catalogSnapshot.json`), `tests/unit/mcp/catalog/__snapshots__/catalogEntries.test.ts.snap` (`-u`).
- Tests: `tests/unit/services/kg/agentSurface/AgentReadService.test.ts` (existing `searchContacts` case must still pass on the real fixture); new `tests/unit/services/kg/agentSurface/findContactsParity.test.ts` (real SQLite, real facades, the catalog handler); `tests/unit/mcp/plugins/contacts/tools/findContacts.test.ts` if its mocks break.

## Tasks & Acceptance

**Execution:**

- [x] `AgentReadService.ts` -- delegate to the deterministic matcher -- one matcher (AC1).
- [x] `entries.ts` + `SKILL.template.md` + regenerated artefacts -- assistants learn phone lookups work.
- [x] `findContactsParity.test.ts` -- fixture: accented names, Email entities, `properties.email`, Phone entities in several formats (one unparsed), country pinned with `setSystemDefaultCountry`, a Sensitive Phone, a Phone shared with a Sensitive contact, a Sensitive contact with a matching name/email/phone, a Sensitive Email on a visible contact, a hidden employer, only `csv`/`vcard` sources, no semantic service. For each lookup, tool ids = in-app `searchContacts(q, {['Contact','Company'], 50})` Contact ids minus out-of-scope ids, and the out-of-scope set is non-empty where the matrix says so (AC2, AC3).
- [x] `AgentReadService.test.ts` -- blank-query listing and matcher-failure cases.
- [x] `sprint-status.yaml` row + this spec → `done` with the PR.

**Acceptance Criteria:**

- Given `find-contacts`, when an assistant looks up a name, a phone number in any formatting or an email, then it gets the contacts the deterministic matcher returns, with scope, D2 and redaction rules applied.
- Given the fixture graph, when the parity test runs each lookup in-app and through the tool, then the contact ids are equal apart from out-of-scope contacts.
- Given only imported contacts, no hidden source and no model, when an assistant calls the lookups, then they work.

## Implementation Notes

- Checkpoint 1: this build runs as an unattended subagent; the launching brief (Story 90.6) is the approval. Spec is slightly above 1600 tokens; kept whole (single goal).
- No other caller of `AgentReadService.searchContacts` (grep): `ProposalDuplicateMatcher` does not use it, so proposal duplicate flagging is unchanged.
- Built: the parity test fails on the old `searchScored` path (name, email, phone cases) and on the old phone repository (Sensitive Phone, shared Phone cases), so it pins both changes. A blank query keeps today's `searchScored` listing, which already drops contacts whose company keys carry a hidden employer (D2 blind match); the test pins that.
- Imported contacts (CSV via `ContactRelationsOrchestrator`) land as `Email {address}` / `Phone {number, country}` entities through `has_email` / `has_phone`, the shape both legs read; the fixture uses it.

## Spec Change Log

- 2026-12-11, third coordinator security finding on e9fa2c36d: blinding by top-level key missed details under other keys (`notes: "call 079 …"`, nested `contact_info.primary`), and the substring check over `JSON.stringify` let keys and JSON syntax satisfy a token (`email`, `phone`). Amended: the frozen redaction bullet. Built, as layered fail-closed checks: `contactDetailBlind.ts` walks `properties` (and the name) recursively, drops the hidden kinds' keys at every depth and every string/number value that `textCarries` flags (the D8 detector, moved to `src/shared/agentSurface/textDetectors.ts` with `src/mcp/catalog/responseFilter/textDetectors.ts` re-exporting it, so search and redaction share one detector), and matches query tokens as FTS5 `unicode61` prefix phrases over values only. The query cleaning is back as a second layer (phone run never sent to FTS with phones hidden, even alone; `@` tokens dropped with emails hidden). Residual: values below 8 nesting levels are not read (never matched); a digits-only query (a postcode) finds nothing by text when phones are hidden. Per the coordinator, a fourth round is reported, not patched.
- 2026-12-11, second coordinator security finding on b56583ec3: removing the phone run and `@` tokens from the query was a parser differential. The text leg still read emails and phones stored in `properties`, so `alice example.com`, a bare local part, a number in digit groups or after 64 characters of padding still matched. Amended: the frozen redaction bullet. Built: `contacts/contactDetailBlind.ts` (`matchesWithoutHiddenDetails`: every folded query token must be a substring of the folded name or of `properties` without the email keys `/e-?mail/i` or the phone keys `/phone|mobile|(^|_)(tel|fax|sms|whatsapp)(_|$)/i`), applied by `ContactLookupService.searchText` to FTS and LIKE-fallback hits alike. The query is no longer cleaned for hiding (a mixed query still drops its phone run when phones are hidden, which only narrows). Residuals: a value inside a free-text key (notes) or a nested object is still searchable, like D2's R6; the text leg is capped before the post-filter, so a hidden kind can return fewer than `limit` contacts. KEEP: the parity cases for an assistant that sees every kind.
- 2026-12-11, after PR #1196 opened: coordinator security finding. With phones or emails omitted from an assistant's responses, `find-contacts` still matched on them, so a hit revealed that a contact has the supplied value (a search oracle). Amended: the frozen redaction bullet, the `ContactLookupService` "Never" line and two matrix rows. Built: `AgentToolCallContext.contact_lookup` (`{match_phones, match_emails}`, derived by `lookupMatchingFor` in headless `registerCatalog` and the ledger dispatcher from the settings their response filter applies, `AgentResponseFilter.settingsFor`; the plugin never reads the settings, per AD-22's `agent-response-filter.test.ts` boundary), `lookupMatchingFor(settings)`, `match_phones` / `match_emails` on `ContactSearchOptions`. Known-bad state avoided: a redacted kind used as a lookup oracle. KEEP: the parity cases run for an assistant that sees every kind and stay equal to in-app search. Consequence: under the default settings (every kind redacted), assistants find contacts by name only; email and phone lookups need the user to let that assistant receive emails / phones.

## Review Triage Log

Pass 1 (2026-12-11): blind-hunter, edge-case-hunter, verification-gap (no gaps).

| #   | Finding                                                                                        | Verdict | Evidence / route                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Whitespace query takes the blank branch but `searchScored` gets the untrimmed `'   '` (blind)  | low     | Real: `LIKE '%   %'` lists almost nothing. Patched: trimmed value passed, with a test.                                                                                                                              |
| 2   | `acme` matches `vera@acme.com` on the email leg though Acme is a hidden employer (blind, edge) | false   | Pre-existing accepted residual: the old `searchScored` also matched `properties.email` (only company keys are blinded), and `AGENT_COMPANY_PROPERTY_KEYS` documents a company name in any other key as residual R6. |
| 3   | No test for an Email shared with a Sensitive contact (blind)                                   | low     | Code scopes the Email (`agentScopedEntitySql('em')` covers attachments); test gap. Patched: parity case.                                                                                                            |
| 4   | Non-blank matching changed (prefix, no confidence filter), undocumented (blind)                | false   | Documented in Design Notes as the intended change; parity requires it.                                                                                                                                              |
| 5   | `limit` applied before `tag`/`company` filters; `total` is the page count (blind, edge)        | low     | Pre-existing (handler unchanged). Deferred: DW-1140.                                                                                                                                                                |
| 6   | Blank listing drops hidden-employer contacts entirely (blind)                                  | low     | Pre-existing `searchScored` behaviour, kept by the frozen intent. Deferred: DW-1141.                                                                                                                                |
| 7   | Regenerated `skillContent.ts` missing from the patch (blind)                                   | false   | Excluded from the review diff only (one-line generated string); modified in the tree and committed; `skillSync.test.ts` passes.                                                                                     |
| 8   | Descriptions omit the 4-digit phone minimum; "notes" stale (blind)                             | low     | Rejected: assistants send whole numbers; FTS does search `properties` (notes, tags, company). Adding a limit to the text means regenerating three artefacts for a negligible case.                                  |
| 9   | No mixed text+phone query in the parity test; order not compared (blind)                       | low     | Patched: mixed case added. Order is not in the AC (ids equal).                                                                                                                                                      |
| 10  | Negative / fractional `limit` (edge)                                                           | low     | Pre-existing (`z.number()` unbounded, unchanged schema); unlikely; a guard adds a branch. Rejected.                                                                                                                 |
| 11  | Blank path filters `confidence >= 0.1`, matcher does not (edge)                                | low     | Rejected: the matcher path equals in-app, which is the AC; low-confidence contacts are rare.                                                                                                                        |
| 12  | Parity holds only under the cap (Company slots) (edge, claim)                                  | low     | Rejected: Design Notes state it; the tool searches Contact only, so it can only return more contacts than the box at the cap, never other matches.                                                                  |

## Design Notes

Parity is defined on the in-app call the contacts box makes (`Contact` + `Company`, cap 50) restricted to `Contact` rows, under the cap. Above the cap the two can differ only by how many Company hits take FTS slots; the fixture stays under it.

Behaviour change, intended: mid-word substrings (`son` → `Johnson`) no longer match, because in-app search matches word prefixes (FTS5).

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- clean
- `npx vitest run tests/unit/services/kg/agentSurface tests/unit/mcp` -- pass (incl. `hiddenSourceText.test.ts`, skill sync, catalog snapshot)
