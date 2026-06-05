# Gherkin scenarios — Inferred Co-Attendance Connections (slice 1)
#
# Facts-First beat 2. Each scenario lifts a verifiable claim from the Frame
# doc (docs/05-implementation/2026-06-02-inferred-co-attendance/frame.md) and
# the contract sketch (contract-sketch.md) into executable form.
#
# Tribe: PersonalFLOW (Personal CRM / local-first Electron desktop).
# Boundary under test: renderer graph layer <-> main-process
# RelationshipInferenceService via typed IPC (kg:relation:inferConnections,
# kg:relation:promoteInferred, kg:relation:dismissInferred). Wire = snake_case;
# the renderer transformer converts to camelCase.
#
# Rules honored here:
#   - Concrete Given data — real contact/meeting names, no "a user".
#   - One When per scenario.
#   - Then asserts observable behavior, not implementation.
#   - Happy + error + edge per facet, plus the six no-go assertions the Frame names.

# ============================================================================
# Feature 1 — See inferred co-attendance connections on contact open  (READ)
# ============================================================================
Feature: A PersonalFLOW user sees inferred co-attendance edges when opening a contact
  As Olivier, a PersonalFLOW user reviewing my network,
  I want to see dashed edges to people I have shared meetings with,
  So that I discover real-world connections I never recorded explicitly.

  Background:
    Given the "experimental.inferredConnections" flag is ON
    And the contact "Mara Keller" (id "c-mara") exists and is current
    And the contact "Tomas Frei" (id "c-tomas") exists and is current
    And the contact "Lena Vogt" (id "c-lena") exists and is current
    And a meeting "Q3 Planning" on "2026-03-04" had 4 invited attendees including "Mara Keller" and "Tomas Frei"
    And a meeting "Roadmap Sync" on "2026-05-20" had 6 invited attendees including "Mara Keller" and "Tomas Frei"
    And "Mara Keller" and "Tomas Frei" have no explicit relation between them

  # ── Happy path ──────────────────────────────────────────────────────────
  Scenario: A shared-meeting pair surfaces as a co-attendance edge
    Given Olivier opens the contact "Mara Keller"
    When the graph requests inferred connections for "c-mara"
    Then the result contains a connection from "c-mara" to "c-tomas"
    And its signal_type is "co_attendance"
    And its confidence is between 0 and 1
    And its evidence names 2 shared meetings and the most recent one "Roadmap Sync"
    And the edge is rendered dashed and labelled inferred

  # ── Edge case: meeting too large is ignored ─────────────────────────────
  Scenario: A meeting larger than the size cap contributes nothing
    Given a meeting "All-Hands" on "2026-04-10" had 40 invited attendees including "Mara Keller" and "Lena Vogt"
    And "All-Hands" is the only meeting "Mara Keller" and "Lena Vogt" share
    When the graph requests inferred connections for "c-mara"
    Then the result contains no connection from "c-mara" to "c-lena"

  # ── Edge case: already-related pairs are excluded ───────────────────────
  Scenario: A pair with an existing explicit relation is never inferred
    Given an explicit "works_at"-derived colleague relation exists between "Mara Keller" and "Tomas Frei"
    When the graph requests inferred connections for "c-mara"
    Then the result contains no connection from "c-mara" to "c-tomas"

  # ── Edge case: organizer + recurring boosts are flagged ─────────────────
  Scenario: Organizer and recurring shared meetings are marked in the breakdown
    Given "Roadmap Sync" was organized by "Mara Keller"
    And "Roadmap Sync" is part of a recurring weekly series
    When the graph requests inferred connections for "c-mara"
    Then the connection to "c-tomas" has breakdown.co_attendance.organizer_link true
    And the connection to "c-tomas" has breakdown.co_attendance.recurring_link true

  # ── Error path: unknown contact ─────────────────────────────────────────
  Scenario: Requesting connections for a non-existent contact is rejected
    When the graph requests inferred connections for "c-ghost"
    Then the ServiceResult fails with code "NOT_FOUND"
    And no inferred edges are rendered

  # ── Error path: out-of-range option ─────────────────────────────────────
  Scenario: An invalid option value is rejected by Zod at the handler
    When the graph requests inferred connections for "c-mara" with floor 1.8
    Then the ServiceResult fails with code "INVALID_INPUT"

  # ── Edge case: flag off → feature absent ────────────────────────────────
  Scenario: With the flag off the channel is unavailable and no inferred edges appear
    Given the "experimental.inferredConnections" flag is OFF
    When Olivier opens the contact "Mara Keller"
    Then the "kg:relation:inferConnections" channel is not registered
    And the GraphData payload for "c-mara" is byte-identical to the pre-feature shape

