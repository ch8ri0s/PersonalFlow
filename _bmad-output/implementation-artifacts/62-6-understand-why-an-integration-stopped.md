---
baseline_commit: 6faaba0eb
---

# Story 62.6: Understand why an integration stopped

**Epic:** 62 — Consent on activation
**Status:** done
**FRs:** FR34, FR35, FR36, Epic FR27, NFR6, NFR7 — **not FR38**, which is 62.2's (epic `:119` defines it as the _connect_ success confirmation, and its acceptance criterion sits in 62.2's section at `:466-470`; the epic's 62.6 section, `:655-691`, has six Given blocks and no FR38 clause). AC7 is a deliberate scope addition, justified on its own terms, not an FR38 obligation.

As someone whose Gmail or Contacts sync has stopped,
I want the app to tell me it stopped because of my consent decision and take me to the control that governs it,
So that I fix the right thing instead of hunting for a broken connection that is not broken.

---

## 🚧 Blocking precondition — 62.6 must not merge before 62.2, 62.3, 62.4 and 62.5

**62.6 is the only story in this epic that produces no enforcement of its own — it surfaces what the other four produce.** Every symbol it renders is created elsewhere:

- **62.3 (direct)** creates `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` and the Gmail token gate. Without it there is no code to surface (Fact 1).
- **62.4 (direct) — but not for the reason first written down.** No AC here consumes an Apple _refusal code_; AC5 derives the Apple card's state from the consent record "with no engine run involved", precisely because `runEngineOnce` cannot carry one (Fact 5). The real dependency is that **without 62.4 the card's signal would lie.** At this baseline `appleConsentGate` fails **open on absence and on an unreadable store** (`isConsentRevoked:33-38`, `isPrivacyConsentRevoked:47-55` — "a missing Consent entity … is NOT a revocation"). AC4/AC5 derive `consentBlocked` from the consent record, where an absent record reads `granted: false`. Ship 62.6 before 62.4 and the card announces "blocked by consent" for an absent record while Apple sync keeps running — the exact merged-signal dishonesty this epic exists to remove. 62.4 is what makes absence actually refusable.
- **62.5 (direct)** builds the `IntegrationConsentRow` that AC3's affordance must **open**. Without it the affordance has no destination.
- **62.2 (transitive, via 62.5)** builds the disclosure dialog 62.5's row opens, and fixes `useIntegrationManifest`'s always-`null` defect (62.5 Fact 1). **Nothing in 62.6 imports 62.2's work directly** — it is required because 62.5 is, and 62.5 cannot land without it. Do not present it as a direct dependency.

Merging 62.6 first ships translated strings for codes that no code path emits, and an affordance pointing at a component that does not exist. **Order: 62.2 → 62.3 → 62.4 → 62.5 → 62.6.** (62.4 and 62.5 are independent of each other — 62.5's own AC0 says so — so they may land in either order, but **both** precede 62.6.)

> **AC0 (blocking, not a code change):** every criterion below assumes 62.2–62.5 are on `dev`. This is the last story of the epic; it has no standalone value.

---

## Read this before writing any code

Nine verified facts. **Three amend the epic** (Facts 2, 8, 9); Facts 4, 5 and 7 record limits the epic assumed away.

**Fact 1 — nothing this story surfaces exists yet.** `CONSENT_REQUIRED` and `CONSENT_UNAVAILABLE` appear **nowhere** in `src/`. The only matches are LinkedIn's _lowercase_ `consent_required` (`src/plugins/linkedin/server/captureConsentGate.ts:22`, `:25`, `:74`, `:75`) — an HTTP body code the shipped Chrome extension branches on, a different transport that 62.3 deliberately left untouched. Do not unify them; the casing difference is load-bearing.

**Fact 2 — ⚠️ EPIC AMENDMENT: FR36's enumeration names a module with no call site and omits the module that has two. Seven call sites, not five.** Verified by full-tree grep for `getValidAccessToken`. Five external consumers of `gmailService.getValidAccessToken`:

| #   | Site                                                                                                         | Current failure shape                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| 1   | `src/plugins/gmail/index.ts:66`, inside `emitHeaders`' injected `getAccessToken` (`:62-70`)                  | **collapses to `null` — silent** (Fact 3)                                                                        |
| 2   | `src/plugins/gmail/services/GmailScanService.ts:432`, inside `private async requireAccessToken` (`:430-437`) | **throws `new Error('Failed to get access token for Gmail API')` (`:434`) — the code is discarded at the throw** |
| 3   | `src/plugins/gmail/scanning/GmailScanAdapter.ts:246`, inside `private async requireAccessToken` (`:242-253`) | **same shape, same generic message (`:250`) — code discarded at the throw**                                      |
| 4   | `src/plugins/gmail/handlers/gmailDataHandlers.ts:111`                                                        | `{success:false, error:'Failed to get access token'}` (`:116`) — **no `code` field**                             |
| 5   | `src/plugins/gmail/handlers/gmailDataHandlers.ts:156`                                                        | same as #4 (`:161`)                                                                                              |

Plus the **two internal bypasses 62.3 AC7 closes**, which the epic never counted: `GmailService.ts:143` (`getMessages`) and `:185` (`getContacts`) call `this.oauth.getValidAccessToken` directly and throw a generic `Error('Failed to get access token')` (`:145`, `:187`), which each method's own `catch` (`getMessages`' at `:167-176`) flattens to `{success:false, error: <message>}` — **no `code` at either boundary**.

`gmailHandlers.ts:113` matches the grep but is a **comment**, not a caller — do not count it.

**The epic's error is coverage and shape, not arithmetic — do not write the amendment as "five → seven".** FR36 (epic `:114`; AC at `:674-677`) names five _modules_: `gmailDataHandlers`, `GmailScanAdapter`, `GmailScanService`, `GmailHeaderEnvelopeStream`, `gmail/index.ts`. **`GmailHeaderEnvelopeStream` contains no `getValidAccessToken` call at all** — it receives an injected `getAccessToken: () => Promise<string | null>` (`GmailHeaderEnvelopeStream.ts:58-64`), and the real call is `gmail/index.ts:66`, which the epic already names separately. Meanwhile the module it omits, `GmailService`, holds **two** call sites. By _module_ count the story's set is also five (`gmail/index.ts`, `GmailScanService`, `GmailScanAdapter`, `gmailDataHandlers`, `GmailService`); by _call site_ the audit is **seven**. So the correction is: the epic points at a module with nothing to fix and misses the one 62.3 had to add a gate for.

