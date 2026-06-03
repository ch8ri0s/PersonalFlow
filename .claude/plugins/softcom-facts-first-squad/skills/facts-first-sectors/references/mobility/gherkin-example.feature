# Gherkin example — Mobility sector
#
# Slice: An electric bus fleet plans overnight depot charging.
# Tenix Charge ingests the next day's schedule from IVU, derives
# per-vehicle charging plans, applies OCPP 2.0.1 SetChargingProfile
# to depot chargers (smart-mode `planned`), and respects an OSCP
# capacity envelope from the DSO. Energy delivered is reported to the
# market via SDAT-CH; if a vehicle is reassigned mid-night, the plan
# adjusts in real time.

Feature: Tenix Charge plans overnight charging from the next day's schedule
  As Pierre, the depot manager of an electric bus operator in Geneva,
  I want overnight charging to be planned automatically from tomorrow's vehicle schedule
  So that every bus departs with the energy it needs without exceeding the depot's grid capacity.

  Background:
    Given the depot has 24 chargers running OCPP 2.0.1
    And the IVU scheduling system publishes the next-day vehicle plan at 22:00 local time
    And Tenix Charge has an active two-way API bridge with IVU
    And the DSO publishes a 24h OSCP capacity envelope of 480 kW continuous
    And the depot operates under EIC "33XGENEVE-FLEET-X" registered with Swissgrid

  # ── Happy path: schedule → plan → OCPP profiles → execution ──────────
  Scenario: A nightly plan is computed and applied within budget
    Given the IVU schedule for tomorrow assigns 22 vehicles to morning service
    And each vehicle's required state-of-charge by departure is known
    When Tenix Charge ingests the schedule at 22:00
    Then a per-vehicle charging plan is computed in smart mode "planned"
    And the aggregate plan never exceeds the OSCP capacity envelope at any 15-minute interval
    And OCPP 2.0.1 SetChargingProfile messages are dispatched to the 22 active chargers
    And each charger acknowledges with "Accepted" within 30 seconds
    And an audit record is written with action "charging.plan_applied" and reference to the IVU schedule revision

  # ── Real-time adjustment: vehicle reassignment ───────────────────────
  Scenario: A vehicle is reassigned to an earlier departure mid-night
    Given the nightly plan is in execution at 02:00
    And vehicle "BUS-1408" is currently assigned departure at 07:30
    When IVU publishes an update reassigning "BUS-1408" to 05:45
    Then Tenix Charge ingests the update within 60 seconds via the IVU bridge
    And the plan is recomputed
    And a revised OCPP SetChargingProfile is dispatched to the charger for "BUS-1408"
    And the new aggregate plan still respects the OSCP capacity envelope
    And an audit record is written with action "charging.plan_revised" and reference to both IVU revisions

  # ── Error: schedule conflict cannot be reconciled ────────────────────
  Scenario: Schedule conflict exceeds physical capacity
    Given IVU publishes a schedule requiring 600 kW between 05:00 and 06:00
    And the OSCP capacity envelope at 05:00 is 480 kW
    When Tenix Charge attempts to compute a plan
    Then the conflict is detected before any OCPP message is dispatched
    And an alert is raised to operations with the shortfall and the affected vehicles
    And an audit record is written with action "charging.plan_conflict" and reason "OSCP_CAPACITY_EXCEEDED"
    And no partial / unsafe plan is applied

  # ── No-go: privacy ───────────────────────────────────────────────────
  Scenario: Plan and audit do not expose driver identifying data
    Given a vehicle is associated with a scheduled driver in IVU
    When Tenix Charge ingests the schedule
    Then no driver name or personal identifier is stored in the charging plan
    And the audit log references vehicle and shift, never driver-personal data

  # ── No-go: domain conformance — OCPP + OSCP + SDAT-CH ────────────────
  Scenario: All exchanged messages validate against their schemas
    Given a complete nightly plan has executed
    When the CI suite validates the captured messages
    Then every OCPP message validates against the OCPP 2.0.1 JSON Schema
    And the OSCP capacity envelope was acknowledged per OSCP spec
    And the morning SDAT-CH settlement message validates against the SDAT-CH XSD

  # ── No-go: SLO — schedule ingestion + plan dispatch budgets ──────────
  Scenario: Scheduled plan computation and dispatch stay within budget
    Given the IVU schedule arrives at 22:00
    When Tenix Charge processes it
    Then plan computation completes within 60 seconds
    And all SetChargingProfile messages are acknowledged within 5 minutes
    And the GTFS-RT feed continues to publish vehicle positions for in-service buses with freshness < 30 seconds

  # ── No-go: audit — full attributable chain by EIC + schedule revs ────
  Scenario: Every charging action is reconstructable
    Given a plan has executed overnight
    When the audit log is queried for the depot's EIC and the night's date
    Then every plan computation, every revision, and every OCPP profile dispatch is recorded
    And each record carries the relevant IVU schedule revision
    And the chain can be reconstructed from schedule to delivered energy

  # ── No-go: backward compatibility — OCPP 1.6 charger fallback ────────
  Scenario: A legacy OCPP 1.6 charger participates in the planned mode
    Given 4 chargers in the depot still run OCPP 1.6 JSON
    When the nightly plan executes
    Then Tenix Charge dispatches OCPP 1.6 SetChargingProfile messages to those chargers
    And concurrently dispatches OCPP 2.0.1 profiles to the others
    And the combined fleet receives an effective plan within the budget

  # ── No-go: service-disruption fallback ───────────────────────────────
  Scenario: IVU schedule unavailable at 22:00
    Given the IVU schedule has not arrived by 22:15
    When Tenix Charge runs its evening checkpoint
    Then it falls back to the historical 7-day-rolling average pattern
    And an operations alert is raised
    And every charger receives a conservative "load_balance" profile rather than no plan
    And an audit record is written with action "charging.plan_fallback" and reason "IVU_UNAVAILABLE"
