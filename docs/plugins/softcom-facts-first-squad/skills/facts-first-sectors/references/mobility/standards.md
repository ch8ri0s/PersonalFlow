# Mobility standards landscape — Switzerland / Europe

The Swiss mobility domain spans **public transit operations**, **fleet charging management**, **vehicle ↔ charger protocols**, **roaming / billing**, **grid integration**, and **open data**. Softcom delivers across this stack — notably **Tenix Charge** in the Fleet CMS layer.

## The Swiss public electromobility stack

```
┌─────────────────────────────────────────────────────────────────┐
│              Swiss Public Electromobility Stack                  │
├─────────────────────┬───────────────────────────────────────────┤
│ OPERATIONS          │ opentransportdata.swiss (GTFS / NeTEx / SIRI) │
│ (schedules / trips) │ SBB Swiss Mobility APIs (company.sbb.ch/api)  │
│                     │ Scheduling tools: Hastus, IVU, Consat          │
├─────────────────────┼───────────────────────────────────────────┤
│ FLEET CMS           │ **Tenix Charge** (Softcom-delivered in CH)     │
│ (charging mgmt)     │ Smart modes: load balance / planned / cost     │
│                     │ Two-way API bridge to scheduling systems        │
├─────────────────────┼───────────────────────────────────────────┤
│ CHARGING PROTOCOL   │ OCPP 1.6 / 2.0.1 (charger ↔ CMS)              │
│ (hardware comms)    │ ISO 15118 (vehicle ↔ charger, Plug & Charge)   │
├─────────────────────┼───────────────────────────────────────────┤
│ ROAMING / BILLING   │ OCPI 2.2.1 (CPO ↔ eMSP)                       │
│                     │ OICP / Hubject (DACH roaming hub)              │
├─────────────────────┼───────────────────────────────────────────┤
│ GRID INTEGRATION    │ OSCP / OpenADR (demand response)               │
│                     │ SDAT-CH / eBIX (metering data)                 │
├─────────────────────┼───────────────────────────────────────────┤
│ OPEN DATA           │ recharge-my-car.ch REST API                    │
│                     │ sharedmobility.ch / GBFS                       │
│                     │ opendata.swiss (SFOE datasets)                 │
└─────────────────────┴───────────────────────────────────────────┘
```

## Foundational stack — by layer

### Operations (schedules / trips)

- **opentransportdata.swiss** — Swiss open data platform for public transit. Publishes datasets in **GTFS** (static schedules), **GTFS-RT** (real-time updates), **NeTEx** (richer European exchange format), and **SIRI** (real-time service information).
- **SBB Swiss Mobility APIs** — `company.sbb.ch/api` — Swiss Federal Railways' partner-facing API surface. Used for journey planning, fares, real-time service info.
- **Scheduling tools** — **Hastus** (GIRO), **IVU** (IVU.Suite), **Consat** — vehicle and crew scheduling systems used by Swiss operators. Two-way integrations are common; the schedule is the source of truth for fleet activity.

### Fleet CMS (charging management)

- **Tenix Charge** — Softcom-delivered Charging Management System for fleet operations in Switzerland. Smart-charging modes:
  - `load_balance` — dynamic load distribution across the depot.
  - `planned` — applies a power schedule derived from the next day's vehicle schedule.
  - `cost_optimized` — applies a price-signal-driven schedule using OSCP / OpenADR inputs.
- **Two-way API bridge** to scheduling (Hastus / IVU / Consat) — vehicle schedules drive charging plans; charging readiness feeds back into operations.

### Charging protocol (hardware comms)

- **OCPP 1.6 / 2.0.1** — charger ↔ CMS (between the charging station and Tenix Charge or another CMS).
- **ISO 15118** — vehicle ↔ charger. Enables **Plug & Charge** (driver plugs in, vehicle authenticates itself, no card/app needed). Critical for transit fleets that need fast turnaround.

### Roaming / billing

- **OCPI 2.2.1** — CPO ↔ eMSP. Cross-network charging authorization, sessions, CDRs. Used when a roaming driver charges at a Tenix-managed station.
- **OICP / Hubject** — DACH region roaming hub. Bridges OCPI ↔ OICP for partners not on OCPI directly.

### Grid integration

- **OSCP** (Open Smart Charging Protocol) — communicates **available capacity** from the DSO/grid to the CMS so the CMS can schedule charging within physical limits.
- **OpenADR** (Open Automated Demand Response) — communicates **demand-response events** from utility to CMS (price signals, load-shed requests).
- **SDAT-CH / eBIX** — metering-data exchange. Tenix-delivered energy is reported into the Swiss energy market via SDAT-CH; eBIX is the European equivalent at the cross-border level.

### Open data

- **recharge-my-car.ch** REST API — Swiss public charging station catalog.
- **sharedmobility.ch / GBFS** — General Bikeshare Feed Specification — shared bike / scooter / car-sharing inventory in a standardized open format.
- **opendata.swiss** — Swiss open-data portal, hosts SFOE (Swiss Federal Office of Energy) datasets among many others.

## Cross-Tribe references

| Standard / system    | Mobility use                                        | Energy use                                          | eGov use                                |
| -------------------- | --------------------------------------------------- | --------------------------------------------------- | --------------------------------------- |
| OCPP                 | Charger ↔ Tenix Charge                              | Charger ↔ utility CMS                               | —                                       |
| OCPI                 | Operator-side roaming                                | Utility-side roaming                                | —                                       |
| ISO 15118            | Plug & Charge for fleet EVs                          | Vehicle-to-grid (V2G)                                | —                                       |
| OSCP / OpenADR       | Demand response → smart fleet charging               | Demand response signaling generally                  | —                                       |
| SDAT-CH              | Charging energy → market settlement                  | Smart-meter market processes                         | —                                       |
| GeoAdmin API         | Stop / route geocoding                                | Grid asset placement                                 | Generic geo                              |
| AGOV                 | Citizen-facing passenger services                     | Citizen-facing consumption portal                    | Primary identity provider                |

## Glossary

- **CPO** — Charge Point Operator.
- **eMSP** — e-Mobility Service Provider.
- **GTFS** — General Transit Feed Specification (static schedules).
- **GTFS-RT** — GTFS Realtime (vehicle positions, trip updates, service alerts).
- **NeTEx** — Network Exchange — richer European standard for transit data.
- **SIRI** — Service Interface for Real Time Information.
- **Plug & Charge** — ISO 15118 feature; vehicle authenticates without driver action.
- **Hastus** — vehicle / crew scheduling system by GIRO.
- **IVU.Suite** — scheduling and dispatch suite by IVU.
- **Consat** — fleet-management system (transit-focused).
- **Hubject** — German company operating the OICP roaming hub.
- **Tenix Charge** — Softcom-delivered Fleet CMS in Switzerland.
- **OSCP** — Open Smart Charging Protocol.
- **OpenADR** — Open Automated Demand Response.
- **SDAT-CH** — Swiss data exchange standard for energy markets.
- **eBIX** — European business information exchange (energy market processes).
- **GBFS** — General Bikeshare Feed Specification.
- **SFOE** — Swiss Federal Office of Energy.
- **CDR** — Charge Detail Record (an OCPI billing record).
