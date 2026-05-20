# Energy standards landscape — Switzerland / Europe

The Swiss energy domain spans **substation automation**, **EV charging**, **EV roaming**, **smart metering**, **market identification**, and **geographic foundations**. Squad work in the Energy Tribe typically touches a vertical slice of this stack.

## Foundational stack

### IEC 61850 — substation automation

International standard for substation communication. Defines data models for primary equipment (breakers, transformers, intelligent electronic devices), services (GOOSE for real-time multicast, MMS for client-server, Sampled Values), and a SCL XML schema for substation configuration.

- **Real-time profiles** — GOOSE messages have ≤ 4 ms transmission requirement; sampled values are time-deterministic.
- **Used by** — TSOs, DSOs, substation integrators.

### OCPP — Open Charge Point Protocol

WebSocket-based protocol between **charging stations and the central management system (CMS)**. Versions in active use:

- **OCPP 1.6 JSON** — most deployed, mature.
- **OCPP 2.0.1** — newer, richer feature set (smart charging, ISO 15118 integration, security profiles).

Maintained by the Open Charge Alliance.

### OCPI — Open Charge Point Interface

REST protocol for **EV roaming**: a Charge Point Operator (CPO) exposes its network to e-Mobility Service Providers (eMSP) for cross-network charging authorization, location, sessions, and billing.

- **Current version:** 2.2.1.
- **Roaming hubs:** OICP / Hubject is the dominant DACH hub.

### GeoAdmin API (swisstopo)

Federal geographic services published at `api3.geo.admin.ch/rest/services/api`. Used for grid topology mapping, asset placement, network planning, geo-coding.

### EIC codes (ENTSO-E)

**Energy Identification Code** — pan-European identifier for all market participants and physical objects (production units, consumption units, balance areas). Mandatory for cross-border data exchange.

> All players involved in data exchange must be clearly identified — the EIC is used for this purpose, managed by **Swissgrid as the Swiss Issuing Office**.
> [Swissgrid](https://www.swissgrid.ch/en/home/customers/topics/eic.html)

### OBIS — Object Identification System

Standardized identifiers for **electricity metering data** (active energy import, active energy export, reactive energy, power, voltage, etc.). Codes have the form `A-B:C.D.E*F` (e.g. `1-1:1.8.0*255` = total active energy import).

### SDat / SDat-CH — Swiss Data Exchange for Energy

Swiss standard for **energy data exchange** between market players (suppliers, grid operators, balance groups). Smart metering data, market processes (supplier change, end-of-contract, etc.).

### DLMS/COSEM (IEC 62056)

**Meter data model & communication protocol**. DLMS is the application protocol, COSEM the object model. Used by smart meters to exchange data with utility backends.

## Cross-Tribe references

| Standard      | Energy use                                          | Mobility use                                                   |
| ------------- | --------------------------------------------------- | -------------------------------------------------------------- |
| OCPP          | Public / commercial chargers, utility view          | Bus depot / fleet charging, operator view                      |
| OCPI          | Utility-side roaming participation                  | Operator-side roaming for transit fleets                       |
| ISO 15118     | Vehicle-to-grid (V2G)                                | Plug & Charge for transit / fleet EVs                          |
| OSCP / OpenADR| Demand response signaling                            | Demand response for fleet charging                             |
| GeoAdmin API  | Grid asset placement                                 | Transit stop / route geocoding                                 |
| AGOV          | (when authenticating Swiss citizens)                | (idem)                                                         |

## Glossary

- **DSO** — Distribution System Operator (e.g., a cantonal utility).
- **TSO** — Transmission System Operator (Swissgrid for Switzerland).
- **CPO** — Charge Point Operator (runs charging stations).
- **eMSP** — e-Mobility Service Provider (offers charging cards / apps to drivers).
- **CMS** — Charging Management System (backend for charging stations).
- **MID** — Measuring Instruments Directive (EU directive on measurement integrity).
- **GOOSE** — Generic Object-Oriented Substation Event (IEC 61850 real-time multicast).
- **MMS** — Manufacturing Message Specification (IEC 61850 client-server).
- **SCL** — Substation Configuration Language (IEC 61850 XML schema).
- **EIC** — Energy Identification Code (ENTSO-E identifier).
- **OBIS code** — Object Identification System code for metering values.
- **ENTSO-E** — European Network of Transmission System Operators for Electricity.
- **Swissgrid** — Swiss national transmission grid operator and Swiss Issuing Office for EIC codes.
- **balance group** — set of producers/consumers whose energy imbalance is settled together.
- **V2G** — Vehicle-to-Grid (bidirectional charging).
- **DSO/TSO Connect** — exchange channel between grids.
