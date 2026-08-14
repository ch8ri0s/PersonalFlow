# Gherkin example — Personal CRM / Local-first Desktop sector
#
# Slice: A user captures a contact from a LinkedIn profile page via the
# PersonalFLOW Chrome extension. The extension calls the local HTTP API
# (chrome-extension:// origin only, X-PF-Token session token). The
# backend extracts entity data, checks for duplicates against the local
# Knowledge Graph, and either creates a new "person" entity (+ optional
# "company" entity + "works_at" relation) or surfaces a merge candidate.
# An undo window is offered. Nothing leaves the device.
#
# Touches: Chrome extension, local HTTP API, session auth, IPC (kg:linkedin:capture),
# Knowledge Graph (entity:create, relation:create, observation:add),
# duplicate detection (SearchServiceFacade.findDuplicates), soft-delete
# semantics, local embeddings (Xenova/all-MiniLM-L6-v2), audit trail
# (immutable observations), i18n.

Feature: Capture a LinkedIn contact into the local Knowledge Graph
  As Lena, a PersonalFLOW user browsing LinkedIn,
  I want to capture a profile into my personal CRM with one click
  So that the contact lands in my Knowledge Graph with company + role
  attached, duplicates surface as merge candidates, and the data never
  leaves my device.

  Background:
    Given the PersonalFLOW desktop app is running
    And the LinkedIn Chrome extension is installed and enabled
    And the user has authenticated against the local HTTP API and holds
      a valid X-PF-Token session token
    And the local Knowledge Graph contains 1,247 entities and 4,612 relations
    And the active KG schema is migration head "0032"
    And no cloud LLM provider is configured (local-only mode)

  # ── Happy path: new contact, new company, single relation ─────────────
  Scenario: A previously-unknown profile is captured into a fresh entity graph
    Given Lena is viewing the LinkedIn profile of "Sara Müller, Product Lead at Helvetia AI"
    And the local Knowledge Graph contains no entity with linkedin_url
      "https://www.linkedin.com/in/sara-mueller-pl/"
    When she clicks the PersonalFLOW capture button in the extension
    And the extension POSTs to "/api/linkedin/capture" with the X-PF-Token header
    Then the local HTTP API accepts the request from a "chrome-extension://" origin only
    And the IPC channel "kg:linkedin:capture" is invoked with the payload
      transformed from snake_case (wire) to the service signature
    And a new entity of type "person" is created with name "Sara Müller"
    And a new entity of type "company" is created with name "Helvetia AI"
    And a new relation of type "works_at" is created from the person to the company
    And an observation "linkedin_url" is attached to the person entity
    And an observation "role" with value "Product Lead" is attached to the relation
    And the embedding for the person entity is computed locally via Xenova/all-MiniLM-L6-v2
    And the IPC handler returns a ServiceResult with shape { ok: true, data: { entityId, …} }
    And the renderer receives the response in camelCase
    And a toast in the user's configured locale offers a 15-second undo
    And no outbound HTTP call is made to any non-localhost host

  # ── Duplicate detection: merge candidate surfaces ─────────────────────
  Scenario: A profile matches an existing person by linkedin_url
    Given an entity of type "person" already exists with linkedin_url
      "https://www.linkedin.com/in/sara-mueller-pl/" and name "S. Mueller"
    When Lena captures the LinkedIn profile of "Sara Müller, Product Lead at Helvetia AI"
    Then no second "person" entity is created
    And the IPC channel returns a ServiceResult with shape
      { ok: true, data: { duplicate: true, candidateId, score } }
    And the renderer surfaces a "merge candidate" dialog with both names
    And the dialog includes a DialogDescription element (sr-only when visually hidden)
    And the dialog is reachable by keyboard only and traps focus
    And no observation is mutated until the user confirms the merge

  # ── Merge action: history is preserved ────────────────────────────────
  Scenario: Lena merges the new capture with the existing entity
    Given a merge candidate dialog is open for entity "person:42" and
      a freshly captured "person" with id "person:1248"
    When Lena confirms the merge with "person:42" as the survivor
    Then a row is appended to merge_history with
      survivor_id="person:42", merged_ids=["person:1248"], reason="user_merge"
    And entity "person:1248" is soft-deleted (is_current=0, valid_to=now)
    And no observation is ever updated in place — every change writes a new row
    And the linkedin_url observation is re-attached to the surviving entity
    And the embedding for "person:42" is recomputed once
    And a new immutable observation records the merge action with source "user"

  # ── No-go: privacy — nothing leaves the device ────────────────────────
  Scenario: Capturing a contact makes zero non-local network calls
    Given no integrations beyond LinkedIn capture are enabled
    And no cloud LLM provider is configured
    When Lena captures a LinkedIn profile end-to-end
    Then the network probe records zero outbound HTTP requests to non-localhost hosts
    And zero outbound DNS queries to non-localhost hosts during the capture
    And the embedding model runs in-process and is not downloaded mid-session

  # ── No-go: privacy — no PII in logs ───────────────────────────────────
  Scenario: Capture is logged without exposing PII
    Given Lena captures a LinkedIn profile
    When the application emits its capture-flow logs
    Then the log lines contain no full names
    And the log lines contain no email addresses
    And the log lines contain no phone numbers
    And the log lines contain no LinkedIn URLs
    And the log lines reference entities by id only

  # ── No-go: audit — every change is reconstructable ────────────────────
  Scenario: The history of a captured contact is fully reconstructable
    Given an entity has gone through capture, merge, two role updates, and a soft-delete
    When the audit history is queried for that entity
    Then every state transition is materialised as an observation row
    And no observation row was ever updated in place
    And the chain of (valid_from, valid_to) ranges has no gaps and no overlaps
    And every change names a source — either "user" or "plugin:linkedin"

  # ── No-go: domain conformance — KG + IPC schema validity ──────────────
  Scenario: A capture cannot create entities outside the published type registry
    Given the entity-type registry is at version "0032"
    When the capture flow attempts to create an entity of type "skill"
      that is not in the registry
    Then the EntityServiceFacade returns a ServiceResult with
      { ok: false, error: { code: "ENTITY_TYPE_UNKNOWN" } }
    And no row is written to the entities table
    And the renderer surfaces a localized error message via useTranslation()
    And the IPC payload validates against its Zod schema in both directions

  # ── No-go: domain conformance — naming convention boundary ────────────
  Scenario: snake_case ↔ camelCase round-trips losslessly
    Given a capture response payload `{ entity_id, first_name, linkedin_url }`
    When the transformer maps it to the renderer shape
    Then the renderer receives `{ entityId, firstName, linkedinUrl }`
    And mapping the renderer shape back to wire shape yields the original payload exactly
    And no field is lost, renamed, or coerced silently

  # ── No-go: performance / SLO ──────────────────────────────────────────
  Scenario: Capture stays within budget on a 50k-entity graph
    Given the Knowledge Graph contains 50,000 entities and 200,000 relations
    When Lena captures a new LinkedIn profile (no duplicate match)
    Then the end-to-end capture (extension → IPC → KG insert → embedding → response) completes within 1.5 seconds at p95
    And the duplicate check completes within 300 ms at p95
    And the embedding computation completes within 100 ms at p95
    And the renderer's first-paint reaction to the new toast is under 100 ms

  # ── No-go: backward compatibility — IPC channel evolution ─────────────
  Scenario: An older renderer build can still talk to a newer main process
    Given the main process is on plugin version "0.5.0" with the optional
      "company_size" field added to the capture response
    And the renderer is on the previous build that does not consume "company_size"
    When Lena captures a profile
    Then the response succeeds and is consumed without error
    And the unknown extra field is ignored at the renderer's Zod schema layer

  # ── No-go: accessibility — capture dialog meets WCAG AA ───────────────
  Scenario: The capture confirmation dialog has no WCAG AA violations
    Given Lena triggers a capture that surfaces a merge-candidate dialog
    When axe-core scans the rendered dialog in all configured locales
    Then no violations of impact "serious" or "critical" are reported
    And the dialog is reachable and operable by keyboard only
    And the dialog includes a DialogDescription (sr-only or visible)
    And every icon-only button carries an aria-label

  # ── No-go: portability — exported capture re-imports losslessly ──────
  Scenario: A captured contact survives an export/import round-trip
    Given a contact has been captured and a relation created
    When Lena exports the Knowledge Graph to JSON
    And imports the JSON into a fresh PersonalFLOW install
    Then the entity, the company, the relation, and every observation are
      present in the new install with semantic equality
    And the merge history (if any) is preserved
    And no field is silently dropped during round-trip
