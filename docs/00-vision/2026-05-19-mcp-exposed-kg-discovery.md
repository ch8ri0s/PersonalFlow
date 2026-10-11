# MCP-Exposed Knowledge Graph — Discovery Doc

> **2026-05-19 update — post-review correction.** This discovery was written assuming MCP exposure was greenfield. **It is not.** A three-agent parallel review (`mcp-server-architect`, `personalflow-security-auditor`, `software-architect`) on 2026-05-19 found that PersonalFLOW already ships an MCP server at `src/mcp/` with 15 tools (including write tools — `add-contact`, `update-contact`, `add-note`, `merge-contacts`, `link-contacts`), wired through `McpAdapter` (`src/core/composition/adapters/McpAdapter.ts`), gated by the `mcp_enabled` settings flag (`src/services/kg/settings/appSettings/AppSettingsService.ts:483`, default `false`), with build pipeline (`build:mcp`) and launcher (`scripts/start-mcp-server.cjs`). Stories 32.1–32.6 and 30.5 already shipped this.
>
> The strategic framing below is still useful as the **product positioning** rationale ("PersonalFLOW as the memory layer for AI agents"). The technical "should we build it" question is moot — we already did. The actual work is **reform**: name the layer (`External Agent Surface` — see ADR-013), contract the tool scope (freeze write tools behind per-tool consent flags, default off), wire into PR #466 / #467 once they land, harden the security posture.
>
> **2026-10-04 update.** `merge-contacts` has been removed: it never completed a merge. While the app is open, the MCP server now opens the database read-only. See ADR-013, Amendment 2026-10-04.
>
> See companion artefacts produced from this discovery:
> - `docs/architecture-decisions/ADR-013-external-agent-surface.md` — layer naming + governance
> - `docs/05-implementation/2026-05-19-mcp-exposed-kg-architecture-spec.md` — architecture integration (sequencing, risks, layer model)
> - `docs/05-implementation/2026-05-19-mcp-exposed-kg-implementation-plan.md` — technical implementation (transport, SDK, tool schemas, lifecycle)
> - `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md` — threat model + mitigations + audit log spec

> Exploratory discovery for letting coding agents (Claude Code, Cursor, Continue, etc.) query the user's PersonalFLOW Knowledge Graph over MCP — strictly local, strictly read-only at v1. Inspired by [girard-g/polaris](https://github.com/girard-g/polaris), which exposes a Markdown-doc index to coding agents via stdio MCP. This doc explores whether the same pattern fits PersonalFLOW's KG and what the privacy, security, and product implications would be.

| Field | Value |
|---|---|
| **Date** | 2026-05-19 |
| **Status** | Reviewed; reframed as reform of existing surface (not greenfield) |
| **Type** | Exploratory / strategic |
| **Audience** | product-manager, software-architect, personalflow-security-auditor |
| **Outcome sought** | Go / no-go signal + scoped epic if go |

---

## 1. Problem & Opportunity

### The behaviour we're seeing in the market

Coding agents are moving from "execute commands inside a repo" to "be a personal assistant that knows about my world." The friction today: every agent re-derives context from scratch each session — re-grepping docs, re-asking the user "who at Stripe?", re-fetching contact lists from cloud CRMs.

Polaris solves this for one slice: project documentation. It bundles a local RAG index that any MCP-aware agent can query semantically. Result: agents stop wasting tokens grepping docs and start answering questions.

### Why PersonalFLOW is a natural fit

PersonalFLOW already has the asset Polaris had to construct from scratch: **a rich, structured, embedded, locally indexed graph of the user's professional network.** Entities, relationships, observations, embeddings, FTS — already there. All that's missing is the MCP server that fronts it.

The opportunity: **make PersonalFLOW the canonical "memory of who you know" that any AI agent on the user's machine can consult,** without that data ever leaving the desktop or touching a cloud.

### Concrete user journeys this would unlock