**FR36's AC says the audit must be "enumerated rather than sampled".** The story's test must pin all seven call sites.

**Fact 3 — one caller cannot be fixed by surfacing a message, and fixing it reaches the plugin boundary.** `src/plugins/gmail/index.ts:62-70` (call at `:66`, return at `:67-69`):

```ts
const tokenResult = await gmailService.getValidAccessToken(integrationId);
return tokenResult.success && tokenResult.data ? tokenResult.data : null;
```

`GmailHeaderEnvelopeStream.iterate` returns immediately on `null` — `:82-86`, `if (!token) return; // not connected — yield nothing, raise nothing`. A consent refusal on this path produces an **empty stream with no error, no log and no signal at all**. **This needs a behaviour change, not a message.**

**⚠️ Blast radius — none of it named in the first draft.** The `null` is not a local choice; it is the declared type of the injected dependency, `getAccessToken: () => Promise<string | null>` (`GmailHeaderEnvelopeStream.ts:58-64`). Distinguishing "refused" from "not connected" reaches:

- `GmailHeaderStreamDeps.getAccessToken` (`:58-64`) and `iterate`'s early return (`:82-86`);
- possibly `IEmailHeaderEmittingPlugin.emitHeaders()` (`src/plugins/core/types.ts:348-350`) — the **plugin-boundary pure-type file**, which is enforced free of runtime declarations (its type guard lives apart, at `src/plugins/core/emailHeaderEmitter.ts:15-18`);
- the sole consumer, `runGmail` (`src/electron/handlers/migrated/emailTagWorkflowHandlers.ts:93-103`), which calls `entry.plugin.emitHeaders(...)` at `:101` and hands the iterable straight to `runner.run`.

**And the refusal it would emit has nowhere to be rendered.** That path's only surfacing channel is the email-tag workflow's IPC result — **not** the Integrations card. So a code emitted here reaches nothing AC1 renders. AC6 scopes this explicitly rather than leaving a signal with no consumer.

**Fact 4 — the audit log the epic points users at rests on a live defect, the fourth from one root cause. ⚠️ This is _not_ FR38.** FR38 (epic `:119`) is the **connect** success confirmation and belongs to 62.2 (`:466-470`); it is not an audit view and it is not this story's. What makes the defect this story's business is that **62.5's revoke copy already points the user at the audit log** (62.5 AC4, FR39's third clause) and 62.3/62.4/62.5 all deferred the fix here — see the decision below.

`ConsentService.getConsentHistory` (`:333-345`) queries:

```ts
{ type: 'AuditLog', properties: { event_type: 'consent_change', integration: integrationType } }
```

**Neither `event_type` nor `integration` is in `EntityQueryBuilder.ALLOWED_JSON_PATHS`.** The allowlist carries `integration_type`, `consent_type`, `granted` (added by 62.1) plus contact/company/settings keys — not these two. Unallowlisted filters are **silently dropped** (`logger.warn` then `continue`), so `getConsentHistory` returns **every `AuditLog` row in the database** — every event type, every integration — and then maps them as consent entries.

**The blast radius is wider than `getConsentHistory`, and `getConsentHistory` is the less important half.** It is reachable **only** through `kg:privacy:getConsentHistory` (`privacyHandlers.ts:199-206`); **no `src/renderer` code calls it** — verified by grep across `src/` and `tests/`, whose only other hits are the schema entry, the handler test and mocks. The **user-visible** consumer is the shipped Audit Log UI:

`useAuditLog` builds the same two filters (`src/renderer/src/hooks/privacy/useAuditLog.ts:98-99`) → `privacyClient.getAuditLog` → `AuditLogService.getAuditLog` (`:141-177`) → **`buildQueryFilter` (`:363-368`)**, which assembles the identical `{ event_type, integration }` bag and passes it to `queryEntities` (`:153-156`) **and** to `countEntities` (`:162-165`) — the pagination total. Rendered by `AuditLogFilterBar.tsx`, `AuditLogView.tsx`, `AuditLogRow.tsx`. So today the Audit Log's event-type and integration filters are **decorative**: choosing one returns the whole table, and the "total" it pages against is the whole-table count. 62.5 named both paths (62.5 Dev Notes, "Do not verify anything through `getConsentHistory` or `AuditLogService.getAuditLog`").

⚠️ **`exportAuditLog` is _not_ affected — do not write a test for it.** It reaches `getAuditLog` via `fetchEntriesForExport` (`:214-231`) passing only `date_from`/`date_to`, so `buildQueryFilter` returns `{}`, `properties` is `undefined`, and the allowlist is never consulted; the date window is applied in memory by `applyDateFilter` (`:370-381`). Its behaviour is identical before and after Task 1.

Prior instances of the same root cause: issue **#788** (`deleteUserData` deletes every Setting/Preference/Consent via a dropped `user_id`), **#801** (DMA consent expiry), **#802** (session lookup ignoring its token), and the LinkedIn capture fail-open 62.1 closed.

**Decision: this story allowlists `event_type` and `integration`** (Task 1). 62.1 set the precedent and the pattern, including the boolean→1/0 bind fix that SQLite requires. **This is a scope expansion into `src/services/kg/query/EntityQueryBuilder.ts`, taken deliberately and labelled as such in AC7** — it is not an FR38 obligation and no epic AC demands it. The justification is that **62.5's revoke copy already points the user at the audit log**, so shipping 62.5 without this leaves a documented destination that displays unrelated audit rows as consent history; 62.2, 62.3, 62.4 and 62.5 each recorded the defect and deferred it, and 62.6 is the last story of the epic. The alternative is to file it as its own story and let the epic close with the destination lying.

**Fact 5 — the Apple engine path structurally cannot carry a code.** 62.4 established that `runEngineOnce` returns `{ success: boolean; data?: { total } }` — not a `ServiceResult` — and its AC3 logs the code rather than returning it, explicitly telling 62.6 not to expect one. **So "why did it stop" has an honest answer for Gmail and a weaker one for Apple sync**: the card can report consent-blocked from the consent record itself (AC4 reads state, not a refusal code), but a _specific refused engine run_ cannot be attributed. AC5 states this limit rather than pretending otherwise.

**Fact 6 — the failure taxonomy has three shapes, and _none_ of them preserves the code.** Re-verified site by site against Fact 2's table:

