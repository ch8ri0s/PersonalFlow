# Contract sketch — Tenix Charge ↔ IVU planning bridge (Mobility)

> Worked example for the Mobility Tribe. The slice exposes the two-way
> bridge between Tenix Charge (Softcom-delivered Fleet CMS) and IVU.Suite
> (scheduling system). The slice's customers are depot operators of
> electric public-transit fleets.

---

## 1. Boundary

Three contracts come into play:

- **North:** IVU.Suite API — Tenix Charge consumes the next-day schedule and consumes mid-night updates; pushes back charging readiness signals.
- **South:** OCPP 2.0.1 / 1.6 — chargers ↔ Tenix Charge (covered fully in the Energy contract-sketch example).
- **East:** OSCP — DSO publishes capacity envelope to Tenix Charge; Tenix returns commitments.

Internal Tenix Charge logic (smart-mode `planned` planner) is behind these contracts and not negotiated up front.

## 2. IVU integration

### Endpoints consumed (IVU → Tenix Charge)

| Method | Endpoint                                                | Purpose                                            |
| ------ | -------------------------------------------------------- | -------------------------------------------------- |
| GET    | `/ivu/v1/schedule?date=YYYY-MM-DD&depot=<id>`            | Pull the next-day plan                             |
| GET    | `/ivu/v1/schedule/revisions?since=<iso8601>`             | Poll for revisions                                 |
| POST   | `/tenix/v1/webhooks/ivu-schedule-update` (Tenix-hosted) | IVU push notification on plan changes              |

Authentication: mTLS between Tenix Charge and IVU per partner-specific configuration; documented in the slice's I14Y-style internal partner registry.

### Endpoint published (Tenix Charge → IVU)

| Method | Endpoint                                                | Purpose                                                  |
| ------ | -------------------------------------------------------- | -------------------------------------------------------- |
| POST   | `/ivu/v1/readiness`                                      | Publish per-vehicle expected SoC at departure time       |
| POST   | `/ivu/v1/conflict`                                       | Publish a capacity conflict needing operator resolution  |

### Schedule shape consumed

```ts
type IvuSchedule = {
  depot_id: string;
  date: string;                          // ISO 8601 date
  revision: number;                      // monotonic per (depot, date)
  generated_at: string;                  // ISO 8601 UTC
  vehicles: IvuVehicleAssignment[];
};

type IvuVehicleAssignment = {
  vehicle_id: string;
  shift_id: string;                      // not driver — vehicle's shift
  duties: IvuDuty[];                     // ordered list of trips / events
  required_soc_at_departure: number;     // 0..1
  available_at: string;                  // back at depot, ISO 8601
  must_depart_at: string;                // ISO 8601
};

type IvuDuty = {
  kind: "in_service" | "deadhead" | "layover";
  start: string;                         // ISO 8601
  end: string;                           // ISO 8601
  energy_estimate_kwh: number;
};
```

### Conflict-resolution rule

When IVU publishes a revision that Tenix cannot satisfy within the OSCP capacity envelope, **schedule wins** at the operational level: Tenix publishes the conflict to IVU with the shortfall, and an operator is alerted. Tenix does not silently downsize charging below the safety margin.

## 3. OSCP boundary (DSO → Tenix Charge)

| Method | Endpoint                                                | Purpose                                            |
| ------ | -------------------------------------------------------- | -------------------------------------------------- |
| POST   | `/oscp/v2/forecast`                                      | DSO publishes 24-48h capacity forecast             |
| POST   | `/oscp/v2/update`                                        | Real-time capacity update from DSO                 |
| POST   | `/oscp/v2/commit` (Tenix → DSO)                          | Tenix commits to a planned load envelope            |

Capacity envelope shape:

```ts
type CapacityEnvelope = {
  depot_id: string;
  source: "DSO";
  intervals: { start: string; end: string; kw_max: number; }[];
  signed_at: string;
};
```

Tenix's planner treats this envelope as a hard constraint at all times.

## 4. OCPP southbound (chargers ↔ Tenix)

See the Energy contract-sketch example for full OCPP detail. In this slice the relevant operations are:

- `SetChargingProfile` (Tenix → charger) — derived per-vehicle from the IVU schedule.
- `TransactionEvent` — charging session lifecycle, OBIS-coded metering.
- `Heartbeat` — liveness.

## 5. EIC identity

The depot operates under EIC `33XGENEVE-FLEET-X` (registered with Swissgrid as Swiss Issuing Office). Every audit record and every SDAT-CH settlement message references this EIC.

## 6. Audit

| Trigger                                  | Audit action               | Required fields                                                            |
| ---------------------------------------- | -------------------------- | -------------------------------------------------------------------------- |
| IVU schedule ingested                    | `schedule.ingested`        | depot EIC, date, IVU revision, generated_at                                |
| Plan computed                            | `charging.plan_computed`    | depot EIC, IVU revision, OSCP envelope_id, total_kwh                       |
| Plan applied via OCPP                    | `charging.plan_applied`    | depot EIC, IVU revision, charger_id, profile                                |
| Plan revised due to IVU update           | `charging.plan_revised`    | depot EIC, IVU revisions before/after, affected charger_ids                |
| Plan conflict (OSCP capacity exceeded)   | `charging.plan_conflict`   | depot EIC, IVU revision, shortfall_kw, affected vehicles                   |
| Fallback to historical plan              | `charging.plan_fallback`   | depot EIC, reason, fallback strategy                                       |
| SDAT-CH settlement dispatched (morning)  | `settlement.dispatched`    | depot EIC, balance-group EIC, total_kwh, session_count                     |

## 7. SLOs

- IVU revision ingestion → plan update dispatched: p95 < 60 s.
- OCPP `SetChargingProfile` ack from charger: p95 < 30 s.
- Plan computation total time: < 60 s for a 30-vehicle depot.
- GTFS-RT publication of in-service vehicles continues uninterrupted (out-of-scope feed, in-scope SLO: freshness < 30 s).

## 8. Backward compatibility

- Tenix Charge supports concurrent OCPP 1.6 and 2.0.1 charger fleets.
- IVU API version negotiated per partner; minimum supported documented in the partner registry.
- OSCP v2 only.

## 9. Open questions for beat 2

- *<e.g. "If IVU publishes a revision while a charging session is mid-stream, do we cut the active session or smooth into the new plan?">*
- *<e.g. "Should the operator override of a conflict be itself audited as an explicit action, or is the IVU revision enough?">*

---

> *Promote each boundary to its own file: IVU bridge under `specs/ivu/`,
> OSCP under `specs/oscp/`. The full OCPP set lives in `specs/ocpp/`.*