- _Drafting in Claude Code:_ "Reply to this email thread. Use the contact context for the sender." → agent calls `kg:search` for the sender, then `kg:get_entity` for full context (role, company, last interaction, shared connections)
- _Brainstorming in Cursor:_ "I'm pitching a Series B SaaS. Who in my network has done Series B fundraising at SaaS companies?" → agent runs a hybrid semantic + relational query
- _Background research before a call:_ "I have a call with Jane Doe in 30 min. Brief me." → agent pulls Jane's full KG context including the last 5 observations
- _Network introduction discovery:_ "Who do I know at companies in the LLM-infra space?" → agent traverses entity-type filters + relations

None of these require the data to leave the laptop. None require any new model or cloud dependency. All are friction we've watched users hit.

---

## 2. Strategic Fit

### Against PersonalFLOW's product principles

| Principle | Fit |
|---|---|
| **Relationship-First** | ✅ Strengthens it — the agent now has structured access to relationship context, not just contact data |
| **Privacy by Design** | ✅ Strengthens it — stdio MCP transport is loopback-only by design; data never leaves the OS process |
| **Intelligent Augmentation** | ✅ Direct expression — augments any AI agent, not just our own UI |
| **Seamless Integration** | ✅ Direct expression — works wherever the user already writes |

This is one of the few feature areas where every product principle is reinforced rather than traded against.

### Against the competitive landscape

CRM-side, none of the incumbents (HubSpot, Salesforce, Pipedrive, Attio, Folk, Clay) expose data over MCP. Their data is gated behind cloud APIs that require OAuth, paid plans, and rate limits. PersonalFLOW exposing local MCP is an asymmetric move only a local-first product can make.

The category PersonalFLOW would create: **"AI-native personal CRM."** Not "AI features inside a CRM" (everyone has those now) — but "the user's structured relationship memory, addressable by any agent the user trusts."

---

## 3. Technical Sketch (Not a Spec)

### Surface area at v1

Three read-only tools, mirroring Polaris's `search` / `index` / `status` trio:

