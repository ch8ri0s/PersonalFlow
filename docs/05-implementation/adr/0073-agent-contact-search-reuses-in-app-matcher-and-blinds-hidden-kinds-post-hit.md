# ADR-0073: Agent contact search reuses the in-app matcher and blinds hidden detail kinds after the hit

**Status:** Accepted
**Date:** 2026-12-11
**PR:** #1196

## Context

The MCP tool `find-contacts` (`AgentReadService.searchContacts`) had its own matching path, so it drifted from in-app search. Phone numbers in other formats were missed, and so were partial emails. FR-L23 (Story 90.6) requires assistants to find the same contacts as in-app search, minus the contacts outside the agent scope.

Two problems showed up once the paths were joined:

- The scoped phone leg of `ContactPhoneRepository` filtered only the owning contact by agent scope. A Sensitive Phone, or one shared with a Sensitive contact, could still act as a match key.
- An assistant whose redaction settings hide phones or emails could still search by a number or an address, and a hit told it that a contact has that detail. Three attempts to strip phone runs and `@` tokens from the query were each bypassed: FTS and its LIKE fallback read the whole `properties` JSON, so local parts, split digit groups and padding still matched.

## Decision

1. **One matcher.** Agent contact search delegates to the in-app deterministic matcher (`SearchService.searchContacts` → `ContactLookupService`) with `entity_types: ['Contact']` and the agent scope, then applies the D2 company rule. There is no semantic or NL fallback. A blank query keeps the existing listing.
2. **Scope every joined entity.** A scoped lookup leg applies the agent-scope clause to the satellite entity it matches through (Phone, Email) as well as to the Contact.
3. **The search honours the redaction settings.** The catalog passes the call's redaction settings to the handler as `filter_settings` (`registerCatalog` and the ledger dispatcher). For a hidden kind, the satellite leg is skipped, and every text-leg hit is checked again by `src/services/kg/contacts/contactDetailBlind.ts`: each query token must still match the contact's values after blinding (by key at every depth, by content, values only, tokenized as FTS5 `unicode61`). Query cleaning stays as a second layer only.
4. **One detector.** The email and phone detector (`textCarries`) moves to `src/shared/agentSurface/textDetectors.ts`. Search blinding and the MCP response filter both import it, and `responseFilter` re-exports it.
5. **Fail closed.** A call with no settings, or one set to Summaries Only, matches neither phones nor emails. In-app search is unchanged, because the blinding options are opt-out.

## Consequences

- An in-app search change reaches assistants with no extra work. Parity is pinned by `findContactsParity.test.ts`, which runs on real SQLite with imported contacts and checks that tool ids equal in-app ids minus out-of-scope ones.
- Intended behaviour change: mid-word substrings (`son` → `Johnson`) no longer match for assistants, because the in-app matcher matches word prefixes.
- Any new agent-facing search leg has to scope every joined entity and respect the hidden-kind blinding. Any new detail kind that redaction hides needs a matching detector and blinding key in the shared module.
- Post-hit filtering is applied after the SQL limit, so a heavily blinded result set can come back short of the limit (see also DW-1140).

## Alternatives considered

- **Clean the query only** (drop phone runs and `@` tokens): rejected. This is a parser differential that was bypassed three times (local parts, split digit groups, padding), because the index reads the full properties JSON.
- **A separate detector for search**: rejected. Search and redaction would drift on what counts as an email or a phone.
- **Keep a dedicated agent matcher**: rejected. It caused the parity gap this decision closes.
