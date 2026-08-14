# Personal CRM / Local-first Desktop no-go preset

Concrete check for each of the six universal no-go categories,
instantiated for a personal / single-user / local-first desktop product
of the **PersonalFLOW** shape. Copy these into a Frame doc as the
starting point — narrow / extend per slice. Local-first slices typically
also need a **portability** no-go (see end).

## 1. Accessibility

**Universal definition:** the interface is usable by the population it serves.

**Personal CRM / Local-first Desktop preset:**

- **Desktop UI** (Electron renderer, React + shadcn/ui) — full **WCAG 2.1 AA**
  on every reachable surface.
- **Dialog hygiene** — every modal carries a `DialogDescription`
  (use `sr-only` when visually hidden), `aria-labelledby` on the title,
  a focus trap, and Escape-to-close.
- **Icon-only controls** — must have `aria-label`.
- **Keyboard navigation** — every interactive element reachable via Tab,
  with a visible focus indicator. Color is never the sole carrier of
  meaning.
- **Internationalisation** — every user-visible string goes through
  `useTranslation()` (i18next). No hardcoded copy.
- **Check:** axe-core scan in component + e2e CI; zero violations of
  `serious` or `critical` severity. ESLint rule `no-hardcoded-strings`
  (or equivalent) blocks raw user-facing strings. Manual keyboard-only
  pass once per slice on the critical user journey.

## 2. Privacy / data protection

**Universal definition:** personal data handled per applicable regulation.

**Personal CRM / Local-first Desktop preset:**

- **Local-first by default** — user data lives in the on-device SQLite
  database and never leaves it unless the user explicitly initiates an
  export, sync, or third-party push (LinkedIn capture, Gmail import,
  cloud LLM call, etc.).
- **No cloud LLM by default** — `AIProviderManager` defaults to local
  (Ollama → Transformers.js fallback). A slice that introduces a cloud
  LLM call is a **distinct no-go** and must be declared, named, and
  user-opt-in.
- **PII never in logs** — even local logs. Contact names, email addresses,
  phone numbers, LinkedIn URLs, free-form notes are PII.
- **Soft-delete with undo** — destructive actions surface a 10-30 s
  undo window in the UI; the data is not hard-deleted until the window
  closes.
- **Regulatory layer** — when applicable (Swiss user → nLPD/nFADP; EU
  user → RGPD/GDPR), the export path declares the data class and the
  user gives explicit consent. The default is "don't export".
- **Check:** log-scanner test that fails on regex matches for email,
  phone, full names, AVS pattern (Swiss), and LinkedIn URLs in any
  log/telemetry/error-report output. Static-analysis check on
  `AIProviderManager` paths: every cloud-LLM code path is gated by an
  explicit user-opt-in flag and an integration-test asserts the gate.
  Network egress test in CI: with no integrations enabled, the app
  makes zero outbound HTTP calls during a 10-minute usage simulation.

## 3. Audit trail

**Universal definition:** every state change is recorded and attributable.

**Personal CRM / Local-first Desktop preset:**

- **Observations are immutable** — every entity/relation change writes
  a new observation row; old rows are never updated. The KG carries its
  own history.
- **`is_current` + `valid_to`** — entities and relations are soft-deleted
  by flipping `is_current = 0` and setting `valid_to`. The audit chain
  is reconstructable by ordering rows by `valid_from / valid_to`.
- **Merge history** — every duplicate-merge writes a row in
  `merge_history` with `survivor_id`, `merged_ids`, `merged_at`,
  `reason`.
- **Plugin actions** — connector plugins (LinkedIn, Gmail, Apple
  Contacts) write an audit observation on every entity they create or
  modify, tagged with the plugin name and the source event.
- **Check:** Gherkin assertion on every state-changing scenario:
  `Then a new observation is written with action "<name>" and source
"<user | plugin:<name>>"`. Integration test asserts that no service
  method updates an observation row in place (only inserts new ones).
  Hard-delete is forbidden outside migrations — a unit test scans the
  service layer for `DELETE FROM entities` / `DELETE FROM relations`
  and fails the build.

## 4. Domain conformance

**Universal definition:** outputs validate against the relevant standard / schema / protocol.

**Personal CRM / Local-first Desktop preset:**

- **KG schema** — every entity has a valid `type` from the published
  entity-type registry; every relation has a valid `(source_type, type,
target_type)` triple from the published relation-type registry.
  Unknown types are rejected at the service boundary.
- **IPC contract** — every IPC payload (request and response) validates
  against a Zod schema at the seam, in both directions. A handler that
  returns data not matching its schema is a contract violation.
- **`ServiceResult<T>` shape** — every service method returns
  `{ ok: true, data: T } | { ok: false, error: { code, message } }`.
  No naked throws crossing service boundaries.
- **Naming convention** — `snake_case` on the wire, `camelCase` in
  React. The transformer layer is the only place the mapping happens.