| Shape                                                       | Members                                                                                                            | What reaches a consumer                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| **A — silent `null`**                                       | `gmail/index.ts:66`                                                                                                | nothing at all: an empty stream, no error, no log (Fact 3)                       |
| **B — thrown generic `Error`, code discarded at the throw** | `GmailScanService.ts:430-437`, `GmailScanAdapter.ts:242-253`, `GmailService.ts:143-145`, `GmailService.ts:185-187` | a message string; `tokenResult.code` never leaves the `requireAccessToken` frame |
| **C — `{success:false, error}` with no `code` key**         | `gmailDataHandlers.ts:116`, `:161`; also where shape B lands after `GmailService`'s own `catch`                    | a message string, structurally unable to carry a code                            |

⚠️ **The "four failure shapes" carried from 62.3 (`62-3-gmail-data-access-requires-consent.md:187`) counted a fourth — "`ServiceResult` with `code` preserved" — that has _zero members_.** Not one caller in the tree preserves the code today. This is load-bearing: it is why Task 4.2 is a refactor at four of its six sites, not a pass-through.

Separately, `AutoSyncWriteBackDrain.ts:48-52` logs only `{ error: result.error }`, dropping any `code`. It is **not** one of AC6's seven sites — it sits on the Apple write-back drain, not on a `getValidAccessToken` path — and no AC covers it (Task 4.3).

AC6's audit must classify by shape, because the fix differs per shape.

**Fact 7 — Calendar is outside every gate this epic builds.** `GoogleCalendarConnector.ts:398` and `MicrosoftCalendarConnector.ts:382` call `getValidAccessToken` on their **own** `OAuthTokenProvider` interface, never `GmailService`. 62.3 established this and filed it. 62.6 cannot surface a consent refusal for Calendar because no gate ever refuses one — see "What Epic 62 will still not have done".

**Fact 8 — ⚠️ EPIC AMENDMENT: the card cannot express "connected but blocked" today, and `error` is a dead field that cannot be pressed into service.** `IntegrationStatus` (`src/renderer/src/components/settings/types.ts:9-24`) is:

```ts
{ connected: boolean; authenticated?: boolean; email?: string; lastSync?: Date; error?: string; … }
```

There is **no field for consent-blocked**, and the one that looks like a slot is not one. **`error` is never assigned anywhere in the tree.** The four `IntegrationStatus` literals are Gmail (`useIntegrationStatus.ts:92-97`), LinkedIn (`:124-129`), Mac Contacts (`:149-157`) and Calendar (`:170-175`); **none of the four sets `error`**. Every other `error:` in that file is a logger or toast payload inside a `catch` — `:56` is a `logger.debug` payload in `loadMacContactsImportStats`, `:110-112` / `:136-137` / `:160-161` / `:178-179` are the four status loaders' catch blocks. The field's only reader, `buildStatusLine` (`IntegrationCard.tsx:33-42`), is **unreachable while connected**: `if (status.connected) { … return }` (`:33-37`) short-circuits before `if (status.error)` (`:38`). And its message key `common.errorWithMessage` (`:39`) **does not exist** in `en.json` or `fr.json` — verified by grep across both locales — which is how a dead branch stayed dead unnoticed.

So the epic's _"the two states are distinguishable at a glance, not merged into one 'not working' presentation"_ **requires a new discriminator field**, which the epic does not name.

This is the trap for this story: an implementation that sets `error` to a consent message satisfies "shows a message" and **fails the thing AC4 exists for** — and, because of the short-circuit, would render _nothing at all_ on a connected card. AC4 adds `consentBlocked?: boolean` and asserts on that field, not on `error`.

Also relevant: `useIntegrationStatus` is where `OAUTH_REAUTH_REQUIRED` is consumed today (`:407`, a substring match on the **refresh** result). Consent-blocked must not be routed through that path — a re-auth prompt is precisely the wrong remedy when credentials are intact.

**Fact 9 — ⚠️ EPIC AMENDMENT: adding the field is not enough — the connected card has no state slot, and the obvious place for the affordance is invalid HTML.** The epic's _"the card reports the integration as connected but blocked by consent … distinguishable at a glance"_ (`:679-682`) assumes a rendering target that does not exist. Verified in `src/renderer/src/components/settings/panels/IntegrationCard.tsx`:

- **Every connected integration is routed out of the card body.** `:237-246` — `if (status.connected) { return <ConnectedIntegrationButton … /> }`. So AC4's `consentBlocked` field is necessary and **not sufficient**: `ConnectedIntegrationButton` must change too, and the story named no edit to it.
- **Its root is a `<button>`** (`:129-134`: `type="button"`, `onClick={() => onViewDetails(service)}`, `aria-label` = "View details: {name}"), containing a **hardcoded** `<Badge>{tSettings('connected')}</Badge>` (`:141-143`) — no condition, no variant input. There is no state for a discriminator to vary.
- **The one prop that looks like a slot is dead code.** `consentLine` (prop `:105`, computed `:232-235`) is non-null only for `id === 'macContacts'`, and renders only in the `else` branch at `:180-182`; but `macContactsStatusLine` is **always** truthy for `macContacts` (`buildMacContactsStatusLine` returns a string on every path, `:44-66`), so the `then` branch at `:145-172` always wins. **`consentLine` is rendered nowhere.** Do not reach for it as the slot.
- **⚠️ Putting AC3's affordance inside that card nests interactive content inside a `<button>`** — invalid HTML, a nested-interactive a11y violation, and a click-target ambiguity (the outer button opens the detail dialog). Two acceptable resolutions, **decide and state which**: render the affordance as a **sibling of** `ConnectedIntegrationButton` inside the card container (the root `<button>` stops being the whole card), or treat the whole card's existing click as the affordance for the blocked state and add no new control. **Do not nest a button or link inside `ConnectedIntegrationButton`'s root.** AC9 carries the assertion.

---

## Acceptance Criteria

**AC1 — `CONSENT_REQUIRED` renders as a consent cause _on the integration card_, never as a disconnection (FR34).**
**The surfacing component is `IntegrationCard`** (`src/renderer/src/components/settings/panels/IntegrationCard.tsx`, rendered from `IntegrationsPanel`). When its integration has been refused with `CONSENT_REQUIRED`, the card shows a message naming consent as the cause, does **not** report the integration as disconnected, and offers an affordance opening that integration's consent row.

⚠️ **Naming the component is load-bearing, because clause (b) is otherwise vacuous.** The only live failure surfaces in `useIntegrationStatus` today are three `toast.error` calls (`:348` connect, `:381` disconnect, `:419` refresh). A toast **never contains "Not connected"** — that string is `companies.notConnectedTo` (`en.json:782`), rendered by `buildStatusLine` at `IntegrationCard.tsx:41`, a **different component**. Asserted against a toast, "no not-connected copy renders" passes trivially against every implementation, including the wrong ones.

