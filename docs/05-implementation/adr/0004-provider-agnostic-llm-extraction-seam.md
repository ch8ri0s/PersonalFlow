# ADR-0004: Provider-agnostic LLM extraction seam with typed-failure error model

**Status:** Accepted
**Date:** 2026-06-09
**PR:** #508

## Context

Both LinkedIn extraction surfaces — the Chrome extension and the contact-detail
tab's *Check-for-Updates* — share one CSS-selector extractor that reads ~4-10
flat, current-role-only fields and breaks on LinkedIn's deploy-time class-name
churn. Capturing the rich CRM signal (full experience history, education,
skills, about) reliably requires reading page *content* with an LLM rather than
DOM class names.

Wiring an LLM into the import path raises two architectural questions that
outlive this feature: (1) how is the model chosen without coupling the
extractor to a concrete provider or hard-coding a privacy decision, and (2) how
do LLM failures (offline model, malformed output, schema drift) avoid throwing
into the contact-import pipeline.

## Decision

Introduce an LLM-assisted extraction subsystem under
`src/services/kg/intelligence/linkedin/` built on two conventions:

1. **Narrow `{ chat() }` port.** `LinkedInProfileLLMExtractor` depends only on a
   one-method `ProfileChatPort`, not on `AIProviderManager`. The
   `LinkedInProfileEnricher` glue adapts `AIProviderManager.chat()` (which
   already honours the `ai.mode` setting) into that port. Model tier — local
   gemma-3-1b → bigger local Ollama → consented cloud — is therefore a
   **configuration choice, not a code change**, and the privacy decision lives
   at the wiring/UI layer, not in the extractor.

2. **Typed-failure error model (errors as values).** Every failure path returns
   a stable machine-readable code (`empty_input`, `llm_call_failed`,
   `no_json_in_response`, `invalid_json`, `schema_validation_failed`,
   `provider_unavailable`) instead of throwing. The extractor never throws into
   the import path; the enricher gates on provider availability and degrades to
   `provider_unavailable`.

LLM output is parsed by a string-aware, brace-balanced `extractJsonObject`
(tolerates fences/prose) and validated against a Zod `LinkedInRichProfileSchema`
whose **snake_case** keys map onto the existing import `contactDataSchema`
without a transform. The model output keys are pinned to a single
`LINKEDIN_RICH_PROFILE_KEYS` const so the prompt and schema cannot drift.

## Consequences

- Swapping or upgrading the model is an `ai.mode` config change; no extractor
  code touches a concrete provider. The same seam is reusable for any future
  AI-assisted intelligence feature.
- The import path is insulated from LLM flakiness — callers branch on typed
  codes rather than catching exceptions.
- Schema/prompt drift is structurally prevented (shared key const) and content
  fed to the model is length-capped so a large DOM can't blow the context window.
- The privacy invariant ("extraction stays local by default") is *not* enforced
  in this layer — it is delegated to the wiring/UI (deferred P3). A future cloud
  opt-in must add explicit consent at that layer; the extractor will route
  wherever `ai.mode` points.
- Landed unwired-to-UI (P1+P2 + glue) deliberately, so the live tab path
  (Stories 44.x) is not destabilised in one pass.

## Alternatives considered

- **Inject `AIProviderManager` directly** — rejected: couples the extractor to a
  30+ concern aggregate and makes the model choice a code dependency rather than
  a config one (same anti-pattern as the narrow-handler-service guidance).
- **Throw on extraction failure and catch upstream** — rejected: an LLM failure
  could abort a contact import; typed values keep the failure local and explicit.
- **Reuse the existing snake↔camel transform** — unnecessary: emitting
  snake_case from the schema maps onto `contactDataSchema` with zero transform.
