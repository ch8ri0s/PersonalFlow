# Contract sketch — <slice name>

> Lightweight contract draft for beat 2 when a full OpenAPI / SDL is not
> yet warranted (e.g., in-process boundary, exploratory slice). Once
> stable, promote to `specs/api.openapi.yaml` or equivalent.
>
> The worked example below is from an eGov slice. The structure is the
> same for Energy and Mobility — replace the request/response shapes,
> idempotency rules, and audit events with your domain's. Sector
> see the `facts-first-sectors` skill for sector-native reference examples.

---

## 1. Boundary

*What two pieces of code does this contract live between?*

<e.g. "Certificate-issuance service ↔ FormAccelerator portal frontend.">

## 2. Direction

*Who calls whom? Sync or async?*

<e.g. "Frontend → backend, synchronous HTTP.">

## 3. The shape

### Request

```ts
type IssueCertificateRequest = {
  citizenId: string;            // AVS or internal ID
  reason: "rental_application" | "bank" | "school" | "other";
  reasonDetails?: string;       // Required when reason === "other"
  requestedBy: {
    agentId: string;
    office: string;             // canton code, e.g., "VD"
  };
};
```

### Response — success

```ts
type IssueCertificateResponse = {
  certificateId: string;
  status: "active";
  issuedAt: string;             // ISO 8601 UTC
  validUntil: string;           // ISO 8601 UTC, +6 months
  pdfUrl: string;               // presigned, 15-min TTL
};
```

### Response — error

```ts
type CertificateError =
  | { code: "AVS_REQUIRED"; message: string }
  | { code: "CITIZEN_NOT_FOUND"; message: string }
  | { code: "INSUFFICIENT_RIGHTS"; message: string };
```

## 4. Status codes

| Status | Meaning                                  | Body                          |
| ------ | ---------------------------------------- | ----------------------------- |
| 201    | Certificate issued                       | `IssueCertificateResponse`    |
| 200    | Certificate reused (idempotent)          | `IssueCertificateResponse`    |
| 400    | Validation error                         | `CertificateError`            |
| 403    | Caller lacks `canton_agent` role         | `CertificateError`            |
| 404    | Citizen unknown                          | `CertificateError`            |
| 429    | Rate limit (max 10 issuances / min / agent) | `CertificateError`         |

## 5. Idempotency

<e.g. "Same `citizenId + reason + requestedBy.agentId` within 24h returns
the existing certificate, status 200.">

## 6. Audit

*Every contract operation that changes state writes an audit record.
Specify here.*

- `certificate.issued` — on 201
- `certificate.reused` — on 200 idempotent reuse
- `certificate.rejected` — on 400/403/404

## 7. Performance budget

- p50 < 300 ms, p95 < 800 ms, p99 < 1500 ms.
- Measured at the backend boundary, server-side timer.

## 8. Backward compatibility

- Adding optional fields: allowed.
- Renaming / removing fields: requires version bump (`/v2/certificates`).
- New required field on request: requires version bump.

## 9. Open questions for beat 2

- <e.g. "Is `pdfUrl` always a presigned S3 URL, or is it the eGovHub doc-vault URL when configured?">

---

> *Promote to `specs/api.openapi.yaml` once the squad has consent on this
> sketch. The sketch can stay as a Markdown ADR companion.*
