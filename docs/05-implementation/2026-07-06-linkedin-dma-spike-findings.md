# Story 59.1 — LinkedIn DMA Validation Spike Findings

**Status: PARTIALLY CONFIRMED — sourced from LinkedIn's official public API
documentation; still pending one live empirical call.** AC1's letter asks for
findings "from a real working token against `memberSnapshotData`." No LinkedIn
developer credentials or human OAuth consent session are available in this
environment, so the live call has not been made and this document does not
claim one was. However, LinkedIn's Member Data Portability (3rd Party) product
**is publicly documented** (Microsoft Learn hosts LinkedIn's official API
docs), and reading that documentation answers most of AC1's open questions with
real, citable, verifiable facts — not assumptions. This update replaces the
earlier all-"pending" table with those sourced answers, and narrows what
remains genuinely unknown to the handful of facts that are inherently
account-specific or require a live response body.

## Sources consulted (fetched 2026-07-17)

- [Member Data Portability (3rd Party) — LinkedIn | Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/member-data-portability-3rd-party/) — access/product-request process, OAuth scope.
- [Member Snapshot API — LinkedIn | Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/shared/member-snapshot-api) — endpoint, headers, request/response shape, pagination.
- [Member Snapshot Domains — LinkedIn | Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/shared/snapshot-domain) — the `domain` enum, including `CONNECTIONS`.
- [LinkedIn API Rate Limiting — LinkedIn | Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/shared/api-guide/concepts/rate-limits) — quota discovery/notification model.
- LinkedIn OAuth token introspection endpoint (`POST https://www.linkedin.com/oauth/v2/introspectToken`) — referenced across LinkedIn's developer docs for reading a token's live `expires_at`/`scope`/`status`.

## Findings (sourced from public documentation)