# ============================================================================
# Feature 2 — Confirm an inferred connection                       (PROMOTE)
# ============================================================================
Feature: A PersonalFLOW user confirms an inferred co-attendance connection
  As Olivier,
  I want to confirm an inferred edge,
  So that it becomes a real, exportable relationship in my knowledge graph.

  Background:
    Given the "experimental.inferredConnections" flag is ON
    And an inferred co_attendance connection exists between "c-mara" and "c-tomas" with confidence 0.62

  # ── Happy path ──────────────────────────────────────────────────────────
  Scenario: Confirming creates a real met_at relation and audits it
    When Olivier confirms the inferred connection between "c-mara" and "c-tomas"
    Then a relation of type "met_at" is created between "c-mara" and "c-tomas"
    And the relation has source "inferred" and is_current true
    And an audit record is written with action "relationship_inference.confirmed" and source user
    And no in-place observation update and no DELETE on entities or relations occurred

  # ── Edge case: idempotent re-confirm ────────────────────────────────────
  Scenario: Confirming the same pair twice reuses the relation
    Given the inferred connection between "c-mara" and "c-tomas" was already confirmed
    When Olivier confirms the inferred connection between "c-mara" and "c-tomas" again
    Then the existing met_at relation id is returned with already_existed true
    And no duplicate met_at relation is created
    And no second "relationship_inference.confirmed" audit record is written

  # ── Edge case: canonical-pair ordering ──────────────────────────────────
  Scenario: Confirming from either direction targets the same canonical pair
    When Olivier confirms the inferred connection passing "c-tomas" then "c-mara"
    Then the created relation uses canonical from min(c-mara,c-tomas) to max(c-mara,c-tomas)
    And confirming the reverse direction returns already_existed true

  # ── Error path: missing service wiring ──────────────────────────────────
  Scenario: Promote fails cleanly when the audit service is unavailable
    Given the audit service is not wired
    When Olivier confirms the inferred connection between "c-mara" and "c-tomas"
    Then the ServiceResult fails with code "SERVICE_UNAVAILABLE"
    And no met_at relation is created

# ============================================================================
# Feature 3 — Dismiss an inferred connection                       (DISMISS)
# ============================================================================
Feature: A PersonalFLOW user dismisses an inferred co-attendance connection
  As Olivier,
  I want to dismiss an inferred edge I do not care about,
  So that it stops reappearing on this contact.

  Background:
    Given the "experimental.inferredConnections" flag is ON
    And an inferred co_attendance connection exists between "c-mara" and "c-lena"

  # ── Happy path ──────────────────────────────────────────────────────────
  Scenario: Dismissing suppresses the connection and audits it
    When Olivier dismisses the inferred connection between "c-mara" and "c-lena"
    Then an AISuggestion row is written with status "dismissed" for the canonical pair and signal "co_attendance"
    And an audit record is written with action "relationship_inference.dismissed" and source user
    When the graph re-requests inferred connections for "c-mara"
    Then the result contains no connection from "c-mara" to "c-lena"

  # ── Edge case: idempotent re-dismiss ────────────────────────────────────
  Scenario: Dismissing the same pair twice is a no-op
    Given the inferred connection between "c-mara" and "c-lena" was already dismissed
    When Olivier dismisses the inferred connection between "c-mara" and "c-lena" again
    Then exactly one dismissed AISuggestion row exists for that canonical pair
    And no second "relationship_inference.dismissed" audit record is written

# ============================================================================
# Feature 4 — No-go guarantees (the Frame's named checks, as scenarios)
# ============================================================================
Feature: Inferred connections honor PersonalFLOW's slice no-gos
  As the PersonalFLOW maintainer,
  I want the cross-cutting guarantees enforced by executable checks,
  So that no-go violations fail CI rather than ship silently.

  # ── No-go: privacy / local-first (design F3) ────────────────────────────
  Scenario: No PII or meeting titles reach the logs
    Given the "experimental.inferredConnections" flag is ON
    When inferred connections are computed and promoted for "c-mara"
    Then the application log contains no contact full name
    And the application log contains no email or phone
    And the application log contains no meeting title
    And zero outbound HTTP requests are made during inference

  # ── No-go: accessibility (design F2) ────────────────────────────────────
  Scenario: The inferred-edge actions are keyboard and screen-reader accessible
    Given Olivier opens a contact with at least one inferred edge
    When axe-core scans the rendered graph and its context menu
    Then no violations of impact "serious" or "critical" are reported
    And the Confirm, Dismiss and Why actions are reachable by keyboard
    And the evidence text is exposed to the accessibility tree, not tooltip-only
    And every new string resolves through useTranslation with no hardcoded text

  # ── No-go: audit trail (design F1) ──────────────────────────────────────
  Scenario: Promote and dismiss are attributable and append-only
    Given Olivier confirms one inferred connection and dismisses another
    When the audit log is read back
    Then it holds one "relationship_inference.confirmed" and one "relationship_inference.dismissed" record
    And each record carries from id, to id, signal_type and timestamp with no PII
    And no audit record was overwritten or hard-deleted

  # ── No-go: domain conformance (KG contract) ─────────────────────────────
  Scenario: The inferred-connection payload round-trips through the transformer
    Given a raw snake_case InferredConnection from the handler
    When it is transformed to camelCase and back
    Then the round-trip is lossless
    And the promoted relation type "met_at" is present in the relation-type registry

  # ── No-go: performance / SLO (design F4) ────────────────────────────────
  Scenario: Inference stays within budget and does not regress contact-load
    Given the 50k-entity fixture and a focal contact with 200 meetings and 500 distinct co-attendees
    When inferConnections runs 100 times measured at the handler boundary
    Then the p95 duration is below 150 ms
    And the base contact-load read p95 stays below 50 ms

  # ── No-go: backward compatibility (design F5) ───────────────────────────
  Scenario: With the flag off the contract is byte-identical to the previous tag
    Given the "experimental.inferredConnections" flag is OFF
    When the GraphData contract is diffed against the previous release tag
    Then there is zero shape difference
    And the new IPC channels are not registered

  # ── No-go: portability (local-first slice-specific) ─────────────────────
  Scenario: A promoted inferred relation survives export and import
    Given Olivier confirmed an inferred connection between "c-mara" and "c-tomas"
    When the knowledge graph is exported and re-imported
    Then the met_at relation between "c-mara" and "c-tomas" is present with semantic equality
    And no ephemeral inferred edge was exported
