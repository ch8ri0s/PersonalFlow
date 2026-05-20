# eGov standards landscape — Switzerland

The Swiss eGovernment stack rests on a small number of foundational components. Together they cover **data contracts**, **transport**, **discovery**, **REST design conventions**, and **federated identity**. Squad work in the eGov Tribe almost always touches at least three of these.

## Foundational stack

### eCH — data contracts

The Swiss eCH standardization association publishes the **canonical data contracts** for public-sector information exchange: XML schemas, UML models, message types, and code lists. Every domain has at least one eCH catalog.

- **Person identification** — eCH-0046 (subject identification), eCH-0044 (person interfaces), eCH-0011 (personal data).
- **Address** — eCH-0010.
- **Geographical references** — eCH-0056.
- **Procedure messaging (between authorities)** — eCH-0148, eCH-0058.
- **Residence certificate** — eCH-0094.
- **Health (Swiss FHIR profile)** — eCH-0241.
- **Building / dwelling** — eCH-0206.
- *(non-exhaustive — see [www.ech.ch](https://www.ech.ch) for the full catalog)*

eCH governance imposes versioning discipline: every published standard has a major version and a publication date. Backward incompatible changes are major bumps with explicit deprecation timelines.

### sedex — transport layer

**sedex** (Secure Data Exchange) is the asynchronous, encrypted, signed messaging backbone for Swiss federal, cantonal, and communal administrations. Messages carry eCH-typed payloads. The sedex OpenAPI is published for client integrations.

When the squad's slice exchanges data **between** administrations, sedex is the default transport. When it stays inside a single administration's systems, plain HTTP/REST or internal messaging is usually fine.

### I14Y — interface catalog

**I14Y** is the Swiss interface catalog — the federal API marketplace. Every API and dataset published by Swiss public administration is registered here. Discoverability, machine-readable metadata, schema references.

A new public-facing interface for an administration **should** be registered on I14Y. A squad publishing one inherits this as a deliverable.

### Swiss Federal API Guidelines

**Swiss Federal API Guidelines** standardize REST design for federal APIs: URL conventions, HTTP semantics, versioning rules, pagination, error formats, security headers, OpenAPI conventions. Issued by DTI (Digital Transformation and ICT Steering Sector).

Treat them as binding for federal-facing APIs and as default-good practice for cantonal / communal ones.

### AGOV — federal e-ID

**AGOV** is the Swiss federal electronic identity for citizens accessing public services. Successor to SwissID for federal services. Provides authentication assertions (OIDC / SAML).

When a slice presents a citizen-facing interface that requires authentication, **AGOV is the default identity provider** for federal services and is increasingly adopted by cantons. Authorization (roles, scopes) is handled per-administration.

## Domain-specific schema families

The eCH catalog organizes domain knowledge into families. Identify which one(s) your slice touches:

| Domain     | Schema family / interop standard                      | Notes                                                                                |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Health     | **FHIR** (HL7) + **eCH-0241** (Swiss FHIR profile)      | Used by EPR (electronic patient record), labs, hospitals.                            |
| Geo        | **eCH-0056** + **OGC** (WMS, WFS, WMTS) + GeoAdmin API  | Anchored in swisstopo data and the national geodata infrastructure.                  |
| Business   | **UID** (Unique enterprise identifier) + **Zefix**      | Zefix is the federal commercial register; UID is the canonical company ID.           |
| Person     | eCH-0046, eCH-0044, eCH-0011                            | The cross-cutting person model.                                                      |
| Address    | eCH-0010                                                | Used everywhere a postal address is exchanged.                                       |
| Building   | eCH-0206, RegBL (federal building register)             | For building/dwelling slices.                                                        |

## Glossary

- **eCH** — *eCH Verein* — the Swiss eGovernment standardization association.
- **sedex** — Secure Data Exchange — federal asynchronous secure messaging.
- **I14Y** — federal interface catalog (the name plays on "interoperability").
- **AGOV** — federal e-ID system, run by the Confederation.
- **AVS / AHV** — Swiss social security number (13-digit, e.g. `756.1234.5678.90`). Personal data — never in logs.
- **UID** — Unique enterprise identifier (`CHE-XXX.XXX.XXX`).
- **Zefix** — federal commercial register service.
- **nLPD / nFADP** — new Swiss Federal Act on Data Protection (in force since Sept 2023). Equivalent to GDPR/RGPD.
- **RGPD / GDPR** — EU data protection. Applies in cross-border slices.
- **DTI** — Digital Transformation and ICT Steering Sector (federal).
- **SwissID** — predecessor / parallel commercial identity (not federal). Avoid confusion with AGOV.
- **EPR** — Electronic Patient Record (Switzerland's federated EHR).

## Cross-Tribe references

- **AGOV** is consumed by Energy and Mobility slices that authenticate Swiss citizens.
- **GeoAdmin API** is used across all three Tribes — geo data is foundational.
- **eCH-0056** (geo) overlaps with the Mobility Tribe when transit and citizen geolocation intersect.
