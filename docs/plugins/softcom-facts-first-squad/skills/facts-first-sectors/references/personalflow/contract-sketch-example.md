# Contract sketch — LinkedIn capture flow (Personal CRM / Local-first Desktop)

> Worked example for the Personal CRM / Local-first Desktop sector.
> The slice spans three contracts: the **local HTTP API** exposed to the
> Chrome extension, the **IPC channel** between the Electron renderer
> and main process, and the **Knowledge Graph mutations** performed by
> the service layer. All three are negotiated up front in beat 2;
> internal repository code stays one engineer's territory.
>
> Canonical product: **PersonalFLOW**. The same shape applies to any
> local-first desktop app that exposes a narrow, authenticated local
> API to an in-browser companion plus a Knowledge Graph backed by SQLite.

---

## 1. Boundary

Three contracts come into play:

- **Outside (north):** Local HTTP API — Chrome extension ↔ Electron main
  process (`src/electron/linkedinApiServer.ts`).
- **Inside (east):** IPC channel — Electron renderer ↔ main process
  (channel `kg:linkedin:capture`), invoked by the renderer when the
  user wants to re-trigger or correct a capture without using the
  extension.
- **Inside (south):** Knowledge Graph mutations — service layer
  (`EntityServiceFacade`, `RelationshipServiceFacade`,
  `SearchServiceFacade`) calling the repository layer.

Internal repository SQL and the duplicate-detection heuristic are
behind these contracts and not negotiated up front.

## 2. Local HTTP API (Chrome extension → main process)

### Origin gate

The HTTP server **only accepts** requests whose `Origin` header matches
the pattern `chrome-extension://<extension-id>`. Every other origin is
rejected with `403 Forbidden`. The extension ID is pinned at build time.

### Auth

- **Bootstrap:** `POST /api/linkedin/auth` returns a fresh session
  token `X-PF-Token` (opaque, 256-bit, random). Token is held in
  extension memory only — never persisted to disk. Token lifetime:
  60 minutes idle / 8 hours absolute. Revoked on app quit.
- **Subsequent calls:** every protected endpoint requires the
  `X-PF-Token` header. Missing or invalid → `401 Unauthorized`.

### Capture endpoint

```
POST /api/linkedin/capture
Origin: chrome-extension://<id>
X-PF-Token: <session token>
Content-Type: application/json
Accept-Language: en | de | fr | it
```

### Request (wire shape — snake_case)

```ts
type CaptureRequest = {
  source_url: string;                    // LinkedIn profile URL
  captured_at: string;                   // ISO 8601 UTC
  profile: {
    full_name: string;
    headline?: string;
    current_company?: string;
    current_role?: string;
    linkedin_url: string;
    location?: string;
    summary?: string;
  };
  raw_html_excerpt?: string;             // optional, used for re-parsing
};
```

### Responses

| Status | Meaning                                                  | Body                                  |
| ------ | -------------------------------------------------------- | ------------------------------------- |
| 200    | Captured (new entity) or duplicate surfaced              | `CaptureAccepted`                     |
| 400    | Validation error (Zod schema)                            | `ServiceError` (RFC 7807-style)       |
| 401    | Missing / invalid `X-PF-Token`                           | `ServiceError`                        |
| 403    | Wrong `Origin` (not a `chrome-extension://`)             | `ServiceError`                        |
| 409    | Capture in flight for the same `linkedin_url`            | `ServiceError`                        |
| 422    | Schema valid but entity-type registry rejects payload    | `ServiceError`                        |
| 500    | Internal error (service raised; should never leak PII)   | `ServiceError`                        |

Error format follows the project's `ServiceResult<T>` shape projected
to HTTP:

```ts
type ServiceError = {
  ok: false;
  error: {
    code: string;                         // e.g. "ENTITY_TYPE_UNKNOWN"
    message: string;                      // localized via i18next
    details?: Record<string, unknown>;
  };
};
```

### Success body

```ts
type CaptureAccepted = {
  ok: true;
  data: {
    entity_id: string;                    // newly-created or matched
    duplicate: boolean;
    candidate_id?: string;                // if duplicate=true
    score?: number;                       // 0..1 similarity score
    undo_window_ms: number;               // typically 15000-30000
    audit_observation_id: string;
  };
};
```

`undo_window_ms` is informational; the renderer surfaces a toast with
the matching countdown.

## 3. IPC channel (renderer → main, optional internal trigger)

For re-captures from the desktop UI (e.g. user pasted a LinkedIn URL
manually), the renderer calls the same flow via IPC. Channel name:

```
kg:linkedin:capture
```

The IPC payload validates against the **same Zod schema** as the HTTP
endpoint. Wire shape is `snake_case`; the renderer's typed wrapper
exposes `camelCase`:

