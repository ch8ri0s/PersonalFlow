# Gherkin scenarios — <slice name>
#
# Facts-First template. Each scenario is a verifiable claim from the Frame
# doc, lifted into executable form. Combine with the `gherkin-bdd-tests`
# skill for full QA-compliant scenarios.
#
# Rules (universal across Tribes):
#   - Cite the user role and goal in the Feature description.
#   - Concrete Given data — no placeholders like "a user" or "valid data".
#   - One When per scenario (the action under test).
#   - Then asserts observable behavior, not implementation.
#   - At minimum: one happy path + one error path + one edge case per outcome.
#   - Include explicit no-go assertions appropriate to the slice's Tribe
#     (audit + accessibility + privacy + domain conformance + SLO).
#
# Example below is from an eGov slice. Adapt for Energy or Mobility — the
# shape of the file is identical; only the domain vocabulary changes.
# See the `facts-first-sectors` skill for sector-native examples (eGov, Energy, Mobility).

Feature: Canton agent issues a residence certificate
  As Anna, a canton agent at the registry office in Vaud,
  I want to issue a residence certificate to a citizen
  So that the citizen receives proof of residence in under 90 seconds.

  Background:
    Given Anna is authenticated as "agent@vd.ch" with role "canton_agent"
    And the citizen "Sophie Müller" exists with AVS "756.1234.5678.90"
    And the FormAccelerator residence-certificate schema v2 is active

  # ── Happy path ──────────────────────────────────────────────────────────
  Scenario: Anna issues a residence certificate to a known citizen
    Given Anna opens the issuance form for "Sophie Müller"
    When she submits the request with reason "rental application"
    Then a residence certificate is issued with status "active"
    And the citizen receives a notification within 5 seconds
    And an audit record is written with action "certificate.issued" and actor "agent@vd.ch"
    And the end-to-end duration is below 90 seconds

  # ── Error path ──────────────────────────────────────────────────────────
  Scenario: Anna issues a certificate when the citizen has no AVS on file
    Given the citizen "Yannick Dupont" exists without an AVS number
    When Anna submits the residence-certificate form for "Yannick Dupont"
    Then the request is rejected with error code "AVS_REQUIRED"
    And no certificate is created
    And an audit record is written with action "certificate.rejected" and reason "AVS_REQUIRED"

  # ── Edge case ──────────────────────────────────────────────────────────
  Scenario: Anna re-issues a certificate that was already issued today
    Given a residence certificate was issued to "Sophie Müller" 2 hours ago
    When Anna submits a new request for "Sophie Müller" with reason "lost original"
    Then the existing certificate is reused
    And no duplicate audit record is written for "certificate.issued"
    And an audit record is written with action "certificate.reused"

  # ── No-go: privacy (nLPD) ──────────────────────────────────────────────
  Scenario: No PII appears in application logs
    Given Anna issues a residence certificate to "Sophie Müller"
    When the system logs the request
    Then the application log contains no AVS number
    And the application log contains no citizen full name

  # ── No-go: accessibility (WCAG AA) ─────────────────────────────────────
  Scenario: The issuance form has no WCAG AA violations
    Given Anna opens the residence-certificate issuance form
    When axe-core scans the rendered page
    Then no violations of impact "serious" or "critical" are reported

  # ── No-go: domain conformance (per Tribe) ──────────────────────────────
  # eGov example: eCH-0094. Energy: IEC 61968 / CIM. Mobility: GTFS-RT.
  Scenario: The certificate payload conforms to eCH-0094
    Given a certificate is issued for "Sophie Müller"
    When the payload is validated against the eCH-0094 schema
    Then validation succeeds with zero errors
