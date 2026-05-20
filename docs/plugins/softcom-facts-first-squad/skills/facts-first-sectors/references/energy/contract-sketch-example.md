# Contract sketch — OCPP↔OCPI charging session bridge (Energy)

> Worked example for the Energy Tribe. The slice exposes a bridge that
> receives OCPP messages from chargers, makes OCPI authorization /
> session calls to roaming partners, and emits CDRs.

---

## 1. Boundary

Three contracts come into play:

- **Outside (north):** OCPP 2.0.1 (also OCPP 1.6 legacy) — chargers ↔ this CMS.
- **Outside (east/west):** OCPI 2.2.1 — this CPO ↔ eMSPs (via Hubject OICP bridge when needed).
- **Outside (south):** SDat-CH — settlement messages to balance-group operator.

All three are negotiated up front; the internal bridge code is one engineer's territory.

## 2. EIC identity

This service operates under EIC `33XSOFTCOMCPO-CH-X` (issued by Swissgrid). Every outgoing message carries this code. Every incoming counterparty is identified by its own EIC and the code is verified (16-char checksum).

## 3. OCPP boundary (charger ↔ CMS)

Versions supported: `1.6 JSON`, `2.0.1`. Negotiated per charger via OCPP Boot Notification.

Messages handled:

| Direction        | Message                          | Validates against              |
| ---------------- | -------------------------------- | ------------------------------ |
| charger → CMS    | BootNotification                 | OCPP {1.6\|2.0.1} JSON Schema  |
| charger → CMS    | Heartbeat                        | OCPP schema                    |
| charger → CMS    | Authorize                        | OCPP schema                    |
| charger → CMS    | StartTransaction / TransactionEvent | OCPP schema                 |
| charger → CMS    | MeterValues                      | OCPP schema + OBIS code check  |
| charger → CMS    | StopTransaction / TransactionEvent | OCPP schema                  |
| CMS → charger    | RequestStartTransaction          | OCPP 2.0.1 schema              |
| CMS → charger    | RequestStopTransaction           | OCPP 2.0.1 schema              |
| CMS → charger    | SetChargingProfile (smart)       | OCPP schema                    |

### Smart-charging profiles applied

- `load_balance` — distributes capacity across active sessions.
- `planned` — applies a power schedule from a planning system.
- `cost_optimized` — applies a price-signal-driven schedule (uses OSCP / OpenADR inputs).

### Performance budgets

- p95 message round-trip < 30 s for transaction start / stop.
- Heartbeat tolerance: missed > 3 heartbeats → charger marked offline; OCPI partners notified.

## 4. OCPI boundary (CPO ↔ eMSP)

Version: 2.2.1. Authorization mode: real-time OCPI `Tokens` + `Sessions` + `CDRs`.

Endpoints exposed (per OCPI module structure):

| Module      | Endpoint                           | Purpose                                  |
| ----------- | ---------------------------------- | ---------------------------------------- |
| credentials | `/ocpi/2.2.1/credentials`          | Handshake / version exchange             |
| locations   | `/ocpi/2.2.1/locations`            | Station / EVSE catalog                   |
| sessions    | `/ocpi/2.2.1/sessions`             | Active sessions                          |
| cdrs        | `/ocpi/2.2.1/cdrs`                 | Settled session records (CDRs)           |
| tokens      | `/ocpi/2.2.1/tokens`               | eMSP token authorization (pull mode)     |
| tariffs     | `/ocpi/2.2.1/tariffs`              | CPO tariffs                              |

### Hubject (OICP) bridge

For partners reachable only via Hubject, OICP ↔ OCPI translation happens at the OCPI boundary. The bridge is internal to this service.

### CDR delivery SLO

- p95 < 60 s from session end (OCPP `EVDisconnected`) to OCPI CDR delivered to eMSP.
- Retry policy on failure: exponential backoff, capped at 7 days.

## 5. Metering & OBIS

Every metering value carried in OCPP `MeterValues` and aggregated in the final OCPI CDR uses OBIS codes from the standardized registry:

| OBIS code           | Measurement                                |
| ------------------- | ------------------------------------------ |
| `1-1:1.8.0*255`     | Active energy import (total)               |
| `1-1:2.8.0*255`     | Active energy export (total) — for V2G     |
| `1-1:21.7.0*255`    | Active power import L1                     |
| `1-1:1.5.0*255`     | Demand register                            |

Validation: every OBIS code on every metering value passes the registry check at the boundary.

## 6. SDat settlement (south)

Per session, an SDat settlement message is dispatched once daily to the responsible balance group operator. Identified by the balance group's EIC. Validates against SDat-CH XSDs.

## 7. Audit (per-action)

| Trigger                                          | Audit action                | Required fields                                                                |
| ------------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------ |
| Authorization granted by eMSP                    | `session.authorized`        | EIC CPO, EIC eMSP, charger_id, token_hash                                       |
| OCPP RequestStartTransaction sent                | `session.start_requested`   | EIC CPO, charger_id, smart_profile                                              |
| Session started (TransactionEvent Updated)        | `session.started`           | EIC CPO, charger_id, session_id                                                |
| MeterValues received                             | (sampled, not per-message)  | aggregated to per-session totals                                                |
| Session ended (TransactionEvent Ended)            | `session.ended`             | EIC CPO, charger_id, session_id, energy_total (OBIS-coded), duration            |
| CDR dispatched to eMSP                            | `cdr.dispatched`            | EIC CPO, EIC eMSP, session_id, ocpi_request_id                                  |
| CDR delivery failed permanently                   | `cdr.dispatch_failed`       | EIC CPO, EIC eMSP, session_id, reason, retries                                  |
| SDat settlement dispatched                        | `settlement.dispatched`     | EIC balance group, session_count, total_energy                                  |
| Smart-charging profile applied                    | `charging.profile_applied`  | charger_id, profile_name, signal_source (OSCP / OpenADR / scheduler)            |

## 8. Backward compatibility

- OCPP 1.6 ↔ 2.0.1 concurrent operation: required.
- OCPI 2.2.1 only (drop 2.1.1 at this slice).
- SDat-CH version per partner: negotiated; compatibility matrix kept in the slice docs.

## 9. Open questions for beat 2

- *<e.g. "Real-time OCPI authorization vs. cached tokens — when does the cache invalidate?">*
- *<e.g. "OCSP smart-charging signal source — Swissgrid feed only, or also a private aggregator?">*

---

> *Promote each boundary contract to its own file: OCPP / OCPI / SDat
> conformance suites live in `specs/ocpp/`, `specs/ocpi/`, `specs/sdat/`.*