| Tool | Input | Output | Backed by |
|---|---|---|---|
| `kg:search` | `{ query: string, top_k?: number, entity_types?: string[] }` | Ranked list of entity summaries (id, name, type, top properties, similarity) | `SearchServiceFacade.hybridSearch` (see PR #466) |
| `kg:get_entity` | `{ id: string, include_relations?: boolean, include_observations?: boolean }` | Single entity with optional 1-hop neighbours | `EntityServiceFacade.findById` + `RelationshipServiceFacade.getRelationsForEntity` |
| `kg:status` | none | Counts (entities by type, relations, observations), last-sync timestamps per integration, embedding coverage | `EntityServiceFacade` + `SystemHandlers` aggregates |

That's the v1 scope. No write tools, no merge, no delete. Read-only minimises blast radius and lets us learn before committing further.

### Transport

stdio JSON-RPC, exactly like Polaris (and the official MCP spec recommends for local servers). The MCP server lives inside the Electron main process — no separate binary, no port to open, no auth surface beyond OS process boundaries.

```json
// User's .mcp.json (or equivalent) - co-located with Claude Code config
{
  "mcpServers": {
    "personalflow": {
      "command": "/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW",
      "args": ["--mcp-serve"]
    }
  }
}
```

**Critical UX question:** does invoking the binary with `--mcp-serve` launch a headless side-process, or does it bus into an already-running PersonalFLOW window?

- Side-process: simpler isolation, but doubles the SQLite-open burden and risks read/write conflicts with the user's main app
- Bus into running app: cleaner, single source of truth, but requires the main app to be running for the agent to function

Recommendation: **bus into running app via a local Unix socket / named pipe, fall back to side-process if no main instance is running.** Existing `linkedinApiServer.ts` is the precedent for a similar local-port pattern, with session-token auth that we can reuse.

### What this is NOT

- Not a cloud API. Not even a localhost HTTP API. Just stdio JSON-RPC between the agent and PersonalFLOW.
- Not a write surface at v1. No "create contact" tool, no "merge" tool. Those raise irreversibility risks that need their own discovery.
- Not a generic plugin host. PersonalFLOW remains the canonical store; MCP is one consumer surface among many (UI, Chrome extension, IPC).

---

## 4. Privacy & Security Considerations

The whole proposition rests on this section being airtight. Polaris gets the privacy story easy because its data is "documentation that's already in the repo." PersonalFLOW's data is far more sensitive: contacts, notes, who-knows-whom relationships.

### The three threat models

**(A) The agent is benign but stores its conversations in the cloud.**
Most agents do. Even with stdio MCP, an answer like "Jane Doe (jane@acme.com, mentioned in note from 2024-11-12 'discussing potential acquisition')" becomes a row in a third-party conversation log. **Mitigation candidates:**
- Tool results return entity IDs + summaries by default; full property dumps require an explicit user-visible consent (system tray notification + "Allow personalflow:kg:get_entity?" prompt the first time per session)
- Configurable redaction rules per entity type (e.g. "never expose email addresses to MCP")
- Audit log of every MCP query (queryable from the UI; "what did the agent ask about?")

**(B) The agent is malicious or compromised.**
Prompt injection from emails the user pastes, malicious tool definitions from a hostile MCP server in a parallel slot, supply-chain compromise of the agent binary. **Mitigation candidates:**
- Per-tool rate limits (e.g. `kg:get_entity` capped at 30/min)
- Sensitive-entity classification: contacts/companies marked "sensitive" in PersonalFLOW are never returned to MCP without per-call confirmation
- Tool-result watermarking: every MCP response includes a "via personalflow-mcp" marker so user can detect data exfiltration in conversation logs

**(C) Multiple users / multi-tenant edge cases.**
PersonalFLOW is single-user today. Future household / family scenarios aren't on the roadmap but: if a shared OS account ever runs PersonalFLOW, the MCP socket inherits OS-level access only. Document this explicitly.

### Security review gates

- [ ] **personalflow-security-auditor** must sign off on the transport choice (Unix socket vs. named pipe vs. stdio) and the auth model
- [ ] Threat model exercise: write down the top 5 attack scenarios (prompt injection through observations field, replaying tool responses, MCP-server-impersonation, etc.) and the mitigation for each
- [ ] Default-deny posture: a fresh install does **not** advertise the MCP server; user must opt in from Settings (mirroring the LinkedIn extension setup flow)

---

## 5. Product Considerations

### Positioning

If we ship this, the marketing/positioning shift is real: PersonalFLOW becomes "the privacy-respecting memory layer for your AI agents," not just "a privacy-respecting CRM." That repositions us against MCP-server ecosystem players (Anthropic's reference servers, Anthropic-curated Claude Code marketplace, Block's Goose, etc.) — most of whom are not personal-data-focused.

### Adoption path

1. Power users (Claude Code / Cursor heavy) discover it through the Settings → Integrations panel
2. Word-of-mouth and demos in AI-tooling communities (HN, Twitter/X, agent-builder Discords)
3. Eventually: official entries in the Anthropic Claude Code MCP marketplace and Cursor's MCP catalog

### Pricing / commercial implications

- Free for all users (consistent with our positioning; nobody pays for "a feature that lets other software you already paid for read your data more efficiently")
- Could become a wedge for a future Pro tier (e.g. "Pro: write-back via MCP + audit retention >30 days")
- Does **not** affect any of our existing pricing rails

### Risks to product

| Risk | Severity | Mitigation |
|---|---|---|
| User confused about what "MCP" is and never enables it | Medium | Settings UX shows a 30-second demo video and a "test connection" button |
| Agents over-fetch data and trigger user concern | High | Audit log + redaction defaults (see §4) |
| Negative press from a publicised exfiltration incident | High | Default-deny, per-session consent prompts, signed marker on responses |
| Feature is "too technical" and undermines the simple positioning | Medium | Hide behind a Settings panel labelled "Connect your AI assistant" — not "MCP Server" |

---

## 6. Effort & Sequencing

### Order-of-magnitude effort

- **Phase 1: stdio MCP server with 3 read-only tools, default-off** — 2 sprints (a backend engineer + a security review pass)
- **Phase 2: audit log + redaction rules + Settings UX** — 1 sprint
- **Phase 3: integration testing with Claude Code, Cursor, Continue** — 0.5 sprint
- **Phase 4 (deferred): write tools (`kg:create_observation`)** — requires its own discovery doc; not in v1

Total v1: ~3.5 sprints. Not trivial but not enormous.

### Dependencies on other in-flight work

- Hybrid search (`docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md`) — would dramatically improve `kg:search` quality. Not a hard dep but the right pairing.
- sqlite-vec native KNN (`docs/05-implementation/2026-05-19-sqlite-vec-native-knn.md`) — important for `kg:search` latency once an agent calls it dozens of times per session.

Sequencing recommendation: ship both prerequisites first; ship MCP server third.

---

## 7. Open Questions

1. **One binary or two?** Embedded MCP server in the Electron main process, or a separate `personalflow-mcp` CLI binary that talks to the main app via a local socket? Trade-offs in §3.
2. **Is `kg:search` the right primary tool, or should we expose a richer query DSL?** Polaris exposes only `search`. The KG could expose `kg:traverse` for relationship-based queries ("contacts at companies in industry X"). Start narrow.
3. **Auth between MCP server and agent?** stdio inherently scoped to the launching process; do we need anything beyond that? (Likely no for v1.)
4. **What's the right default for `top_k`?** Polaris defaults to 5 and recommends agents start at 2 and escalate. Same heuristic likely applies.
5. **Do we publish reference prompts / system instructions for agents using the server?** Polaris ships an `instructions` block in its initialise response saying "Prefer `search` over grep." Equivalent for us: "Prefer `kg:search` over asking the user 'who is X?'."
6. **Telemetry?** If we add a "savings" command like Polaris's, it's strictly local — but should we even surface it? Possibly yes for the Settings UI ("PersonalFLOW answered 47 of your agent's queries this week — no data left your machine").

---

## 8. Recommendation

**Soft go, conditional on prerequisites and security gate.**

- Build the two infrastructure prerequisites first (hybrid search, sqlite-vec native KNN). These have value standalone — they're not throwaway investment if MCP-exposed KG never ships.
- In parallel, run a security review on the proposed transport and authorisation model. The privacy section is the highest-risk part of this idea; if it doesn't survive scrutiny, the whole proposition collapses.
- If security review passes, scope an epic for v1 (read-only, 3 tools, default-off, audit log, Settings UX).
- If security review surfaces blockers, **shelve the idea publicly** rather than build something halfway. The repositioning bet only works if we get the privacy story 100% right.

### What I would not do

- Don't build write tools in v1. The reversibility cost (an agent deleting a contact, merging the wrong duplicates) is enormous and the user benefit at this maturity is small.
- Don't expose this as an HTTP API. stdio MCP is the right transport for local-first; any HTTP surface would invite "I'll just hit it from a webhook" patterns we'd then have to defend.
- Don't ship without a real audit log. The first time a user asks "what did the agent see about my contacts?" and we can't answer, trust evaporates.

---

## 9. Next Steps If Approved

1. personalflow-security-auditor review of §4 (threat model + transport choice). Output: signed-off design or red lines.
2. product-manager writes a one-page positioning brief: "PersonalFLOW: the local memory layer for AI agents." Test with 5 power users.
3. architect produces a real implementation spec (this doc is exploratory; the spec lives in `/docs/04-specification/` once shape is locked).
4. Backend engineer scopes the prototype (stdio MCP server, 1 tool: `kg:status`). Land behind a settings flag in a `feature/mcp-exposed-kg-v1` branch.
5. Iterate to v1 scope: 3 tools + audit log + Settings UX.

---

## 10. References

- Polaris MCP server design: <https://github.com/girard-g/polaris/blob/main/docs/mcp-server.md>
- MCP specification: <https://modelcontextprotocol.io/>
- Companion implementation plans:
  - `docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md`
  - `docs/05-implementation/2026-05-19-sqlite-vec-native-knn.md`
- Existing local-server precedent in PersonalFLOW: `src/electron/linkedinApiServer.ts` (session-token auth pattern)
- Product vision baseline: `docs/00-vision/product-vision.md`
