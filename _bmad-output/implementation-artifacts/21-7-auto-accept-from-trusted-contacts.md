# Story 21.7: Auto-Accept from Trusted Contacts

Status: ready-for-dev

## Story

As a network member with auto-accept enabled,
I want permission requests from my starred (trusted) contacts to be automatically granted,
So that trusted contacts can get introductions without manual approval.

## Acceptance Criteria

1. **Given** the intermediary has "Auto-accept from trusted contacts" enabled (FR20, configured in Story 19.6) **When** a permission request arrives from a requester who is starred in the intermediary's local KG **Then** the system automatically grants the request: builds the shared card, encrypts it, and uploads it — without requiring manual review

2. **Given** auto-accept triggers **When** the grant flow executes **Then** it follows the exact same encryption and card-building logic as manual grant (Story 21.3) **And** the auto-granted request is logged so the intermediary can review it later

3. **Given** auto-accept is disabled (default) **When** any permission request arrives **Then** it remains pending until manual review — no automatic granting occurs

4. **Given** a request from a non-starred contact **When** auto-accept is enabled **Then** the request still requires manual review (auto-accept only applies to starred contacts)

## Tasks / Subtasks

- [ ] Task 1: Auto-accept evaluation logic in renderer hook (AC: #1, #3, #4)
  - [ ] 1.1: In `usePendingIntroRequests` (Story 21.2), add an effect that fires when a new pending request arrives in the Convex subscription. The effect calls `evaluateAutoAccept(request)` for each new request.
  - [ ] 1.2: Implement `evaluateAutoAccept(request)` as a helper function (or inline in the hook). Steps:
    1. Read `network.auto_accept` setting via `window.kg.invoke('kg:settings:get', { key: 'network.auto_accept' })`.
    2. If setting is falsy or `'false'`, return early (no auto-accept).
    3. Resolve the requester's Convex `user_id` to a local Contact entity ID — look up via `network_match` observation on a local Contact entity (the observation's value stores the Convex user_id mapping). Use `window.kg.invoke('kg:search:query', { query: request.requester_user_id, type: 'Contact' })` or a dedicated IPC channel.
    4. If no local contact found, return early (cannot determine trust).
    5. Check if the local contact is starred (see Task 2).
    6. If starred, call `window.kg.invoke('network:grant', { request_id: request.id })` to auto-grant.
  - [ ] 1.3: Guard against re-processing: maintain a `Set<string>` of already-evaluated request IDs (via `useRef`) so the effect does not re-trigger for the same request on re-renders.
  - [ ] 1.4: Guard against race conditions: if the request leaves the pending list (already granted/denied) before the async checks complete, bail out gracefully.