- **Repository boundary** — services never write raw SQL; repositories
  never call services. Enforced by `no-restricted-imports`.
- **Plugin context boundary** — connector plugins import only from
  `src/plugins/core/`. Enforced by `no-restricted-imports`.
- **Check:** Zod-schema validation in CI at every IPC handler in both
  directions. Unit test that round-trips a sample payload through the
  `snake_case` ↔ `camelCase` transformer in both directions and asserts
  semantic equality. ESLint guard `no-restricted-imports` configured for
  the repository / service / plugin layers. Snapshot test of the entity-
  type and relation-type registries to catch silent renames.

## 5. Performance / SLO

**Universal definition:** the system meets the SLOs that matter to its users.

**Personal CRM / Local-first Desktop preset:**

- **IPC round-trip** — p95 < 50 ms for read operations on a 50k-entity
  graph; p95 < 200 ms for write operations.
- **Full-text search (FTS5)** — p95 < 100 ms on a 50k-entity graph.
- **Semantic search (cosine over BLOB embeddings)** — p95 < 300 ms on
  a 50k-entity graph.
- **Embedding generation** — local `all-MiniLM-L6-v2` runs ≤ 100 ms per
  document on a typical user laptop; bulk indexing batches.
- **First contentful paint** of the main window — < 1.5 s on a typical
  user laptop.
- **App startup** — < 2.5 s cold to a usable contact list.
- **Memory ceiling** — RSS < 600 MB at steady state for the 50k-entity
  graph fixture.
- **Check:** Vitest performance gates with the 50k-entity fixture; CI
  fails on regression > 20 % from the previous main. Lighthouse-style
  cold-start measurement on the Electron renderer in CI. Memory probe in
  the e2e suite.

## 6. Backward compatibility

**Universal definition:** published contracts evolve safely.

**Personal CRM / Local-first Desktop preset:**

- **Database migrations** — forward-only and append-only. Never edit
  a shipped migration file; add a new one. The migration list grows
  monotonically; a user upgrading from v1.2 to v1.5 runs every missing
  migration in order without manual intervention.
- **KG entity/relation types** — adding a type is additive; renaming or
  removing requires a migration with a read-side adapter that keeps
  the old type queryable for at least one minor version.
- **IPC channels** — adding optional fields is additive; renaming /
  removing / changing the shape of an existing field is a breaking
  change and the renderer's Zod schema must be updated in the same
  commit. The IPC handler factory rejects shape drift at boot.
- **Plugin context** — `IPluginContext` is versioned by `contextVersion`.
  A breaking change bumps the version; plugins declare the minimum
  version they need; the host refuses to load plugins that disagree.
- **Settings schema** — settings persist across upgrades; migrations
  on the settings JSON are required for any breaking rename.
- **Check:** Migration test that runs every migration from the empty
  schema to current head and asserts no failure. Contract diff in CI
  vs. the previous tag: any non-additive change to an IPC payload, the
  entity-type registry, or `IPluginContext` fails the build without a
  paired adapter or version bump. Snapshot test of the user-settings
  schema.

## Slice-specific no-gos to consider adding

- **Portability** _(local-first invariant)_ — every user-visible data
  surface must be exportable to a plain, documented format (JSON,
  vCard, CSV) at any time. The user owns their data and can leave.
  Check: an e2e test exports a 1k-entity graph and re-imports it into a
  fresh install with semantic equality.
- **Egress audit** _(local-first invariant)_ — with all integrations
  disabled, the app makes zero outbound HTTP / DNS calls. Anything
  else is a defect or telemetry. Check: a network-sandbox test in CI.
- **Cloud LLM opt-in** — if a slice introduces a cloud-LLM provider,
  the slice's Frame doc adds an extra no-go: "User must opt in before
  any prompt leaves the device", with the check being an integration
  test that verifies the gate, and a UI scenario that asserts the
  consent dialog.
- **Plugin error isolation** — for any slice that modifies the plugin
  system, a Gherkin scenario asserts a crashing plugin does not crash
  the host app and surfaces an `error` status to the UI.
- **Linguistic completeness** — when a slice ships UI strings, all
  configured locales (EN + the user-configured locale) cover the new
  keys. Check: translation-coverage test fails on any missing key.
- **i18n key stability** — translation keys are renames-only-with-
  migration. A removed key with live translations is a breaking change.
- **React key stability** — every list rendered uses a stable ID
  (`entity.id`, `relation.id`, `emp.relationId`) as the React key,
  never an array index. Check: ESLint rule + code-review checklist.

## Cross-Tribe notes

- Slices that authenticate against a Swiss federal identity (rare for a
  personal CRM, plausible for an enterprise variant) inherit the eGov
  pack's **AGOV** check.
- Slices that geocode contact addresses inherit the cross-Tribe
  **GeoAdmin API** preference over cloud providers.
- The **nLPD log scanner** from the eGov pack applies verbatim when the
  user is in Switzerland.
