# Energy no-go preset

Concrete check for each of the six universal no-go categories, instantiated for Softcom Energy delivery. Copy these into a Frame doc as the starting point — narrow / extend per slice. Energy slices may also need a **safety** no-go (see end).

## 1. Accessibility

**Universal definition:** the interface is usable by the population it serves.

**Energy preset:**

- **Operator dashboards** (grid control, charging supervision) — internal interfaces are exempt from federal accessibility mandates but should still pass keyboard navigation + readable contrast (WCAG 2.1 AA for color + 4.5:1 contrast minimum).
- **Public-facing portals** (citizen consumption portal, EV driver app) — full WCAG 2.1 AA per eCH-0059 when serving Swiss citizens.
- **Check:** axe-core scan in CI; manual keyboard pass once per slice on the critical user journey.

## 2. Privacy / data protection

**Universal definition:** personal data handled per applicable regulation.

**Energy preset:**

- **nLPD / RGPD** — smart-meter consumption data is **personal data** (a single household's load profile reveals occupancy, appliance usage, lifestyle). Apply data-protection rules per the same framework as citizen data.
- **Anonymization / pseudonymization** — when consumption data is exported to research / forecasting pipelines, it must be aggregated to balance-group level or pseudonymized with proven k-anonymity.
- **Check:** log-scanner test that fails on regex match for AVS, full names, addresses, raw consumption time-series at < 15-minute granularity (1-minute or 15-minute data exposes occupancy patterns). Static analysis on export paths: every export of consumption data goes through the anonymization layer.

## 3. Audit trail

**Universal definition:** every state change is recorded and attributable.

**Energy preset:**

- **EIC identity** — every actor in a data exchange (grid operator, supplier, balance group, CPO, eMSP) is identified by its EIC code in the audit record. **All players involved in data exchange must be clearly identified — the EIC is used for this purpose**.
- **OCPP transactions** — every charging session writes start / stop / metering audit entries.
- **SDat market processes** — every supplier change / end-of-contract / dispute event writes an audit record.
- **Operational actions** — every IEC 61850 control command (breaker open / close) is logged with operator identity and timestamp (UTC, ms precision).
- **Check:** Gherkin assertions on every state-changing scenario, asserting the audit record's content. Audit storage append-only, retention per Swiss energy market regulations.

## 4. Domain conformance

**Universal definition:** outputs validate against the relevant standard / schema / protocol.

**Energy preset:**

- **IEC 61850** — SCL config validates against the schema; GOOSE / MMS / SV messages match published Logical Node definitions; data model validation in CI for any custom Logical Node.
- **OCPP** — every message validates against the OCPP JSON Schema for the version in use (1.6 or 2.0.1); state machine asserted per spec.
- **OCPI** — roaming endpoints validate against OCPI 2.2.1 schemas; CDR (Charge Detail Record) format conforms.
- **OBIS codes** — every metering value carries an OBIS code from the standardized registry; codes are not reinvented.
- **SDat** — market-process messages validate against the SDat XSDs.
- **DLMS/COSEM** — meter integrations use a published profile (IEC 62056-7); custom objects are catalogued.
- **EIC** — every market participant referenced in an outgoing message has a valid EIC (16-character alphanumeric with checksum).
- **Check:** schema validators in CI for every named standard above; OCPP state-machine assertion as a property test; EIC checksum validation on every record at the boundary.

## 5. Performance / SLO

**Universal definition:** the system meets the SLOs that matter to its users.

**Energy preset:**

- **IEC 61850 GOOSE** — multicast transmission ≤ 4 ms (hard real-time for substation protection). Tested with timestamp diffs in lab + production telemetry.
- **OCPP message round-trip** — heartbeats < 5 s, start/stop transaction < 30 s, smart-charging adjustments < 60 s.
- **SDat batch jobs** — daily clearing batch completes within the SDat-defined window (typically overnight).
- **Operator dashboards** — p95 < 2s, real-time chart updates < 1s after data arrival.
- **Check:** end-to-end latency probes in CI / staging; production telemetry with budget gates; alerts when budgets are breached.

## 6. Backward compatibility

**Universal definition:** published contracts evolve safely.

**Energy preset:**

- **OCPP version negotiation** — the CMS supports concurrent OCPP 1.6 and 2.0.1 sessions; protocol selected per charger capability.
- **OCPI versioning** — OCPI's built-in versions endpoint negotiated per partner.
- **SDat schema versioning** — partner-by-partner; the slice maintains a compatibility matrix tracked in I14Y or an equivalent catalog.
- **Meter firmware compatibility** — DLMS/COSEM objects available depend on meter model + firmware; the slice's data layer abstracts these into a stable internal model.
- **Check:** contract diff vs. previously published version per protocol; build fails on non-additive change without a paired version bump or feature flag.

## Slice-specific no-gos to consider adding

- **Safety** _(operational systems only)_ — for slices that can cause physical action (breaker control, generator dispatch), a hardware-in-the-loop (HIL) safety gate is mandatory before production. No "soft launch" of safety-critical control.
- **Time synchronization** — all distributed elements use NTP / PTP-grade time sync; clock drift > 100 ms fails a Gherkin scenario.
- **MID metrology** — when billing is derived from a measurement, the measuring chain conforms to the Measuring Instruments Directive (calibrated meters, sealed firmware, signed CDRs).
- **Cybersecurity** _(OT systems)_ — IEC 62443 controls applied at the substation / charging-network boundary.
- **AGOV** — when a citizen-facing slice authenticates (e.g., consumption portal), AGOV at the appropriate assurance level is used (cross-Tribe reference, see eGov pack).
