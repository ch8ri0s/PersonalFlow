# Contract sketch — Change-of-address service (eGov)

> Worked example for the eGov Tribe. Combines eCH (data contracts) +
> sedex (transport) + AGOV (auth) + Swiss Federal API Guidelines (REST
> conventions) + I14Y (catalog registration).

---

## 1. Boundary

Citizen-facing change-of-address service. Frontend (citizen browser) ↔
backend (federal hub) ↔ sedex bus ↔ receiving cantonal / communal
administrations.

## 2. Auth

- **Identity provider:** AGOV (OIDC).
- **Assurance level required:** `high` for state-changing actions; `medium` for read-only personalized views.
- **Claims consumed:** `sub`, `aud`, `acr` (assurance level), `auth_time`.

## 3. Citizen-facing API (REST per Swiss Federal API Guidelines)

### Endpoint

```
POST /v1/citizen/address-change
Authorization: Bearer <AGOV OIDC token>
Content-Type: application/json
Accept-Language: fr-CH | de-CH | it-CH | rm-CH
```

### Request

```ts
type AddressChangeRequest = {
  effective_from: string;            // ISO 8601 date — moving day
  new_address: {                     // validates against eCH-0010 v7.0+
    street: string;
    house_number: string;
    house_number_suffix?: string;
    postal_code: string;
    locality: string;
    municipality: string;
    canton: string;                  // 2-letter (VD, ZH, GE, ...)
    country: "CH" | string;          // ISO 3166-1 alpha-2
  };
  contact_consent: boolean;          // citizen consent for notification
};
```

### Responses

| Status | Meaning                                            | Body                                  |
| ------ | -------------------------------------------------- | ------------------------------------- |
| 202    | Accepted; dispatch queued                          | `AddressChangeAccepted`               |
| 400    | Validation error (eCH schema or business rule)     | `ProblemDetails` (RFC 7807)           |
| 401    | Missing / invalid AGOV token                       | `ProblemDetails`                      |
| 403    | AGOV assurance level insufficient                  | `ProblemDetails`                      |
| 409    | Pending change already in flight for this citizen  | `ProblemDetails`                      |
| 422    | Schema valid but receiver unknown                  | `ProblemDetails`                      |
| 503    | Dispatch unavailable; retry later                  | `ProblemDetails` with `Retry-After`   |

Error format follows **RFC 7807 problem+json**, as mandated by Swiss Federal API Guidelines.

```ts
type AddressChangeAccepted = {
  ticket_id: string;                 // citizen-facing reference (16 chars)
  effective_from: string;            // echoed
  dispatched_to: {                   // per-receiver dispatch summary
    receiver_id: string;             // sedex receiver code
    receiver_kind: "canton" | "commune" | "federal";
    status: "dispatched" | "queued";
  }[];
  audit_ref: string;                 // eCH-0058 audit record id
};
```

## 4. sedex envelope

For each receiver identified by the citizen's old / new address, a sedex message is dispatched:

- **sedex message type:** mapped from the slice's I14Y entry.
- **Sender ID:** the federal service's sedex sender ID.
- **Receiver ID:** the cantonal / communal sedex receiver ID.
- **Payload:** eCH-0011 person envelope wrapping eCH-0010 address.
- **Version negotiation:** the federal service publishes a list of acceptable eCH versions in I14Y. The receiver's I14Y entry tells which version they accept. The federal service serves the lowest version the receiver supports.

## 5. eCH validation

Every payload validates against the relevant XSD / JSON Schema **before** dispatch:

- `eCH-0011` v8.1 (or fallback v7.0 per receiver capability) — person.
- `eCH-0010` v7.0 — address.

Failure to validate is a 400 Validation error; the request is **not** queued.

## 6. Audit (per eCH-0058)

Every state change writes an audit record:

| When                                                           | Action                       | Required fields                                              |
| -------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------ |
| 202 returned, dispatch queued                                  | `address.queued`             | actor, target receivers, ticket_id, request hash             |
| Dispatch successful to a receiver                              | `address.dispatched`         | actor, receiver_id, sedex message_id                         |
| Dispatch fails permanently (after retries)                     | `address.dispatch_failed`    | actor, receiver_id, reason                                   |
| 4xx rejection                                                  | `address.rejected`           | actor (if known), reason, request hash                       |
| Citizen withdraws (out of scope for this sketch)                | `address.withdrawn`          | actor, ticket_id                                             |

Audit storage: append-only, retained per the administration's records-management policy (minimum 10 years for cantonal records).

## 7. Idempotency

- The `(actor AVS, effective_from)` tuple within a 7-day window is idempotent: same payload returns the existing `ticket_id`.
- Distinct payloads in the same window return 409 (pending change already in flight).

## 8. Performance budget

- p50 < 500 ms, p95 < 1500 ms, p99 < 3000 ms.
- Measured server-side at the federal hub. sedex delivery is asynchronous and out of this SLO.

## 9. Backward compatibility

- Additive eCH minor version changes: handled automatically.
- Breaking eCH major version changes: require URL version bump (`/v2/citizen/address-change`) and 12+ month overlap.

## 10. I14Y registration

This service's I14Y entry must contain:

- Endpoint URL, OpenAPI 3 document, sedex message types served, accepted eCH versions, AGOV assurance level required, error format (RFC 7807), language coverage, public availability, contact info.

## 11. Open questions for beat 2

- *<e.g. "Should the citizen receive a per-receiver confirmation, or one consolidated confirmation?">*
- *<e.g. "How long is `Retry-After` on 503 — 5 min, 1h, 24h?">*

---

> *Promote to `specs/api.openapi.yaml` once the squad has consent on this
> sketch. Register on I14Y as part of the slice's beat 4 exit.*
