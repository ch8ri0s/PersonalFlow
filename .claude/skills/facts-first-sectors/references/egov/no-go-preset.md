# eGov no-go preset

Concrete check for each of the six universal no-go categories, instantiated for Softcom eGov delivery. Copy these into a Frame doc as the starting point — narrow / extend per slice.

## 1. Accessibility

**Universal definition:** the interface is usable by the population it serves.

**eGov preset:**

- **eCH-0059** — Accessibility standard for Swiss government online services (federal mandate).
- **WCAG 2.1 AA** — the underlying success criteria.
- **Check:** axe-core scan in component + e2e CI; zero violations of `serious` or `critical` severity. Manual keyboard-only and screen-reader pass once per slice on the critical user journey.

## 2. Privacy / data protection

**Universal definition:** personal data handled per applicable regulation.

**eGov preset:**

- **nLPD / nFADP** (Swiss Federal Act on Data Protection, in force Sept 2023) — applies to all Swiss public administrations.
- **RGPD / GDPR** — applies when EU residents' data is processed (cross-border services).
- **Check:** log-scanner test that fails on regex match for AVS pattern (`\d{3}\.\d{4}\.\d{4}\.\d{2}`), full names, dates of birth, email addresses. PII never leaves the application boundary in logs, traces, or analytics.

## 3. Audit trail

**Universal definition:** every state change is recorded and attributable.

**eGov preset:**

- **eCH-0058** — interface standard for procedure/transaction records.
- **Actor identity** — AGOV identity assertion (citizen) or canton-/communal-issued role (agent). Captured per action.
- **Check:** Gherkin assertion on every state-changing scenario: `Then an audit record is written with action "<name>" and actor "<role>:<id>"`. Audit records are append-only and stored per the administration's records-management policy.

## 4. Domain conformance

**Universal definition:** outputs validate against the relevant standard / schema / protocol.

**eGov preset:**

- **eCH catalog** — every payload validates against the relevant eCH XSD or JSON Schema (person → eCH-0046, address → eCH-0010, residence certificate → eCH-0094, etc.).
- **sedex** — when transport is sedex, the envelope conforms to the sedex OpenAPI.
- **I14Y** — public-facing interfaces are registered in I14Y with machine-readable metadata.
- **Swiss Federal API Guidelines** — REST APIs follow URL, versioning, error-format conventions.
- **AGOV** — identity assertions validated against AGOV's OIDC / SAML metadata.
- **Check:** schema validators in CI for every eCH payload referenced by the slice. OpenAPI contract tests against the sedex / federal interface. AGOV assertion validation in the auth pipeline.

## 5. Performance / SLO

**Universal definition:** the system meets the SLOs that matter to its users.

**eGov preset:**

- **Federal API Guidelines** suggest p95 < 1.5s for synchronous citizen-facing endpoints. Tune per service.
- **sedex** is asynchronous — the SLO is delivery-confirmation latency, not request-response time.
- **Form rendering** — first contentful paint < 2.5s on a 3G connection (citizen UX rule).
- **Check:** k6 / Lighthouse / OpenTelemetry-based gates in CI. Budget specified per endpoint. Re-evaluated quarterly.

## 6. Backward compatibility

**Universal definition:** published contracts evolve safely.

**eGov preset:**

- **eCH versioning** — major bumps with deprecation periods per eCH governance. The slice cannot remove an eCH version in production until the deprecation period (typically 12-24 months) has elapsed.
- **API versioning** — Swiss Federal API Guidelines mandate URL versioning (`/v1/`, `/v2/`). Adding optional fields is additive; renaming or removing requires a version bump.
- **Check:** contract diff vs. the previously published version; build fails on a non-additive change without a paired version bump. eCH deprecation calendar tracked in the API documentation.

## Slice-specific no-gos to consider adding

- **AGOV authentication** — when a citizen-facing slice authenticates, the AGOV flow is exercised end-to-end (not mocked) in at least one Gherkin scenario.
- **Multi-canton compatibility** — when the slice serves multiple cantons, a contract test per canton's variant of the data shape.
- **eCH variant negotiation** — when consuming sedex messages, the slice accepts the eCH versions documented in its I14Y entry.
- **Linguistic completeness** — FR / DE / IT / RM language packs verified by translation-coverage check (depending on the administration's coverage commitment).