- [ ] Task 2: Starred contact detection (AC: #1, #4)
  - [ ] 2.1: Determine how "starred" is implemented in the codebase. Two possible patterns:
    - **Tag-based**: A `Tag` entity with `name = 'Starred'` exists, and starred contacts have a `tagged_with` relation to it. Query: find relations where `from_entity_id = contact_id AND relation_type = 'tagged_with'` and the target Tag entity has name `'Starred'`.
    - **Attribute-based**: The Contact entity's `properties` JSON contains `is_starred: true`.
      Investigate the codebase to determine which pattern is used (check `entity.types.ts`, existing tag management UI, and any `starred` references in services or components).
  - [ ] 2.2: Implement `isContactStarred(contactId: string): Promise<boolean>` as a utility. If tag-based, use `window.kg.invoke('kg:relation:query', { from_entity_id: contactId, relation_type: 'tagged_with' })` and check if any target entity is a `Tag` with name `'Starred'`. If attribute-based, use `window.kg.invoke('kg:entity:get', { id: contactId })` and check `properties.is_starred`.
  - [ ] 2.3: If neither pattern exists yet (starring not implemented), create a backend helper `isEntityStarred(entity_id)` in `EntityServiceFacade` or a new `StarredService` that queries for a `tagged_with` relation to a `'Starred'` Tag entity. Expose via a new IPC channel `kg:entity:isStarred` (factory pattern, Zod schema, registered in `registerHandlers.ts`, channel prefix added to `security.ts`).

- [ ] Task 3: Auto-grant invocation (AC: #1, #2)
  - [ ] 3.1: The auto-grant MUST use the exact same `network:grant` IPC channel as manual grant (Story 21.3's `NetworkService.grantPermission(requestId)`). No separate grant logic — reuse entirely.
  - [ ] 3.2: Pass an additional `auto_granted: true` flag in the grant request payload so the backend can distinguish auto-grants from manual grants for logging purposes. Extend the `network:grant` Zod schema to accept an optional `auto_granted` boolean.
  - [ ] 3.3: On successful auto-grant, show a non-intrusive toast notification: `t('network.autoAccept.granted', { contactName })`. The user sees what happened but does not need to act.

- [ ] Task 4: Audit trail for auto-granted requests (AC: #2)
  - [ ] 4.1: In the `NetworkService.grantPermission()` handler (backend), when `auto_granted: true` is present in the request, create an Observation on the request entity: `{ type: 'auto_grant_log', content: 'Auto-granted from trusted contact', metadata: { contact_id, requester_user_id, granted_at } }`.
  - [ ] 4.2: Alternatively (if Observations on network requests are not supported), create an `AuditLog` entity via `AuditLogService.logEvent('auto_grant', 'Permission auto-granted to trusted contact', { request_id, contact_id, requester_user_id })`.
  - [ ] 4.3: Add a "Recently Auto-Granted" section or filter in the network permissions UI (or the introduction requests list) so the intermediary can review auto-granted requests after the fact. This could be a simple filter toggle on the existing list.

- [ ] Task 5: Add i18n keys (AC: all)
  - [ ] 5.1: Add keys to `src/renderer/src/i18n/locales/en.json` under `network.autoAccept.*`.
  - [ ] 5.2: Add corresponding keys to `src/renderer/src/i18n/locales/fr.json`.
  - [ ] 5.3: Add all new i18n keys to `tests/setup/vitest.setup.ts` resources.

- [ ] Task 6: Unit and integration tests (AC: #1, #2, #3, #4)
  - [ ] 6.1: Test: auto-accept enabled + starred contact = auto-grant fires. Mock `kg:settings:get` to return `'true'`, mock contact lookup to resolve, mock starred check to return `true`, verify `network:grant` is called with `{ request_id, auto_granted: true }`.
  - [ ] 6.2: Test: auto-accept enabled + non-starred contact = no auto-grant. Same setup but starred check returns `false`, verify `network:grant` is NOT called.
  - [ ] 6.3: Test: auto-accept disabled = no auto-grant regardless of starred status. Mock `kg:settings:get` to return `'false'`, verify no further checks or grant calls.
  - [ ] 6.4: Test: auto-accept enabled + requester not found locally = no auto-grant. Mock contact lookup to return null, verify `network:grant` is NOT called.
  - [ ] 6.5: Test: re-processing guard — same request ID arriving twice does not trigger duplicate auto-grant.
  - [ ] 6.6: Test: audit trail — when `auto_granted: true` is passed to `grantPermission`, verify an Observation or AuditLog entry is created.
  - [ ] 6.7: Test: toast notification is shown on successful auto-grant.

- [ ] Task 7: Verify build passes (AC: all)
  - [ ] 7.1: `npm run typecheck` passes with zero errors.
  - [ ] 7.2: `npm run lint` passes with zero warnings.
  - [ ] 7.3: `npm run test:unit` passes.

## Dev Notes

### Auto-Accept Flow Architecture

The auto-accept logic runs entirely in the **renderer process**, triggered by the Convex real-time subscription from Story 21.2. The flow is:

```
Convex subscription (usePendingIntroRequests)
  └─ new pending request detected
      ├─ 1. Read 'network.auto_accept' setting (IPC → SettingsService)
      │     └─ if disabled → STOP (request stays pending)
      ├─ 2. Resolve requester Convex user_id → local Contact entity
      │     └─ query entities with network_match observation matching user_id
      │     └─ if not found → STOP (request stays pending)
      ├─ 3. Check if local contact is starred
      │     └─ query tagged_with relation to 'Starred' Tag entity
      │     └─ OR check properties.is_starred attribute
      │     └─ if not starred → STOP (request stays pending)
      └─ 4. Auto-grant via network:grant IPC (same as manual)
            ├─ Backend: build shared card, encrypt, upload (Story 21.3)
            ├─ Backend: log auto-grant audit entry
            └─ Renderer: show toast notification
```

**Why renderer and not main process?** The Convex subscription lives in the renderer (React hook). Moving it to main would require duplicating the Convex client. Since the renderer already has the subscription and the IPC calls go through the same validated channels, keeping the orchestration in the renderer is simpler and consistent with the existing architecture.

**Guard against loops**: Once `network:grant` succeeds, the request leaves the `pending` state in Convex. The subscription update removes it from the pending list, so the effect does not re-trigger. The `useRef` Set of processed IDs provides a secondary guard.

### Starred Contact Detection

PersonalFLOW uses a Knowledge Graph with `Tag` entities and `tagged_with` relations. Starring a contact means:

1. A `Tag` entity exists with `name = 'Starred'` (or the entity's `properties` contains `is_starred: true`)
2. A `tagged_with` relation links the Contact to the Starred Tag

**Implementation must verify which pattern the codebase uses.** Check:

- `src/types/kg/entity.types.ts` — `Tag` is a valid `EntityType`
- `src/services/kg/RelationshipService.types.ts` — `tagged_with` is a valid `RelationType`
- Search for existing "star" / "favourite" / "starred" UI in contact detail or list views
- Check if any migration creates a default "Starred" tag

If starring is not yet implemented, this story should create the backend query support only (the starring UI itself belongs to a separate story). The `isContactStarred` check should be a simple query that returns `false` if the Tag entity does not exist.

### Requester Resolution: Convex user_id to Local Contact

The requester in a Convex permission request is identified by their Convex `user_id`. To check if they are starred locally:

1. Look for a local Contact entity that has a `network_match` observation (created during network pairing, Story 19.x) storing the Convex `user_id`.
2. Query: `SELECT e.id FROM entities e JOIN observations o ON e.id = o.entity_id WHERE e.type = 'Contact' AND o.type = 'network_match' AND o.content = ?`
3. If found, use `e.id` to check starred status.

If the `network_match` observation pattern is not yet implemented, coordinate with Story 19.x or use an alternative identifier (e.g., matching by email).

### i18n Keys to Add

**en.json** (`network.autoAccept.*`):

```json
{
  "network": {
    "autoAccept": {
      "granted": "Auto-granted introduction request from {{contactName}}",
      "grantedDescription": "This request was automatically approved because {{contactName}} is a trusted contact",
      "logEntry": "Permission auto-granted to trusted contact",
      "recentlyAutoGranted": "Recently auto-granted",
      "filterAutoGranted": "Show auto-granted only",
      "settingLabel": "Auto-accept from trusted contacts",
      "settingDescription": "Automatically grant introduction requests from your starred contacts"
    }
  }
}
```

**fr.json** (`network.autoAccept.*`):

```json
{
  "network": {
    "autoAccept": {
      "granted": "Demande d'introduction acceptee automatiquement de {{contactName}}",
      "grantedDescription": "Cette demande a ete approuvee automatiquement car {{contactName}} est un contact de confiance",
      "logEntry": "Permission accordee automatiquement a un contact de confiance",
      "recentlyAutoGranted": "Recemment acceptees automatiquement",
      "filterAutoGranted": "Afficher uniquement les acceptations automatiques",
      "settingLabel": "Acceptation automatique des contacts de confiance",
      "settingDescription": "Accorder automatiquement les demandes d'introduction de vos contacts favoris"
    }
  }
}
```

### Files to Create

| File                                                                | Purpose                                                                                                          |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/renderer/src/hooks/network/useAutoAcceptEvaluation.ts`         | Auto-accept evaluation logic extracted from `usePendingIntroRequests` (or inline — decide during implementation) |
| `tests/unit/renderer/hooks/network/useAutoAcceptEvaluation.test.ts` | Unit tests for auto-accept logic                                                                                 |
| `tests/unit/services/kg/NetworkService.autoGrant.test.ts`           | Backend audit trail tests for auto-granted requests                                                              |

### Files to Modify

| File                                                        | Change                                                                  |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `src/renderer/src/hooks/network/usePendingIntroRequests.ts` | Add auto-accept evaluation effect on new pending requests               |
| `src/electron/handlers/migrated/networkHandlers.ts`         | Extend `network:grant` schema to accept optional `auto_granted` boolean |
| `src/services/kg/NetworkService.ts` (or equivalent)         | Add audit log entry when `auto_granted: true`                           |
| `src/renderer/src/i18n/locales/en.json`                     | Add `network.autoAccept.*` keys                                         |
| `src/renderer/src/i18n/locales/fr.json`                     | Add French translations                                                 |
| `tests/setup/vitest.setup.ts`                               | Add new i18n keys to mock resources                                     |

### DO NOT

- Do NOT create a separate grant pathway for auto-accept — reuse `network:grant` (Story 21.3) exactly
- Do NOT auto-accept from contacts who are not starred, even if auto-accept is enabled
- Do NOT enable auto-accept by default — it must be off until the user explicitly enables it in Story 19.6
- Do NOT block the UI while evaluating auto-accept — the async check runs in the background
- Do NOT use array indices as React keys
- Do NOT hardcode user-facing strings — use `useTranslation()` for all text
- Do NOT use `crypto.randomUUID()` in renderer — use `globalThis.crypto.randomUUID()`

### Dependencies

| Story      | What it provides                                                    | Status                    |
| ---------- | ------------------------------------------------------------------- | ------------------------- |
| Story 19.6 | `network.auto_accept` Setting entity in local KG                    | Must be implemented first |
| Story 21.2 | `usePendingIntroRequests` hook with Convex subscription             | Must be implemented first |
| Story 21.3 | `NetworkService.grantPermission(requestId)` and `network:grant` IPC | Must be implemented first |

### References

- [Source: CLAUDE.md#Architecture] — Service layer and IPC handler patterns
- [Source: CLAUDE.md#Naming Conventions] — Backend `snake_case`, Frontend `camelCase`
- [Source: src/types/kg/entity.types.ts] — `Tag` entity type, `Entity` interface with `properties`
- [Source: src/services/kg/RelationshipService.types.ts] — `tagged_with` relation type
- [Source: src/services/kg/SettingsService.ts] — Settings read/write via `kg:settings:get` / `kg:settings:update`
- [Source: src/services/kg/privacy/AuditLogService.ts] — `logEvent()` for audit trail
- [Source: _bmad-output/implementation-artifacts/32-6-settings-and-consent-mcp-integration-control.md] — Reference for settings toggle + audit pattern

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
