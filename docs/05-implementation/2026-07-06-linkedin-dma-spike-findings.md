# Story 59.1 — LinkedIn DMA Validation Spike Findings

**Status: BLOCKED — pending human execution.** The spike (AC1 / Task 1) requires a
real LinkedIn Developer Portal registration and a live human OAuth consent grant.
Neither can be performed or fabricated in an automated development environment, so
**this document records no empirical findings and no go/no-go verdict**. Every
"finding" field below is intentionally left unanswered until a human runs the spike.

## Why this is blocked

AC1 requires, from a **real working token** against `memberSnapshotData`:

- registering access to the **"Member Data Portability API (3rd Party)"** product
  on a LinkedIn app (self-serve vs. review is itself one of the questions),
- a **live OAuth consent screen** completed by a human LinkedIn member granting
  `r_dma_portability_3rd_party`,
- real API responses to observe headers, field coverage, and quota behavior.

There are no LinkedIn developer credentials in this environment and a consent
grant is inherently a human action. Inventing values here would poison Stories
59.2–59.4 with fabricated facts — the exact failure mode the spike exists to
prevent.

## What a human must do to unblock (checklist)

1. **Register the API product.** In the LinkedIn Developer Portal, request the
   "Member Data Portability API (3rd Party)" product for the PersonalFLOW app.
   Record whether access was granted self-serve or required app review, and how
   long it took (screenshots/notes).
2. **Complete a live OAuth grant.** Run the DMA connect flow (implemented in this
   story: Settings → LinkedIn Data Portability) or a manual OAuth run requesting
   ONLY `r_dma_portability_3rd_party`, and complete the consent screen as a real
   EEA/CH member.
3. **Call the snapshot endpoint once.**
   `GET https://api.linkedin.com/rest/memberSnapshotData?q=criteria&domain=CONNECTIONS`
   with candidate `LinkedIn-Version` values (e.g. current `YYYYMM` values) until
   one returns 2xx. Record:
   - (a) the **working `LinkedIn-Version`** header value, and whether
     `X-RestLi-Protocol-Version: 2.0.0` is required;
   - (b) the actual **CONNECTIONS response shape and field coverage** — which of
     {full name, current company, current position/title, profile URL,
     connected-since} are present vs. absent;
   - (c) **quota/rate-limit behavior** — per-day cap, page size, throttling
     signals (429s, headers) observed empirically;
   - (d) the **consent lifetime** LinkedIn returns and how expiry is signaled
     (token TTL vs. a distinct consent expiry).
4. **Fill in the "Findings" section below**, record a **go / re-scope decision**,
   and get the doc reviewed. Only then may 59.2 (snapshot pull), 59.3 (diff), and
   59.4 (scheduler) implementation be merged.

## Findings (to be completed by the human spike run)

| Question | Answer |
| --- | --- |
| Self-serve or app-review required? | _pending_ |
| Working `LinkedIn-Version` header | _pending_ |
| `X-RestLi-Protocol-Version` required? | _pending_ |
| CONNECTIONS field coverage (name / company / position / profile URL / connected-since) | _pending_ |
| Quota / page size / throttling behavior | _pending_ |
| Consent lifetime returned by LinkedIn | _pending_ |
| **Go / re-scope decision** | _pending — no verdict recorded_ |

## Interim implementation defaults (Tasks 2–6, shipped in this story)

The consent-flow scaffolding that does not depend on unconfirmed API facts was
implemented in parallel, as the story's Dev Notes permit. Where the spike was
supposed to decide something, the following **provisional defaults** were
implemented and must be **reconciled against the real spike findings**:

1. **Geo-gate signal (AC5): explicit user attestation, enforced in the main
   process.** The user checks "I am in the EEA or Switzerland"
   (setting `linkedin_dma_geo_attestation`); without it, the main process refuses
   to start DMA OAuth — even via direct IPC invocation. A soft timezone hint
   (`Intl.DateTimeFormat().resolvedOptions().timeZone` starting with `Europe/`)
   is surfaced as a pre-fill/hint only — it is never the enforcement signal
   (note: some EEA zones such as `Atlantic/Reykjavik` or `Atlantic/Canary` do not
   match the hint; attestation still works there). Rationale: the DMA
   data-portability right is the user's to assert; attestation is the
   compliant-and-simple default the story's Dev Notes recommend. **Confirm or
   revise once the spike runs.**
2. **Consent lifetime (AC3): LinkedIn's lifetime is unconfirmed, so
   `expires_at = granted_at + 365 days`.** The computation is already
   `min(linkedInLifetime, granted_at + 365d)` — a `TODO(59.1-spike)` marks where
   the real lifetime plugs in once known (`dmaConsent.ts`).
3. **No validation ping (AC8).** The optional single `memberSnapshotData`
   validation call was omitted entirely: without a real token it could only ever
   exercise the error path, and a hardcoded unverified `LinkedIn-Version` header
   would masquerade as a tested constant. The first real call against the API is
   the human spike's step 3 above; the first production call is Story 59.2.

## Gate status for downstream stories

**Stories 59.2, 59.3, and 59.4 remain gated.** No snapshot pull, diff, or
scheduler code may merge until the Findings table above is completed from a live
run and reviewed (Epic 47 / Story 52.1 gate discipline).