_Test:_ **mount `IntegrationCard`** — not a toast, not the hook in isolation — with a **connected** integration refused by `CONSENT_REQUIRED`, and assert:
(a) the consent message renders on the card;
(b) the card renders **no** disconnected copy — specifically not `companies.notConnectedTo` (`en.json:782`) — asserted on the card's rendered text;
(c) the affordance is present with an accessible name (AC9).
**The negative in (b) is the discriminator, and it can only fail if the subject is the card.** The concrete way FR34's promise gets broken is an implementation that treats a refusal as a disconnection — clearing the status (`clearStatusFor`, used by `disconnectIntegration` at `useIntegrationStatus.ts:372`) or otherwise flipping `connected` to `false` — which drops the card into the not-connected branch (`IntegrationCard.tsx:249-260`) and renders exactly that string.

**AC2 — `CONSENT_UNAVAILABLE` is distinct from both other classes (FR35).**
Its message differs from the `CONSENT_REQUIRED` message **and** from the connection-failure message, so a transient store error is never reported as a decision the user made.
**Name the third string — "any connection-failure message" is unbounded and untestable.** The pinned third string is **`companies.integrationConnectionFailed`** ("Connection failed", `en.json:815`), the key `useIntegrationStatus` already uses for a failed connect (`:309`, `:329`). Pin a fourth alongside it: **`companies.notConnectedTo`** (`en.json:782`), the card's disconnected copy and the string AC1(b) forbids.
⚠️ **Do not pin `common.errorWithMessage`.** It is referenced at `IntegrationCard.tsx:39` but **exists in neither `en.json` nor `fr.json`** — verified by grep — on a branch unreachable while connected (Fact 8). A missing key resolves to its own name, so any comparison against it is meaningless.
_Test:_ assert the four resolved `en` values — `CONSENT_REQUIRED`'s message, `CONSENT_UNAVAILABLE`'s message, `companies.integrationConnectionFailed`, `companies.notConnectedTo` — are **pairwise distinct by value**, read from `en.json`, never by key name. Distinct keys resolving to the same English string would pass a key-level assertion and fail the user.

**AC3 — the affordance opens the consent row, and the card reflects the grant without a restart (FR34).**
Following the affordance from a refused operation reaches 62.5's `IntegrationConsentRow`; granting from there allows the previously refused operation to be retried without an app restart.
**Placement is constrained (Fact 9).** The affordance must **not** be nested inside `ConnectedIntegrationButton`'s root `<button>` (`IntegrationCard.tsx:129-134`). Render it as a sibling within the card container, or let the card's existing click serve as the affordance for the blocked state — decide, and say which in the PR.
_Test — assert the two properties that are new here, and label the one that is not._

- **New (this is what makes AC3 pass):** the affordance's handler targets **that integration's** consent row — not the Integrations tab generally, not the detail dialog's root — and after a grant the card's state refreshes through `loadAllStatuses` (`useIntegrationStatus.ts:184-196`), i.e. the card re-polls rather than waiting for a remount.
- **Not new — do not present it as this story's discriminator.** "A grant between two gate calls flips the second from refuse to allow" is **62.3 AC8's** uncached property, already asserted there on one gate instance in both directions. A `node`-project repeat here is acceptable as a regression pin; name it as one in the test title so a reviewer does not read it as new coverage.

**AC4 — ⚠️ EPIC AMENDMENT: the card distinguishes connected-but-blocked via a dedicated field (FR34, Epic FR27, Fact 8).**
`IntegrationStatus` gains `consentBlocked?: boolean`. When consent for a connected integration is revoked, the card reports **connected** and **blocked by consent** as two separate signals.
_Test:_ assert on `consentBlocked`, **not** on `error`. **The positive is the discriminator:** a fixture of `{connected: true, consentBlocked: true}` must render **both** signals _simultaneously_ — the connected state **and** the consent-blocked state, each recoverable from `textContent` (AC9). The negative pairs against it: `{connected: true, consentBlocked: false}` renders no consent copy and no affordance.
⚠️ **Do not use `{connected: true, error: 'network'}` as the negative.** `buildStatusLine` short-circuits on `connected` _before_ it reads `error` (`IntegrationCard.tsx:33-42`), and nothing in the tree ever assigns `error` (Fact 8) — so that fixture renders no consent copy **today, before a line of this story is written**. It is a negative that passes by construction and can never go red.
Assert also that consent-blocked does **not** route through the `OAUTH_REAUTH_REQUIRED` path (`useIntegrationStatus.ts:407`) — a re-auth prompt is the wrong remedy when credentials are intact.
**The field alone renders nothing — the change must land in the component connected integrations are actually routed into (Fact 9).** `IntegrationCard.tsx:237-246` sends every connected integration to `ConnectedIntegrationButton`, whose "Connected" `Badge` is hardcoded (`:141-143`) and whose `consentLine` prop is unreachable (`:180-182` sits in a branch `macContacts` never takes). A diff that adds `consentBlocked?: boolean` to the type and populates it in the hook, without editing `ConnectedIntegrationButton`, renders nothing at all — so the positive fixture above must be asserted by **mounting `IntegrationCard`**, not by inspecting the status object.

