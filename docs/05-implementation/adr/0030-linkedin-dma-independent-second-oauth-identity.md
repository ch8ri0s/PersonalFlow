# ADR-0030: LinkedIn DMA as a fully independent second OAuth identity

**Status:** Accepted
**Date:** 2026-07-17
**PR:** #658

## Context

Epic 59 adds LinkedIn Member Data Portability (DMA) sync — a cloud API integration under the EU Digital Markets Act, only meaningful for EEA/CH users. PersonalFLOW already has a LinkedIn integration (the browser-extension capture path: `LinkedInService`, `LinkedInConnector`, `linkedinApiServer`, `linkedin:*` IPC channels, keychain account `personalflow-linkedin-oauth`). The DMA flow needs a different OAuth scope (`r_dma_portability_3rd_party`), a different consent lifecycle (expiring, revocable, geo-gated), and must not risk any behavioral change to the shipped extension path. The question was whether to extend the existing LinkedIn identity or build a parallel one.

## Decision

Model DMA as a **second, fully independent OAuth identity** living under `src/plugins/linkedin/dma/`, with every identifier duplicated in parallel rather than shared:

- **OAuth scope:** `r_dma_portability_3rd_party` only — no overlap with the extension flow's scopes.
- **Keychain service:** `personalflow-linkedin-dma-oauth` (constant `DMA_KEYCHAIN_SERVICE`), so DMA tokens never share a keychain entry with extension tokens and disconnecting one identity cannot delete the other's credentials.
- **KG markers:** separate `Integration` and `Consent` entities keyed `linkedin_dma`. Consent expiry is `min(provider lifetime, +365d)`.
- **Connector:** a distinct `LinkedInDmaConnector` registered under the name `linkedin_dma` in the connector registry, alongside (not replacing) the extension connector. Source records from the cloud API use a new `linkedin_api` connector value in `merge-source` types, distinct from extension-captured records.
- **IPC namespace:** new `linkedin:dma*` channels (`dmaGetStatus`, `dmaSetAttestation`, `dmaStartOAuth`, `dmaDisconnect`) registered through the same factory pattern via `registerLinkedInDmaHandlers`, from within `LinkedInPlugin.onLoad` — the plugin owns both identities but they share no channels.
- **Geo-gate enforcement:** eligibility is an explicit stored EEA/CH attestation checked in the main process inside `LinkedInDmaService.startDmaOAuthFlow`, before any OAuth work; the timezone hint is UI-advisory only. A direct IPC call cannot bypass the disabled renderer button.
- **Disconnect semantics:** DMA-only keychain deletion, consent revocation, and source-record deletion only with explicit user confirmation.

## Consequences

- The extension capture path is verifiably untouched (`git diff` on all extension files is empty), so DMA work carries zero regression risk to the shipped integration.
- One provider can now have multiple identities in the system; the pattern (separate scope + keychain service + Integration/Consent marker + connector name + channel namespace, all duplicated together) is the template for any future second identity of an existing provider. Sharing any one of those identifiers would cross-contaminate the identities (e.g. a shared keychain service would let one disconnect delete the other's tokens).
- Stories 59.2–59.4 (snapshot pull, diffing, cadence) build on this identity but remain gated on the live API validation spike (AC1), which requires human Developer Portal registration and a real consent grant. The empirical API contract fields in `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md` are deliberately blank until then.
- The Settings UI gains a DMA card driven by a single status channel that reports connection, consent, and eligibility together.

## Alternatives considered

- **Extend the existing LinkedIn identity** (add the DMA scope to the extension OAuth flow and reuse its keychain entry and connector): rejected because it couples a geo-gated, consent-expiring cloud scope to the always-available extension path, forces re-consent on existing users, and makes disconnect/revocation semantics ambiguous between the two capabilities.
- **Renderer-only geo-gating** (disable the connect button for non-EEA users): rejected — IPC channels are directly invocable, so the gate must live in the main-process service.
- **Building 59.2–59.4 against a guessed API shape** to ship the epic in one pass: rejected; each downstream story hard-fails without the spike's confirmed contract, and speculative pagination/field-mapping code against an unverified third-party API is exactly what the spike story exists to prevent.