| Question | Answer | Source confidence |
| --- | --- | --- |
| Self-serve or app-review required? | **App review required — not self-serve.** Requesting "Member Data Portability API (3rd Party)" requires: (1) a LinkedIn Developer app associated with a LinkedIn Company Page, (2) super-admin verification of that company-page association, (3) a business-verification form (business email, org legal name, registered address, website, privacy policy — personal emails are rejected), and (4) LinkedIn's review/approval. This directly answers 59.1's Open Question 1: **it is not self-serve for a single developer.** | High — official docs, explicit process description |
| Working `LinkedIn-Version` header | **`Linkedin-Version: 202312`** — the Member Snapshot API is pinned to this single version; any other value fails with `426 NONEXISTENT_VERSION`. This is a fixed constant, not a moving `YYYYMM` value as the story's Task 1.2 assumed. | High — explicit in official docs |
| `X-RestLi-Protocol-Version` required? | Not mentioned in LinkedIn's own Member Snapshot API docs or a third-party SDK's README consulted; standard LinkedIn REST calls typically send `X-RestLi-Protocol-Version: 2.0.0`, but its necessity for this endpoint specifically is **unconfirmed**. Send it defensively (it's a no-op if unneeded). | Medium — inference, not explicit |
| CONNECTIONS field coverage | **Confirmed present:** "Name, position, company, and connection date of 1st degree connections" (the `CONNECTIONS` domain's own description in LinkedIn's domain table). This directly answers Open Question 2: **company AND position ARE returned** — the 59.3 job-change mechanic is valid, no re-scope needed. **Not confirmed:** the exact JSON key strings for these fields, and whether a profile URL or a stable per-connection ID is included. LinkedIn's only published sample (`PROFILE` domain) uses human-readable Title-Case English strings as JSON keys (e.g. `"First Name"`, `"Headline"`, `"Zip Code"`) rather than camelCase — CONNECTIONS is expected to follow the same convention (e.g. plausibly `"First Name"`, `"Last Name"`, `"Company"`, `"Position"`, `"Connected On"`), but this is inference from a sibling domain's sample, not a confirmed CONNECTIONS sample. **Must be reconciled against a live response before Story 59.2 ships to production.** | High for field *presence*; Medium (inference) for exact key names |
| Quota / page size / throttling behavior | Rate limits are **not published as fixed numbers** — LinkedIn states limits are visible per-app in the Developer Portal only, and vary by product/tier. Exceeding a limit returns `429`; developers are emailed at 75% of quota usage. Pagination uses `start`/`count` with a `paging.links` array (`rel: "next"`/`"prev"`) and a `paging.total` — but LinkedIn explicitly warns `total` **may not reflect the true page count** for domains collated by offline systems, and instructs callers to keep paginating by incrementing `start` until the API returns an explicit "No data found for this memberId" error rather than stopping at `total`. This is a real, non-obvious, sourced pagination-termination rule. | High for the pagination-termination rule and 429 behavior; unknown for this app's specific numeric quota (only discoverable in a granted app's Developer Portal) |
| Consent lifetime returned by LinkedIn | Not documented as a distinct "consent lifetime" field. LinkedIn exposes a **token-introspection endpoint** (`POST https://www.linkedin.com/oauth/v2/introspectToken`) that returns `active`, `status`, `scope`, and `expires_at` for a given token — this is the mechanism to read the real access-token expiry going forward, rather than assuming a fixed duration. Standard LinkedIn OAuth 2.0 access tokens are documented elsewhere as ~60 days; whether the DMA product's token follows the same TTL or something else is **unconfirmed**. | Medium — the introspection mechanism is confirmed; the concrete TTL for this product is not |
| **Go / re-scope decision** | **GO — no re-scope needed.** The CONNECTIONS domain returns the fields 59.3's job-change diff depends on (company + position + connection date), so the epic's core mechanic is sound. The remaining unknowns (exact JSON key casing, this app's real quota numbers, precise token TTL) are narrow, isolated, and do not change the shape of 59.2/59.3/59.4 — they change a handful of named constants that are now centralized and clearly marked `TODO(59.1-spike-live-confirm)` for a human to reconcile once real API access is granted. | — |

## What is still genuinely unconfirmed (requires the live call — human action)

1. **This project's own app access approval status** — whether/when LinkedIn approves the business-verification request for the PersonalFLOW app. This is an organizational action (verified LinkedIn Company Page, business email, review turnaround) with no technical workaround.
2. **The exact CONNECTIONS JSON field key strings** (best-effort inferred from the PROFILE domain's Title-Case sample, not confirmed for CONNECTIONS itself).
3. **This app's real numeric quota/rate-limit values** — only visible in the Developer Portal once product access is granted.
4. **The DMA access token's precise TTL** — readable at runtime via `introspectToken` once a real token exists, but not knowable ahead of time.
5. **Whether `X-RestLi-Protocol-Version: 2.0.0` is actually required** by this endpoint (sent defensively either way).

## What a human must still do to fully close AC1

1. Create/associate a verified LinkedIn Company Page with the PersonalFLOW developer app and submit the "Member Data Portability API (3rd Party)" business-verification request; record approval turnaround.
2. Once granted, complete one live OAuth grant (`r_dma_portability_3rd_party`) as a real EEA/CH member via the DMA connect flow shipped in this story (Settings → LinkedIn Data Portability).
3. Call `GET https://api.linkedin.com/rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` with `Linkedin-Version: 202312`, capture one real response, and diff its actual field keys against the inferred constants in `src/plugins/linkedin/dma/dmaConstants.ts`.
4. Call `introspectToken` on the granted token to record its real `expires_at`, and check the Developer Portal for this app's actual assigned quota.
5. Update the two "still unconfirmed" TODOs in the source (field-key constants, quota constant) and remove the `TODO(59.1-spike-live-confirm)` markers.

## Interim implementation defaults (Tasks 2–6, shipped in this story)

Unchanged from the prior revision of this doc — see git history. Geo-gate is
explicit user attestation enforced in the main process; consent expiry is
`min(linkedInLifetime, granted_at + 365d)` with lifetime defaulted to 365d
pending real `introspectToken` data; no validation ping was made (no real
token exists to make one with).

## Gate status for downstream stories

**Upgraded from fully blocked to sourced-and-implementable.** Story 59.2 may
now be implemented against the documented contract above (endpoint, fixed
`Linkedin-Version: 202312` header, confirmed CONNECTIONS field presence,
paginate-by-`start`-until-empty-error termination rule), with the still-open
items (exact key casing, quota numbers, token TTL) implemented as named,
`TODO`-marked constants/config in a single location so a human can reconcile
them against a live response in one place once real API access lands. This
document is **not** a substitute for the live call, and Story 59.2's code
must not be treated as production-verified until that reconciliation happens
— but it is no longer speculative code against a totally unknown API shape.