**AC5 — the Apple engine limit is stated, not papered over (Fact 5).**
The card's Apple consent-blocked state is derived from the **consent record**, not from a refused engine run, because `runEngineOnce` cannot carry a code.
_Test — and it must not be vacatable by its own mock_ (Dev Notes: the epic's most productive failure mode). Asserting that the Apple card reaches `consentBlocked: true` from a revoked consent record proves nothing if `useConsent` is mocked to hand back that record: the test then shows only that the component reads the prop it was given, and stays green against a hook that never produces it — exactly how 62.5's central AC was vacated. Two acceptable forms, **pick one and say which in the PR**:

- **(i) Preferred — pin against a real read.** A `node-db` test that revokes `mac_contacts` through a real `ConsentService` and asserts the derivation _input_ (`getConsent('mac_contacts')` → `granted: false` with `revoked_at` stamped), plus a renderer test covering the mapping from that record to `consentBlocked`. Both sides of the seam are then covered.
- **(ii) Label it insurance.** Keep the mocked renderer test, and say in the test title that it does **not** prove the hook produces the record — 62.5 AC5's convention for an assertion that cannot currently fail. Do not present it as proof of AC5.

Document in Dev Notes that a specific failed engine run is not attributable, so 62.6 does not silently imply otherwise.

**AC6 — the FR36 audit is enumerated across all seven callers and classified by failure shape (FR36, Facts 2/3/6).**
Each of the seven sites in Fact 2's table distinguishes the two consent codes from a generic token failure. A caller left collapsing every failure into "not connected" fails this criterion.
_Test:_ a single test that **enumerates all seven sites by name** and asserts each propagates a consent code distinctly from a generic failure. FR36's own wording forbids sampling, so a test covering a subset fails the AC even if green. `gmail/index.ts:66` requires a behaviour change (Fact 3) — assert it now emits a distinguishable refusal rather than an empty stream.
**Scope decision for site #1, stated rather than left implicit (Fact 3).** The refusal `gmail/index.ts:66` would emit surfaces only through the email-tag workflow's IPC result; **there is no route from it to the Integrations card AC1 renders.** This AC therefore requires the signal to be **emitted and observable at the plugin boundary** — a test that `emitHeaders` propagates a distinguishable refusal instead of silently yielding nothing — and **explicitly does not require it to be rendered anywhere**. Rendering it belongs with whoever owns the email-tag workflow's failure surface; say so in the PR rather than leaving AC1 looking unmet for this site.
**The blast radius is part of this AC, not a surprise found during implementation** — Task 4.1 enumerates it, including the `src/plugins/core/types.ts` purity constraint.

**AC7 — ⚠️ EPIC AMENDMENT (scope _addition_): `event_type` and `integration` are allowlisted, and the fix is pinned (Fact 4).**
**The amendment label is for the addition, not for a defect in the epic.** No epic criterion asks for this: FR38 is 62.2's connect confirmation (`epic:119`, AC at `:466-470`), and the epic's 62.6 section (`:655-691`) says nothing about the audit log. This is also the story's **only** change that is not a surfacing change — it edits a main-process query builder. Justification in Fact 4; scope reconciled in "What this story does NOT do".
Both keys are added to `ALLOWED_JSON_PATHS`, following 62.1's precedent.
**Both consumers of the filter are covered, not just the one with no UI.** `getConsentHistory` has **no renderer caller at all**; the shipped path is `AuditLogService.getAuditLog` → `buildQueryFilter` (`:363-368`), feeding the Audit Log UI _and_ the pagination total via `countEntities` (`:162-165`) (Fact 4). Fixing the allowlist and testing only `getConsentHistory` would leave the user-visible filter unpinned.

_Test:_ one `node-db` test with real SQLite, seeding `AuditLog` rows for **two** integrations and **two** event types, then asserting **three** things off that same fixture:

1. `ConsentService.getConsentHistory('gmail')` returns only the gmail consent-change rows;
2. `AuditLogService.getAuditLog({ event_type: 'consent_change', integration: 'gmail' })` returns the same set and no others — the shipped filter path;
3. that call's `total` equals the filtered count, not the table count — `countEntities` (`:162-165`) receives the same `properties` bag, so an allowlist fix that missed it would page a correct list against a wrong total.

**The fixture must contain rows that the dropped filters would have wrongly included** — otherwise the test passes against the unfixed allowlist. Removing either key from `ALLOWED_JSON_PATHS` must turn all three assertions red. Do **not** extend this to `exportAuditLog`: it passes only date filters and cannot change (Fact 4).

⚠️ **Two existing suites encode the current bug and cannot go red — do not mistake them for coverage.** `tests/unit/services/kg/ConsentService.test.ts:389-445` mocks `queryEntities` and asserts the rows it just handed back, so it is green whether or not the filter is applied. `tests/unit/services/kg/AuditLogService.test.ts:247-298` asserts only the **filter object passed in** (`toHaveBeenCalledWith({ properties: { event_type: 'import' } })`) and never the result, so it is green against a query builder that discards that object entirely. **Both must be updated in this story** — at minimum with a comment recording that the real property is asserted in the `node-db` test above, so a later reader does not delete the integration test as redundant.

**AC8 — every string ships with `en` and `fr` parity (NFR6).**
_Test:_ covered by `locale-parity.test.ts`, which runs in the blocking `test:ci:unit` job and checks **leaf keys and plural bases**. Any `_one`/`_other` key needs both locales and a matching base.

**AC9 — accessibility (NFR7).**
The affordance has an accessible name; consent-blocked state is **not conveyed by colour alone** — a **text label** must carry it. Follow `src/renderer/CLAUDE.md`; use the description primitive matching the dialog primitive actually used.
**The nested-interactive hazard is asserted, not assumed (Fact 9).** `ConnectedIntegrationButton`'s root is a `<button>` (`IntegrationCard.tsx:129-134`); an affordance rendered inside it is invalid HTML and a nested-interactive violation, and the outer button already owns the click (`onViewDetails`).
_Test:_ (a) the state is recoverable from `textContent`, with no class or variant inspection — an assertion on `variant="destructive"` would pass a colour-only implementation; (b) the affordance's accessible name; (c) **no interactive element — `button`, `a[href]`, `[role="button"]`, or form control — is a descendant of the card's root `<button>`.**
**Get the precedent right: it is a text label, not an icon.** `LinkedInCaptureConsentRow.tsx:119-131` is a `Badge` whose **content** is the state string (`consentAllowed` / `consentNotAllowed`, `:128-130`); its `ShieldCheck` / `ShieldOff` icons are `aria-hidden="true"` (`:124`, `:126`) and carry nothing to assistive tech. "Icon with an accessible name" is **not** what that component does — do not copy it that way.

**AC10 — no new component-size violation.**
`check:components` is red on `dev` (**56 violations + 13 warnings**) and is in **no** GitHub workflow, so "passes" is unachievable. Capture the **violation** set before and after; it must be identical. Note the gate measures non-empty non-comment **code** lines and warns at 400.

**AC11 — the backfill's three-consecutive-failures condition is visible in the diagnostics panel (FR29, reassigned here 2026-08-25).**
62.1 shipped FR29's log-only half (error log with a distinct marker, persisted failure count); the epic's AC also required "exposed in the diagnostics panel", which 62.1 deferred here — and until this amendment no story owned it. `DiagnosticsPanel.tsx` reads the persisted count: at ≥3 it shows an entry naming the consent backfill and the consequence (activation-consent gates fail-open until a run succeeds); after a successful run (count reset to 0) the entry is gone.
_Test:_ mount the panel with the persisted count at 3 → entry present, naming the backfill; count at 0 → entry absent. Strings through translation keys with `en`/`fr` parity (AC8 applies).

---

## Tasks

**Task 1 — allowlist `event_type` and `integration` (AC7).**
1.1 Add both to `ALLOWED_JSON_PATHS` in `src/services/kg/query/EntityQueryBuilder.ts`, following 62.1's pattern.
1.2 Verify the bind path handles the values (62.1 needed a boolean→1/0 fix; these are strings, so confirm no equivalent is required rather than assuming).
1.3 `node-db` test per AC7 — wrong-integration and wrong-event-type rows present in the fixture, and **all three** assertions (`getConsentHistory`, `AuditLogService.getAuditLog`, and its `total`). Not `exportAuditLog` (Fact 4).
1.4 Update the two suites that encode the bug: `tests/unit/services/kg/ConsentService.test.ts:389-445` (mocks `queryEntities`, asserts its own rows) and `tests/unit/services/kg/AuditLogService.test.ts:247-298` (asserts only the filter object passed in, never the result). Neither can go red today; both must at least point at 1.3 as the place the property is actually proved.

**Task 2 — surface the two codes (AC1, AC2).**
2.1 Add `en` + `fr` keys for `CONSENT_REQUIRED`, `CONSENT_UNAVAILABLE` and the affordance label.
2.2 Map codes to messages at the surfacing boundary; import the constants from 62.3 rather than retyping the literals.
2.3 Tests per AC1/AC2 — AC1 mounting `IntegrationCard` with a connected-and-refused fixture, AC2 asserting the **four** resolved `en` values (the two consent messages, `companies.integrationConnectionFailed` `en.json:815`, `companies.notConnectedTo` `:782`) are pairwise distinct **by value**, read from `en.json`.

**Task 3 — card state (AC4, AC5).**
3.1 Add `consentBlocked?: boolean` to `IntegrationStatus`.
3.2 Populate `consentBlocked` in `useIntegrationStatus`'s four status literals (`:92-97`, `:124-129`, `:149-157`, `:170-175`) — **and name the data source**: the consent record, read through `useConsent()` (`src/renderer/src/hooks/useConsent.ts`), the only renderer read that separates _absent_ from _revoked_ (62.5 Fact 2; `privacyClient.hasConsent` is a boolean and `PrivacyOperations` exposes no `getConsent`). ⚠️ **`useConsent` carries a double-transform defect that 62.5 fixes** (62.5 Fact 1 / AC1: `transformConsent` reads snake_case keys off an already-camelCased payload, so every record arrives with `integrationType` and `revokedAt` `undefined`). Routing through it before 62.5 is on `dev` inherits that defect and pins `consentBlocked` to `false` forever — AC0. Do **not** work around it by adding a second consent read. Ensure the value does not route through `OAUTH_REAUTH_REQUIRED` (`:407`).
3.3 Render connected + blocked as two signals **inside `ConnectedIntegrationButton`** (`IntegrationCard.tsx:101-193`) — the component every connected integration is routed into (`:237-246`), whose "Connected" `Badge` is hardcoded at `:141-143` and whose `consentLine` prop is unreachable (Fact 9). Put the affordance **outside** the root `<button>` (`:129-134`), per AC3 and AC9. Tests per AC4 (mounting `IntegrationCard`, not inspecting the status object), plus the Apple derivation per AC5.

**Task 4 — the FR36 audit (AC6).**
4.1 **Behaviour change at `gmail/index.ts:62-70` so a refusal is distinguishable from "not connected" (Fact 3) — scope the blast radius before touching anything.** The `null` is the _declared type_ of the injected dep, so the change reaches at minimum `GmailHeaderStreamDeps.getAccessToken` (`GmailHeaderEnvelopeStream.ts:58-64`) and `iterate`'s early return (`:82-86`); possibly `IEmailHeaderEmittingPlugin.emitHeaders` (`src/plugins/core/types.ts:348-350`) — ⚠️ **a pure-type file enforced free of runtime declarations**, guard at `emailHeaderEmitter.ts:15-18`; and the sole consumer `runGmail` (`emailTagWorkflowHandlers.ts:93-103`, call at `:101`). **Prefer the smallest form that leaves `types.ts` untouched** — widen only `GmailHeaderStreamDeps.getAccessToken` and have `iterate` raise. If `emitHeaders`' signature must change, say so in the PR and re-run `check:circular` and the plugin-boundary lint. Per AC6, the emitted refusal is **not** required to be rendered.
4.2 **Give shapes B and C a way to carry the code — at four of the six sites this is a refactor, not a pass-through (Fact 6).**

- **Shape B** — `GmailScanService.requireAccessToken` (`:430-437`), `GmailScanAdapter.requireAccessToken` (`:242-253`), `GmailService.getMessages` (`:143-145`), `GmailService.getContacts` (`:185-187`) — throws a generic `Error` and discards `tokenResult.code` **at the throw**. "Preserve the code here" is not implementable at the throw site alone. Two viable forms, **pick one and name it in the PR**: (i) throw a coded error class carrying `code` as a field and update every consumer of the throw — `GmailScanService`'s scan loop, `GmailScanAdapter.fetchPage`, and `GmailService`'s per-method `catch` blocks, which today flatten any throw into `{success:false, error: message}`; or (ii) convert `requireAccessToken` to return `ServiceResult<string>` and rewrite its callers. (i) is the smaller diff because each `GmailService` method already funnels through one `catch`.
- **Shape C** — `gmailDataHandlers.ts:116`, `:161` — returns a structured failure with no `code` key. Add the field and populate it from `tokenResult.code`. This one _is_ a pass-through.
- 62.3 already assigned this: _"62.6 … owns FR36's caller audit … and the `requireAccessToken` throw that discards the code"_ (`62-3-gmail-data-access-requires-consent.md:187`).
  4.3 Preserve the code at `AutoSyncWriteBackDrain.ts:48-52`. ⚠️ **Scope check before starting:** this site is not one of AC6's seven, no AC covers it, and the "preservation" is a `logger.warn` payload with **no user-visible effect** — nothing in this story renders it. Either drop it, or keep it and say in the PR that it is a diagnostic-only change made for consistency with 4.2's shape C.
  4.4 The enumerated seven-site test per AC6.
  4.5 Amend the epic's FR36 (`:114`) and its 62.6 AC (`:674-677`): the enumeration names `GmailHeaderEnvelopeStream`, which contains **no** `getValidAccessToken` call (the call is `gmail/index.ts:66`, already listed), and omits `GmailService`, which has **two**; the audit is **seven call sites across five modules**, in **three** failure shapes, none of which preserves the code (Facts 2 and 6). **Do not write it as "five → seven"** — by module count both sets are five.

**Task 5 — affordance, a11y, gates (AC3, AC8, AC9, AC10).**
5.1 Wire the affordance to 62.5's `IntegrationConsentRow`, rendered **outside** `ConnectedIntegrationButton`'s root `<button>` (Fact 9, AC3, AC9).
5.2 AC3's two **new** assertions: the handler targets _that integration's_ consent row, and the card re-polls after a grant via `loadAllStatuses` (`useIntegrationStatus.ts:184-196`). The refuse→grant→allow gate pin is **62.3 AC8's property**, not this story's discriminator — if kept, label it a regression pin in the test title.
5.3 a11y assertions per AC9, including the nested-interactive negative.
5.4 `en`/`fr` parity per AC8.
5.5 Capture the `check:components` violation set before and after per AC10.

**Task 6 — surface the backfill failure condition in the diagnostics panel (AC11).**
6.1 Locate the persisted failure count 62.1 writes (its module is `src/electron/initialization/consent-backfill.ts`; verify the storage key from the code, not this document) and expose a read path the renderer can reach — prefer an existing settings/diagnostics read over a new channel; if a new channel is unavoidable, it pays the two-red-tests cost and must be named in the PR.
6.2 Render the entry in `DiagnosticsPanel.tsx` per AC11, `en`/`fr` keys included.
6.3 Tests per AC11 (count ≥3 → present; count 0 → absent).

---

## What this story does NOT do

- **It does not gate anything.** All enforcement is 62.3/62.4.
- **"62.6 only surfaces" is true with exactly two named exceptions, both deliberate**, and the phrase must not be used to wave either away: **AC7** changes `EntityQueryBuilder.ALLOWED_JSON_PATHS` and the queries that read through it (a main-process data fix, Fact 4), and **AC6/Task 4** changes failure-propagation behaviour at the seven `getValidAccessToken` call sites, including one behaviour change in `gmail/index.ts` (Fact 3). Everything else is presentation.
- It does not touch LinkedIn's lowercase `consent_required` HTTP code (Fact 1).
- It does not attribute a specific failed Apple engine run to consent (Fact 5).

### What Epic 62 will still not have done when 62.6 lands

Recorded honestly, since this is the epic's final story:

1. **Calendar is ungatable by this epic** (Fact 7). `DEFAULT_SCOPES.gmail` names `read_calendar`, so revoking Gmail consent stops mail, leaves calendar running, and the consent record misstates coverage. **Filed; needs its own story.**
2. **The Apple upload path is ungated.** `AppleSyncConnector.upload` / `deleteRemote` carry neither consent nor `writeBackEnabled` checks, so with write-back **off** a real Apple write remains reachable. FR32's promise is true of the write-back queue and false of the system.
3. **`macContacts:getStatus` leaks contact data with no gate.** It reaches `bridge.list()` and returns `contactCount` plus the **first three real contact names**, with no consent gate and — unlike `viewContacts` — no dev fence. It ships today.
4. **The backfill grants read consent from a write toggle.** `consent-backfill.ts:164-168` treats `writeBackEnabled === true` as evidence of `mac_contacts` read consent.
5. ~~**`source: 'grandfathered'` is accepted over IPC.**~~ **Resolved by the 2026-09-10 Epic 62 foundation review:** the channel schema no longer accepts `source`, and the main-process handler always derives `user_granted`; only the in-process backfill can request `grandfathered`.
6. **`ConflictDetectionService` reads and writes Contacts with neither gate** (main-process-reachable only today).

---

## Dev Notes

- **The epic's most productive failure mode is assertions vacated by test-harness mocks.** 62.5 shipped a central AC whose every specified test passed against a payload the hook never produces. For every test here, ask what it is mocking and whether the mock could hide the defect the test exists to catch.
- **62.5 fixes `useConsent`'s double transform, and this story consumes the fixed hook directly** (Task 3.2 derives `consentBlocked` from it). Before 62.5 lands, `transformConsent` returns `revokedAt: undefined` for every record and `consentBlocked` can never become `true` — while every mocked renderer test still passes. `useIntegrationManifest` has the identical defect and is 62.2's to fix; if any surface here reads the manifest, it depends on that landing too.
- **The Apple card's `consentBlocked` is a _derivation_, and the derivation input is fail-open until 62.4.** `appleConsentGate` treats an absent or unreadable consent record as "not revoked" (`isConsentRevoked:33-38`, `isPrivacyConsentRevoked:47-55`). AC5's rule must map only an **explicit revocation** to blocked, not "not granted" — otherwise the card says blocked for every install that never granted, while Apple sync runs.
- `check:components` measures code lines, not raw lines, and warns at 400. `IntegrationDetailDialog` sits at 386 code lines — 14 below a new warning — so keep new UI in its own file. `IntegrationCard.tsx` is 303 raw lines today and gains the consent-blocked branch (Task 3.3); re-check it in AC10's delta.
- **Merge collisions:** Tasks 4.5 amends `epic-62-consent-on-activation.md`, which 62.3 and 62.4 also amend — rebase onto their amendments rather than re-adding. `EntityQueryBuilder.ts` is touched by 62.1's landed change and 62.5's Task 4.4 comment edit; the allowlist addition in Task 1.1 must not revert either.

---

## Open Questions

1. **Which queries start _narrowing_ when `event_type` and `integration` are allowlisted?** The risk is the opposite of the one first written down: `ALLOWED_JSON_PATHS` is global across entity types, but adding a key cannot widen anything — an unallowlisted filter is **dropped**, which is the widest possible behaviour. What changes is that queries which today silently return **everything** start actually filtering. Affected callers, all of them reading `AuditLog`:
   - `ConsentService.getConsentHistory` (`:333-345`) — intended, no renderer consumer;
   - `AuditLogService.getAuditLog` (`:141-177`) via `buildQueryFilter` (`:363-368`) — the shipped Audit Log UI (`useAuditLog.ts:98-99`), which will start returning filtered lists where it returned the whole table;
   - `AuditLogService`'s `countEntities` call (`:162-165`) — the pagination **total** shrinks to the filtered count, changing page counts in the UI.
     `exportAuditLog` is **not** affected (it passes only date filters, Fact 4). Nothing outside `AuditLog` uses either key. 62.1's addition of `integration_type`/`consent_type`/`granted` had exactly this shape and was judged safe; the same judgement needs making explicitly here — the question for a human is whether any user-facing count is expected to change, not whether anything widens.
2. **FR39's "export or delete" copy for Gmail** (carried from 62.5, still blocking that story's strings): Gmail has no provenance-scoped delete. 62.6's audit-log affordance does not resolve it.
3. **Should the three surviving Apple leaks (items 2–4 above) be one follow-up story or three?** They share a root theme — the write/read consent boundary is not enforced where the epic assumed — but have different owners.

