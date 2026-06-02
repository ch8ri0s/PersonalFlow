# Gherkin example — Energy sector
#
# Slice: A roaming EV driver authorizes a charging session at a Swiss
# public charger. The session is metered (DLMS/COSEM, OBIS codes),
# billed cross-network via OCPI to the driver's home eMSP, and
# settled with the responsible balance group identified by EIC.
#
# Touches: OCPP 2.0.1 (station ↔ CMS), OCPI 2.2.1 (CPO ↔ eMSP),
# DLMS/COSEM + OBIS (metering), EIC (market identification),
# SDat (settlement).

Feature: Roaming EV driver authorizes and pays for a public charging session
  As Marco, a Hubject-roaming EV driver visiting Lausanne,
  I want to authorize a charge at a public Softcom-CPO charger using my home eMSP card
  So that I can charge cross-network and be billed by my home provider.

  Background:
    Given the CPO "Softcom-CPO-VD" is identified by EIC "33XSOFTCOMCPO-CH-X" registered with Swissgrid
    And the eMSP "Marco-Provider-DE" is identified by EIC "13XMARCOMSP--DE-X"
    And the CPO and the eMSP are connected via the Hubject (OICP) roaming hub mapped to OCPI 2.2.1
    And the charger "CP-1042" at "Place de l'Europe, Lausanne" runs OCPP 2.0.1
    And the charger is configured with smart-charging profile "load_balance"

  # ── Happy path: OCPI authorization → OCPP session → OCPI CDR ─────────
  Scenario: Marco authorizes a session via OCPI and is correctly billed
    Given Marco presents his eMSP RFID token at "CP-1042"
    When the CPO requests authorization from the eMSP via OCPI
    Then the eMSP returns "ALLOWED" with the token's authorization context
    And the CPO instructs the charger to start the session via OCPP 2.0.1 "RequestStartTransaction"
    And the charger acknowledges with "Accepted"
    And metering values are sampled at 1-minute intervals using OBIS code "1-1:1.8.0*255" (active energy import)
    When Marco unplugs the cable
    Then the charger sends "TransactionEvent" with reason "EVDisconnected"
    And the CPO generates an OCPI CDR (Charge Detail Record)
    And the CDR is sent to the eMSP within 60 seconds of session end
    And the CDR references the OBIS-coded total energy delivered
    And an audit record is written with action "session.completed" and actor "EIC:33XSOFTCOMCPO-CH-X"

  # ── Error: eMSP refuses authorization ────────────────────────────────
  Scenario: The eMSP returns ALLOWED=false for an expired token
    Given Marco's eMSP token is past its expiry date
    When the CPO requests authorization via OCPI
    Then the eMSP returns "ALLOWED" = false with reason "EXPIRED"
    And the charger displays a localized message to Marco
    And no OCPP "RequestStartTransaction" is sent
    And an audit record is written with action "session.refused" and reason "EXPIRED"

  # ── Edge case: connection to eMSP unavailable during session ─────────
  Scenario: The session is in progress when OCPI link to eMSP drops
    Given a charging session is in progress for token "<encrypted-id>"
    And the OCPI link to the eMSP becomes unavailable
    When the session ends
    Then the CDR is queued with retry policy "exponential backoff, max 7 days"
    And Marco sees the energy delivered on the charger display
    And the CDR is dispatched once the link recovers
    And the dispatch confirmation includes the OCPI request_id matching the queued CDR

  # ── No-go: privacy — no PII in logs, no high-resolution load profile leak
  Scenario: Logs and exports respect privacy rules for consumption data
    Given a charging session is in progress
    When the system logs and exports the session telemetry
    Then no full driver name appears in any log
    And no raw 1-minute consumption time-series is exported below balance-group aggregation
    And the exported CDR contains only OBIS-coded totals + session timestamps

  # ── No-go: domain conformance — OCPP + OCPI + DLMS/COSEM + EIC ───────
  Scenario: All exchanged messages validate against their respective schemas
    Given a complete session has occurred
    When the CI suite validates the captured messages
    Then every OCPP message validates against the OCPP 2.0.1 JSON Schema
    And the OCPI CDR validates against the OCPI 2.2.1 schema
    And metering values carry valid OBIS codes
    And every EIC in the messages passes the EIC 16-character checksum validation

  # ── No-go: SLO — OCPP message round-trip + OCPI CDR delivery ─────────
  Scenario: OCPP control commands and OCPI CDR delivery meet budgets
    Given the system is operating nominally
    When 100 sequential sessions occur
    Then OCPP "RequestStartTransaction" round-trip p95 < 30 seconds
    And OCPI CDR delivery to eMSP p95 < 60 seconds after session end
    And no message is dropped

  # ── No-go: audit — EIC identification on every exchange ──────────────
  Scenario: Every cross-party exchange is audit-attributable by EIC
    Given a session has completed
    When the audit log is queried for that session
    Then every record names the CPO EIC and the eMSP EIC
    And the session's responsible balance group EIC is captured for settlement
    And the audit chain reconstructs the full session from authorization to CDR delivery

  # ── No-go: backward compatibility — concurrent OCPP versions ─────────
  Scenario: A legacy charger on OCPP 1.6 coexists with OCPP 2.0.1 chargers
    Given charger "CP-0908" runs OCPP 1.6 JSON
    When charger "CP-0908" sends a "StartTransaction" message
    Then the CMS handles it on the OCPP 1.6 channel
    And the same CMS continues to serve OCPP 2.0.1 chargers concurrently
    And the resulting CDRs are emitted via OCPI 2.2.1 to roaming partners regardless of charger protocol
