# Mobility no-go preset

Concrete check for each of the six universal no-go categories, instantiated for Softcom Mobility delivery. Copy these into a Frame doc as the starting point — narrow / extend per slice.

## 1. Accessibility

**Universal definition:** the interface is usable by the population it serves.

**Mobility preset:**

- **Passenger interfaces** (real-time apps, departure boards, kiosks) — full WCAG 2.1 AA per eCH-0059 when serving Swiss public.
- **Vehicle interior screens** — accessibility for transit information per ISO/TR 22106-3 (or operator-internal standard).
- **Operator dashboards** (dispatch, depot charging supervision) — keyboard navigation + 4.5:1 contrast minimum.
- **Check:** axe-core on web surfaces in CI; mobile accessibility audit per release for native apps; manual screen-reader pass once per slice on the critical user journey.

## 2. Privacy / data protection

**Universal definition:** personal data handled per applicable regulation.

**Mobility preset:**

- **Passenger data (RGPD / nLPD)** — trip history, payment methods, location traces are personal data.
- **Driver / fleet personnel data** — schedules, performance metrics fall under employment-related data-protection rules.
- **Roaming driver data** — RGPD applies to cross-border OCPI exchanges.
- **Payment data** — PCI DSS scope when payment is processed in-house; out-of-scope when delegated to a PSP (preferred).
- **Check:** log-scanner test on regex matches for emails, phone numbers, IBAN, card-pan patterns, geo-locations < 100m for an identifiable user. PCI DSS scope explicitly declared per slice. Data-retention policies enforced by automated purge.

## 3. Audit trail

**Universal definition:** every state change is recorded and attributable.

**Mobility preset:**

- **Dispatch actions** (vehicle assignment, schedule overrides) — operator identity captured per action.
- **Charging sessions** (OCPP start/stop, OCPI authorization, CDR dispatch) — full chain attributable from authorization to settlement.
- **Smart-charging profile applications** — every profile change at a charger logged with the source signal (Tenix Charge planner / OSCP / OpenADR).
- **Financial transactions** — every booking / refund / dispute event.
- **Check:** Gherkin assertions on every state-changing scenario asserting audit record content. Audit storage append-only, retention per Swiss data-retention rules (typically 10 years for financial data, 2-5 years for operational logs).

## 4. Domain conformance

**Universal definition:** outputs validate against the relevant standard / schema / protocol.

**Mobility preset:**

- **GTFS / GTFS-RT** — feeds validate against the official GTFS schema and the protobuf GTFS-RT definition; published on opentransportdata.swiss must pass platform validators.
- **NeTEx** — when used, payloads validate against the European NeTEx XSD profile in scope.
- **SIRI** — real-time messages validate against SIRI XSD; usage subset declared in the slice docs.
- **OCPP 1.6 / 2.0.1** — every message validates against the OCPP JSON Schema; state machine asserted.
- **ISO 15118** — Plug & Charge handshake conforms to the ISO 15118-2 / -20 profile in use.
- **OCPI 2.2.1** — endpoints validate against OCPI schemas; CDR format conforms.
- **GBFS** — when publishing shared-mobility feeds, GBFS v2.3+ validators in CI.
- **SDAT-CH** — settlement messages validate against the SDAT XSDs.
- **SBB API** — partner integration honors the published OpenAPI for `company.sbb.ch/api`.
- **Check:** schema validators in CI for each named standard the slice touches; GTFS-RT freshness check (no stale data > 30 s).

## 5. Performance / SLO

**Universal definition:** the system meets the SLOs that matter to its users.

**Mobility preset:**

- **GTFS-RT freshness** — vehicle positions and trip updates < 30 s old at publication; passenger ETA jitter under 60 s.
- **Real-time charging response** — OCPP control commands round-trip p95 < 30 s; smart-charging adjustments < 60 s.
- **OCPI authorization** — < 3 s end-to-end for roaming auth.
- **CDR delivery** — p95 < 60 s after session end.
- **Passenger journey planning** — search response p95 < 1.5 s.
- **Check:** end-to-end latency probes in CI / staging; production telemetry with budget gates; OpenTransportData platform compliance checks pass.

## 6. Backward compatibility

**Universal definition:** published contracts evolve safely.

**Mobility preset:**

- **GTFS evolution** — additive changes only between releases; breaking changes coordinated with consumers via opentransportdata.swiss communication channels.
- **OCPP version negotiation** — concurrent 1.6 and 2.0.1 supported in the same Tenix Charge instance.
- **OCPI versioning** — OCPI's built-in versions endpoint negotiated per partner.
- **Scheduling-system bridge (Hastus/IVU/Consat)** — internal API versioning; partner-by-partner compatibility matrix.
- **GBFS versioning** — feeds advertise version; consumers handle multiple.
- **Check:** contract diff vs. previously published version per protocol; build fails on non-additive change without paired version bump.

## Slice-specific no-gos to consider adding

- **Multi-modal interoperability** — when the slice integrates transit + charging + bike-sharing, a partner-contract test per integration covers the boundary.
- **Service-disruption fallback** — when a real-time feed (GTFS-RT, SIRI) fails, the slice degrades gracefully to scheduled data and informs the passenger.
- **Geographic accuracy** — when geo-positions are exposed (vehicle locations, stops), bounds-check against GeoAdmin reference data; positions outside the Swiss BBox flagged.
- **Plug & Charge contract** — for fleet operations using ISO 15118 Plug & Charge, the contract certificate provisioning flow exercised end-to-end (vehicle ↔ charger ↔ CMS ↔ OCPI partner).
- **MID metrology** — for slices where billing derives from a measurement, the measuring chain conforms to MID.
- **Tenix Charge ↔ scheduling sync** — when scheduling is the source of truth, the two-way bridge is idempotent and conflict-resolution rules are documented (typically schedule wins).
- **AGOV** — citizen-facing passenger services use AGOV when authentication is needed.