---

## Change Log

- 2026-08-25 — **AC11 + Task 6 added (FR29 reassignment).** An adversarial review of the epic found FR29's user-visible half orphaned: 62.1 shipped log-only surfacing and deferred the diagnostics-panel exposure "to 62.6", but no 62.6 criterion covered it. The epic's FR29 and coverage map now record the split explicitly; this story owns the panel half. Counts become 11 ACs + blocking AC0 / 6 tasks. The epic's FR36 amendment (Task 4.5) was also applied to the epic in the same consolidation pass — Task 4.5 remains as the record of its wording rules.

- 2026-08-19 — **Story created.** Written by hand after three delegated attempts produced nothing (two watchdog stalls, one network error). **Its facts section was under-verified, and the adversarial pass below corrected eight of its claims — read that entry, not this one, for what the story now asserts.**

- 2026-08-19 — **Adversarial validation applied.** 10 ACs + blocking AC0 / 5 tasks / 20 subtasks — unchanged; every fix landed inside an existing AC, task or fact. **Eight criticals, five of them factual errors in the story's own verified-facts section.**

  **Corrections to claims the first draft got wrong:**
  1. **`IntegrationStatus.error` is a dead field.** The draft claimed it is "exactly where connection failures already land" and cited three lines for it. All three are **logger payloads inside catch blocks**; the only two `IntegrationStatus` literals (`useIntegrationStatus.ts:92-97`, `:124-129`) set `connected`/`authenticated`/`email`/`lastSync` and **never `error`**, and `IntegrationCard.tsx:33-42` short-circuits on `connected` before it would ever read `error`. AC4's negative fixture was therefore **true before any code is written** — a negative passing by construction. Fact 8 rewritten; AC4's negative replaced with one that can fail.
  2. **Two of five call sites were misclassified.** `GmailScanService.ts:430-437` and `GmailScanAdapter.ts:242-253` are both `private async requireAccessToken` that **throw a generic `Error`**, not "`ServiceResult` — code preservable". Consequently the draft's **fourth failure shape had zero members**, and **Task 4.2's "preserve the code" was unimplementable** at four of the six sites it named — those need a coded-error class or a `ServiceResult` refactor plus every consumer of the throw. 62.3 had already assigned this work here (`62-3:187`); the draft took its caller count and dropped its shape classification.
  3. **FR38 is 62.2's, not this story's.** The epic defines it at `:119` as the _connect-time_ success confirmation, with its AC in 62.2's section (`:466-470`); the 62.6 section (`:655-691`) contains no FR38 clause. Removed from the header and from Fact 4's framing. **AC7 survives on its own terms** as a deliberate scope addition, and the "62.6 only surfaces" line was reconciled with it.
  4. **AC7 was pinning a query no user can reach.** `getConsentHistory` has **no `src/renderer` consumer** — the shipped Audit Log UI goes through `AuditLogService.getAuditLog` → `buildQueryFilter` (`:363-368`), which builds the same `event_type`/`integration` filter, plus `countEntities` (`:162-165`) for pagination totals and `exportAuditLog`. Fact 4's blast radius widened; AC7 extended to the shipped path.
  5. **The "five → seven" amendment overstated the epic's error.** FR36 names five _modules_, one of which (`GmailHeaderEnvelopeStream`) contains **no** `getValidAccessToken` call at all, while omitting `GmailService`, which has two. By module count both sets are five. Restated as a **coverage-and-shape** correction: the epic points at a module with nothing to fix and misses the one 62.3 had to gate.
  6. **AC0 blocked on 62.4 for a reason no AC consumes.** No criterion here reads an Apple refusal code — AC5 derives state from the consent record "with no engine run involved". The real dependency is that **without 62.4 the card's signal would lie**: `appleConsentGate` fails open on absence today, so 62.6 would announce "blocked by consent" while Apple sync keeps running. Restated; 62.2 relabelled **transitive via 62.5**; the ordering string corrected to place 62.5 before 62.6.
  7. **The rendering target collapses states downstream.** `IntegrationCard.tsx:237-246` routes every connected integration into `ConnectedIntegrationButton`, whose root is a `<button>` (`:129-134`) containing an **unconditional** `<Badge>connected</Badge>` (`:141-143`). Asserting `consentBlocked` is not sufficient — the connected branch has no state slot — and placing the affordance inside that root **nests interactive content in a `<button>`**. Both now named, with the affordance required outside the button root.
  8. **Task 4.1's behaviour change reaches the plugin boundary and had no consumer.** The `null` is the declared type of `GmailHeaderStreamDeps.getAccessToken` (`:58-64`), so distinguishing refusal touches `iterate:82-86`, possibly `IEmailHeaderEmittingPlugin.emitHeaders()` in the pure-type file `plugins/core/types.ts:348-350`, and `runGmail` (`emailTagWorkflowHandlers.ts:93-103`) — none named in the draft. That path's only channel is the email-tag workflow IPC result, **not** the Integrations card, so its refusal signal is now explicitly scoped rather than implied to be rendered.

  **Also applied:** AC1 names `IntegrationCard` as its subject (its "not disconnected" discriminator passed trivially against a toast, which never carries that copy); AC2 names the connection-failure keys so pairwise distinctness is falsifiable; AC3 keeps only its genuinely new properties (the affordance targets _that integration's_ row, and the card re-polls via `loadAllStatuses`) since the refuse→grant→allow pin is 62.3 AC8's; AC5 pinned against a real `ConsentService` read rather than a mock; AC9's precedent corrected to a **text label** (`LinkedInCaptureConsentRow.tsx:119-131` marks its icons `aria-hidden`); Open Question 1 rephrased — the risk of allowlisting is **narrowing**, not widening, since queries that silently return everything today would start filtering; and two existing suites that **encode the bug and cannot go red** named (`ConsentService.test.ts:389-445` asserts its own mock's rows; `AuditLogService.test.ts:247-294` asserts only the filter object, never the result). Task 4.3 was flagged as orphaned from every AC.
