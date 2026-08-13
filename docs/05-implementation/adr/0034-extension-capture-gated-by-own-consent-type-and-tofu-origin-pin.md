# ADR-0034: Extension capture is gated by its own consent type and a trust-on-first-use origin pin

**Status:** Accepted
**Date:** 2026-08-10
**PR:** #756

## Context

The LinkedIn integration has two ingestion paths with very different governance maturity. The DMA connector (ADR-0030) carries a full `Consent` lifecycle — expiry, revocation, audit events, geo attestation. The Chrome-extension capture path, which reads the LinkedIn profile page the user is viewing and therefore carries *more* legal exposure, had **no consent record at all**: `LinkedInService` only writes a `linkedin_integration` consent inside its OAuth flow, and extension capture over the local HTTP server never requires that OAuth.

The same path also had no caller identity. `GET /api/linkedin/auth` returned the session token to **any** `chrome-extension://` origin, because the only allowlist (`PF_LINKEDIN_EXTENSION_IDS`) is unset by default and the extension ships unpacked with a per-install ID, so there is nothing fixed to ship as a default. Any installed extension holding `localhost` host permission could take the token and write contacts into the knowledge graph. Rate limiting is keyed on the socket address, so all loopback traffic shares one bucket and cannot distinguish identity.

Both gaps sit on the same request, but they answer different questions — *who is calling* and *may this call touch the knowledge graph* — and neither can substitute for the other.

## Decision

The local capture server's trust boundary is two independent, optional, fail-safe primitives.

- **Identity — trust-on-first-use origin pinning.** The first `chrome-extension://` origin to request a token is pinned and persisted; a different origin is refused with 403 and raises `linkedin:extension-approval-required`. Precedence is explicit in `evaluateExtensionOrigin`: env allowlist (authoritative, disables TOFU) → no pin store wired (legacy allow-all) → empty pin list (allow **and** claim the pin) → membership test. Pinning is silent for the normal single-extension case, preserving the unpacked-dev-build workflow.
- **Authorization — a consent type per ingestion path.** A new `linkedin_extension_capture` `Consent` entity, seeded **false** and revocable, scoped strictly to its own `consent_type`. It never reads or writes `linkedin_dma` or `linkedin_integration`; each connector owns its record end to end. The entity persists the plain-language disclosure and the data-category scope list, so the audit record carries what the user agreed to, not just a boolean.
- **Deny by default over the surface, not a path allowlist.** `enforceCaptureConsent` is called once, from `routeLinkedinApi`, covering the whole authenticated surface — so a future knowledge-graph route cannot ship ungated. Only `/health` and `/auth` stay open, because the extension must still be able to explain *why* capture is refused.
- **`grant()` is the only writer of `granted: true`,** reachable only from an explicit in-app opt-in. No read, hydration, or mere extension presence may create a consent record.
- **Every failure resolves to refusal.** An unreadable consent state, a non-array pin list, or a thrown read all mean "not granted" / "not pinned" — never "assume yes".
- **A refusal is a refusal, not an outage.** The 403 carries a stable machine-readable `consent_required` code; the extension surfaces it at profile-load time, preserves its queue, and hides Retry, because the app is reachable and refusing on purpose and no retry can ever succeed.
- **Both capabilities are optional members of `LinkedinApiHandlers`,** so a handlers object built without them behaves byte-for-byte as before.

## Consequences

- **One consent type per ingestion path is now the house rule.** Three LinkedIn consents coexist (`linkedin_dma`, `linkedin_integration`, `linkedin_extension_capture`); reconciling how they present in the privacy panel is follow-up work. A future connector adds a fourth rather than widening an existing one.
- **Deny-by-default at the router is the extension server's contract.** New `/api/linkedin/*` routes inherit the gate; opting one out is now the explicit, reviewable act.
- **Existing extension users go dark on upgrade** — consent is seeded false, so captures are refused until the user visits Settings. Intended fail-closed behaviour, but it needs a release note or a one-time prompt; today the only signal is an error in the popup after a capture is attempted.
- **Recovery from a wrong pin means editing settings by hand.** There is no un-pin path and no approve/deny UI yet; the `linkedin:extension-approval-required` event exists so one can be built without touching the server.
- **Residual risk, deliberately accepted:** the `Origin` check only binds browsers. Any native local process can forge a `chrome-extension://` origin. The other-extension vector is closed; "local malware owns the write path" is unchanged and needs a different primitive (e.g. an OS-keychain-bound handshake).

## Alternatives considered

- **Reuse `linkedin_integration` consent for capture.** Rejected: that consent is written inside the OAuth flow, which capture never requires, so it would be absent for every capture-only user — and where present, it would assert agreement to a different disclosure than the one capture needs.
- **Ship a fixed extension ID in the allowlist default.** Not available: the extension is loaded unpacked during development, so its ID is per-install. A shipped default would either be wrong for developers or hard-code a store ID that does not exist yet.
- **Gate by path allowlist instead of over the whole authenticated surface.** Rejected: an allowlist fails open for anything added later, which is exactly the class of mistake this closes.
- **Bind the extension with a stronger primitive than `Origin`** (per-install shared secret, OS keychain handshake). Not attempted here: it does not fit the token-fetch bootstrap as it stands, and the immediate, exploitable vector was *another extension*, which `Origin` does close. Left as follow-up.
