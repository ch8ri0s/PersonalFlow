# Gherkin example — eGov sector
#
# Slice: A citizen notifies a change of address via a federal service.
# Touches: AGOV (auth), eCH-0011 (person), eCH-0010 (address),
# sedex (transport between administrations), eCH-0058 (audit), I14Y
# (interface registration).
#
# This is the eGov-native worked example. Copy + adapt for your slice.

Feature: Citizen notifies change of address via federal service
  As Sophie, a Swiss citizen registered in Lausanne (VD),
  I want to notify my new address in Yverdon-les-Bains
  So that all cantonal and communal records reflect the change
  without me filing the form multiple times.

  Background:
    Given the federal "Change-of-address" service is published in I14Y
    And the canton "VD" and the commune "Yverdon-les-Bains" are registered receivers
    And the eCH-0011 (person) version "8.1" is the active contract
    And the eCH-0010 (address) version "7.0" is the active contract

  # ── Happy path: AGOV-authenticated citizen submits ────────────────────
  Scenario: Sophie submits a valid change of address authenticated via AGOV
    Given Sophie is authenticated via AGOV at assurance level "high"
    And her current address is "Rue du Lac 12, 1003 Lausanne, VD"
    When she submits a new address "Avenue de Grandson 8, 1400 Yverdon-les-Bains, VD"
    Then the eCH-0011 envelope is generated and validates against the v8.1 schema
    And the eCH-0010 address payload validates against the v7.0 schema
    And a sedex message is dispatched to receiver "VD" with the eCH payload
    And a sedex message is dispatched to receiver "Yverdon-les-Bains"
    And Sophie receives confirmation within 5 seconds
    And an audit record is written with action "address.changed" and actor "agov:sophie.muller@agov.ch"
    And the audit record conforms to eCH-0058

  # ── Error: AGOV assurance level too low for this action ───────────────
  Scenario: Sophie attempts to submit with low-assurance AGOV authentication
    Given Sophie is authenticated via AGOV at assurance level "low"
    When she submits a change of address
    Then the request is rejected with error code "AGOV_ASSURANCE_INSUFFICIENT"
    And no eCH envelope is generated
    And no sedex message is dispatched
    And an audit record is written with action "address.rejected" and reason "AGOV_ASSURANCE_INSUFFICIENT"

  # ── Edge case: receiving canton temporarily unavailable on sedex ──────
  Scenario: The receiving canton's sedex inbox is unavailable
    Given Sophie submits a valid change of address authenticated via AGOV at assurance level "high"
    And canton "VD" sedex endpoint returns a transient error
    When the dispatch is attempted
    Then the message is queued with retry policy "exponential backoff, max 24h"
    And Sophie is informed: "Submission accepted; receiving authority will be notified within 24h"
    And an audit record is written with action "address.queued" and target "VD"

  # ── No-go: privacy (nLPD) — no PII in logs ────────────────────────────
  Scenario: No PII appears in application logs during a successful submission
    Given Sophie submits a valid change of address
    When the system logs the request
    Then the application log contains no AVS number
    And the application log contains no full name
    And the application log contains no postal address

  # ── No-go: accessibility (WCAG AA via eCH-0059) ───────────────────────
  Scenario: The change-of-address form has no WCAG AA violations
    Given Sophie opens the change-of-address form
    When axe-core scans the rendered page (FR / DE / IT variants)
    Then no violations of impact "serious" or "critical" are reported in any locale

  # ── No-go: domain conformance — eCH versions are honored ──────────────
  Scenario: A receiver still on eCH-0011 v7.0 is served the negotiated version
    Given canton "AR" declares in I14Y that it accepts only eCH-0011 v7.0
    When the federal service prepares the sedex message for canton "AR"
    Then the payload uses eCH-0011 v7.0 (not v8.1)
    And the payload validates against eCH-0011 v7.0 schema

  # ── No-go: SLO ────────────────────────────────────────────────────────
  Scenario: End-to-end p95 stays within budget under nominal load
    Given the service is running at nominal load
    When 1000 sequential submissions are issued
    Then the p95 end-to-end latency is below 1500 ms
    And no submission fails for capacity reasons

  # ── No-go: backward compatibility — additive eCH change only ─────────
  Scenario: A new optional field is added to eCH-0011 without breaking v8.1 clients
    Given a v8.2 of eCH-0011 introduces an optional "preferred_language" field
    When a v8.1 client submits a change-of-address payload
    Then the service accepts the payload
    And the missing optional field defaults to null