```ts
// Renderer-facing (camelCase, exposed via preload bridge)
type CaptureInput = {
  sourceUrl: string;
  capturedAt: string;
  profile: {
    fullName: string;
    headline?: string;
    currentCompany?: string;
    currentRole?: string;
    linkedinUrl: string;
    location?: string;
    summary?: string;
  };
  rawHtmlExcerpt?: string;
};

type CaptureResult =
  | { ok: true;  data: { entityId: string; duplicate: boolean; candidateId?: string; score?: number; undoWindowMs: number; auditObservationId: string; } }
  | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } };
```

The transformer layer is the **only** code that maps between the two.
It lives in `src/electron/handlers/migrated/transformers/` and is
unit-tested for round-trip semantic equality.

## 4. Knowledge Graph mutations (service layer)

Performed by `IntelligenceServiceFacade.captureLinkedInContact()`
which orchestrates:

| Step | Service call                                                                  | Side effect                                                         |
| ---- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1    | `SearchServiceFacade.findDuplicates({ linkedinUrl })`                          | Read-only lookup by exact match on `linkedin_url` + fuzzy on name.  |
| 2    | If duplicate: return early with `{ duplicate: true, candidateId, score }`.    | No writes.                                                          |
| 3    | `EntityServiceFacade.create({ type: "person", name, observations: […] })`     | Insert into `entities`; cascade observations.                       |
| 4    | If `currentCompany`: `EntityServiceFacade.upsertByName({ type: "company" })`   | Insert into `entities` if not exists.                               |
| 5    | If both: `RelationshipServiceFacade.create({ type: "works_at", source, target })` | Insert into `relations` with `is_current=1`, `valid_from=now()`.    |
| 6    | If `currentRole`: attach observation `role` to the relation.                  | Insert into `observations` linked to the relation.                  |
| 7    | `IntelligenceServiceFacade.indexEmbedding({ entityId })`                       | Compute 384-dim vector via `all-MiniLM-L6-v2`; persist as BLOB.     |
| 8    | Append audit observation `{ action: "capture", source: "plugin:linkedin" }`.  | Insert into `observations`.                                         |

All eight steps run inside a single SQLite transaction. On any failure,
the transaction rolls back and the service returns `{ ok: false, error }`.

### Entity-type and relation-type registry

The slice must use only types from the registry:

- Entity types touched: `person`, `company`.
- Relation type touched: `works_at` (`person` → `company`).
- Observation keys touched: `linkedin_url`, `role`, `location`,
  `summary`, `captured_at`.

Adding a new key (e.g. `headline_translated`) is **additive** and OK.
Renaming any of the above is breaking and requires a migration.

## 5. Soft-delete & undo semantics

- The created entity / relation is **immediately current** (`is_current=1`).
- The renderer surfaces a 15-second undo toast.
- On undo: the service writes a new `is_current=0`, `valid_to=now()`
  row and appends an undo audit observation. No row is ever updated in
  place.

## 6. Privacy invariants enforced by the contract

- The `raw_html_excerpt` field is **never persisted** to SQLite; it is
  used only for parsing and discarded after step 1.
- Logs and telemetry emitted at any step must not contain `full_name`,
  `linkedin_url`, or `summary`. The log scanner test enforces this.
- The Chrome extension may not send a captured payload to any host
  other than the local HTTP API. Enforced by the extension's manifest
  and by an integration test that replaces the origin with a public
  host and asserts the request is dropped.

## 7. Performance budget

- p95 capture (no duplicate, 50k-entity graph) < 1.5 s end-to-end.
- p95 duplicate check < 300 ms.
- p95 embedding computation < 100 ms.
- Memory steady-state RSS < 600 MB.

Measured at the IPC seam by the e2e harness with the 50k-entity fixture.

## 8. Idempotency

- The `(linkedin_url, day-bucket)` tuple is idempotent: capturing the
  same profile twice in the same calendar day returns the existing
  `entity_id` with `duplicate: true`.
- Distinct payloads for the same `linkedin_url` in the same window
  return 409 (capture in flight).

## 9. Backward compatibility

- The capture response is **append-only** for additive optional fields.
- A breaking change (rename, removed field, changed type) requires:
  1. A migration on the entity / observation schema if applicable.
  2. A bumped Zod schema in both the IPC handler and the renderer in
     the same commit (THE NON-NEGOTIABLE).
  3. A contract-diff CI gate fails otherwise.

## 10. Open questions for beat 2

- *<e.g. "If the capture happens while the extension is online but the
  app is locked, should the capture queue locally or fail fast?">*
- *<e.g. "How long is the undo window — 15 s, 30 s, or user-configurable?">*
- *<e.g. "When a duplicate is detected, do we offer a 'merge later'
  option in addition to 'merge now' and 'discard'?">*

---

> *Promote to `specs/linkedin-capture.openapi.yaml` plus the Zod
> schemas under `src/electron/handlers/migrated/contact/` once the
> squad has consent on this sketch. The transformer round-trip test
> is the first fact to write in beat 3.*
