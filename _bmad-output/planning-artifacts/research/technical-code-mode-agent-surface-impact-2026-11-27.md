---
title: 'Technical research: Cloudflare Code Mode and the Agent Surface'
type: 'technical'
topic: 'Cloudflare Code Mode, Anthropic programmatic tool calling and tool search'
decision: 'Should PersonalFLOW adopt Cloudflare Code Mode, or change its MCP Agent Surface because hosts now run tools from code?'
source: 'native run (Claude Code session, quick preset)'
status: complete
preset: 'quick'
validation: 'light'
created: '2026-11-27'
updated: '2026-11-27'
claims_verified: 0
claims_primary_single_read: 14
claims_unverified: 6
---

# Technical research: Cloudflare Code Mode and the Agent Surface

**Decision this research serves:** Should PersonalFLOW adopt Cloudflare Code Mode, or change its MCP Agent Surface because hosts now run tools from code?

_How to read the flags:_ an unflagged claim was read once at the vendor's own page this run and not cross-checked. **(unverified)** means it comes from a search summary or a third-party write-up and the primary page was not opened. Nothing in this note was independently re-verified, so treat it as a quick scan, not a standard-preset study. Related study: `technical-local-first-mcp-host-compatibility-2026-10-03/research.md`.

## Executive summary

**No adoption, no architecture change. Two small follow-ups.**

1. **Code Mode's runtime cannot run in PersonalFLOW.** The only shipped executor uses Cloudflare's Dynamic Worker Loader, and the durable runtime needs a Durable Object [2][3][4]. No Node, Electron, QuickJS or isolated-vm executor is shipped or documented [4]. AD-21 forbids network listeners and the Zero-Cloud Profile (AD-27) rules out sending contact data through a cloud sandbox.
2. **The problem it solves is not ours.** Code Mode pays off when a catalog has hundreds or thousands of endpoints (Cloudflare's own API server: 2,500+ endpoints behind two tools) [7]. The PersonalFLOW agent catalog is about 15 tools (10 read, 4 write, 1 propose-only, counted in `src/mcp/catalog/entries.ts` and `relationshipEntries.ts` on 2026-11-27).
3. **Anthropic solved the same problem on the host side.** Tool search defers tool schemas and programmatic tool calling lets Claude call tools from a script [8][9][10]. An MCP server has nothing to implement, so Claude hosts get the benefit from our stdio server unchanged.
4. **Hosts running tools from code makes call bursts more likely.** One script can fire many calls with no model turn in between. The per-call pipeline of AD-22 and AD-25 already covers this; it deserves one explicit test (recommendation 1).
5. **The small-context gap from the October study remains.** Tool search is off in Claude Desktop's 3P mode and Ollama's default 4k context cannot hold the schemas (October study, sources [10] and [23] there). A slim discovery profile is the one idea worth borrowing (recommendation 2).

**Biggest caveat:** Cloudflare's Agents changelog was not read for 5–21 August and 12–30 September 2026, so a Code Mode release in those weeks would have been missed. No November 2026 release was found.

## 1. What Cloudflare Code Mode is today

- **Pattern.** The model writes one JavaScript async function that composes tools, and the function runs in a sandbox. The model sees a single outer tool, `codemode`, taking `{ code }` [2].
- **Discovery.** Inside the sandbox a `codemode` global offers `search(query)` and `describe(target)`. Each connector is a namespace such as `github.list_pull_requests()`. The full catalog stays out of the model's context [2].
- **SDK.** `@cloudflare/codemode` was rewritten on 2026-02-20 (v0.1.0) around an `Executor` interface described as runtime agnostic, with `DynamicWorkerExecutor` as the only built-in implementation [4]. Current docs use `createCodemodeRuntime({ ctx, executor, connectors })`, with `McpConnector` and `OpenApiConnector` [2][3].
- **Newest change found.** The 2026-07-22 release adds `execute()`, `search()` and `describe()` to the durable runtime handle so hosts that do not use the AI SDK, such as MCP servers, can call it directly. Search and describe results carry `requiresApproval: true` for protected methods [1].
- **Later mentions.** October and November 2026 changelog entries mention code mode only in passing (the browser tool no longer needs a `CodemodeRuntime` export; Pi's own code mode) [6].
- **Approvals.** A connector tool marked `requiresApproval` pauses the execution and records a pending action. Approving replays the code, with already-applied calls returning their recorded results. Rejecting ends the execution but does not undo earlier actions. Rollback is compensation, not a transaction [3].
- **Sandbox network.** `fetch()` and `connect()` are blocked unless a `Fetcher` is passed [2].
- **Limits.** Calls must run sequentially when an execution may pause, because `Promise.all()` can make the replay diverge. Durable values are capped at 1,000,000 serialized characters. `maxExecutions` defaults to 50 [3].
- **Status.** The docs call it experimental with possible breaking changes [2].
- **MCP 2026-07-28.** Cloudflare's post on the new spec (stateless, no `initialize` handshake) says nothing about code execution or tool search [5]. AD-21's requirement to serve that revision is unaffected.

## 2. Anthropic's equivalent

- **Code execution with MCP.** Anthropic's November 2025 engineering post describes the same pattern and names Cloudflare's Code Mode as a parallel finding (unverified) [8].
- **Programmatic tool calling.** Claude writes code in Anthropic's code execution sandbox that calls the developer's tools. It needs code execution tool version `code_execution_20260120` or later. A tool opts in through `allowed_callers`. Tools that come through the API's MCP connector (`mcp_toolset`) cannot use `allowed_callers` (unverified) [9][10].
- **Tool search tool.** Tools are marked for deferred loading and found on demand, in regex and BM25 variants (unverified) [10].
- **Claude Code.** Tool search is reported on by default for MCP tools (unverified) [11]. This matches what the Claude Code session that wrote this note observed: most MCP tools were deferred until searched for.

|                            | Cloudflare Code Mode        | Anthropic                          |
| -------------------------- | --------------------------- | ---------------------------------- |
| Where the code runs        | Cloudflare Workers sandbox  | Anthropic's code execution sandbox |
| Who implements it          | The server or agent builder | The host (the API or Claude Code)  |
| What an MCP server must do | Wrap itself in the runtime  | Nothing                            |

## 3. Fit with the PersonalFLOW architecture

- **AD-21 (stdio proxy, no network listeners).** A Workers-hosted runtime would need the Ledger Process reachable from the cloud. Not compatible.
- **AD-22 (one dispatch path).** A host script that chains calls still reaches the dispatcher once per call: Zod validation, rate limit, consent gate, tool, response filter, audit. Nothing is bypassed.
- **AD-23 (writes are proposals).** Code Mode pauses a script and replays it on approval. PersonalFLOW stores each write as a proposal reviewed later, so it has no replay-divergence problem and no partial-rollback problem. Our model is the safer of the two for contact data and should stay.
- **AD-25 (per-host, per-call consent).** A script cannot widen a grant, because the grant is read on every call.
- **AD-27 (profiles, Zero-Cloud).** The profile mechanism is the natural home for a slim tool set.

## 4. Recommendations

1. **Add a burst test for scripted hosts** (high confidence, small). One host session issues many read calls back to back: assert one audit row per call, the rate limit holds, and redaction applies to every response. Filed as DW-360 in `_bmad-output/implementation-artifacts/deferred-work.md`.
2. **Consider a slim discovery profile for small-context hosts** (medium confidence, not urgent). Two small tools (search the catalog, describe one tool) instead of every schema inline, declared through `--profile` (AD-27). Only worth building if the local-host tier from the October study goes ahead; needs its own spike to measure schema tokens against a 4k and an 8k context.
3. **Do not adopt `@cloudflare/codemode`** (high confidence). Re-open only if a non-Workers executor ships and the catalog grows by an order of magnitude.
4. **Keep the proposal-first write model** (high confidence). Do not move to pause-and-replay approvals.

## 5. Gaps

- Cloudflare Agents changelog unread for 2026-08-05 to 2026-08-21 and 2026-09-12 to 2026-09-30.
- Anthropic's own docs were not opened; section 2 rests on search summaries.
- No measurement of the catalog's schema size in tokens. The 15-tool count is a class-line count, and the October study counted 17 schemas.
- The exact TypeScript signature of Cloudflare's `Executor` was not confirmed.

## Appendix: sources

| #    | Used for                                                                 | Source                                                                                                                                | Published           | Read                | Confidence |
| ---- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------- | ---------- |
| [1]  | Latest Code Mode release, direct host APIs, `requiresApproval` in search | [Cloudflare changelog — MCP and Code Mode updates](https://developers.cloudflare.com/changelog/post/2026-07-22-mcp-codemode-updates/) | 2026-07-22          | 2026-11-27          | high       |
| [2]  | Pattern, `codemode` global, sandbox network, experimental status         | [Cloudflare docs — How Code Mode works](https://developers.cloudflare.com/agents/tools/codemode/how-it-works/)                        | modified 2026-10-12 | 2026-11-27          | high       |
| [3]  | Durable runtime, approvals, replay, limits                               | [Cloudflare docs — Code Mode durable runtime](https://developers.cloudflare.com/agents/tools/codemode/durable-runtime/)               | modified 2026-07-22 | 2026-11-27          | high       |
| [4]  | v0.1.0 rewrite, `Executor`, `DynamicWorkerExecutor`                      | [Cloudflare changelog — codemode SDK rewrite](https://developers.cloudflare.com/changelog/post/2026-02-20-codemode-sdk-rewrite/)      | 2026-02-20          | 2026-11-27          | high       |
| [5]  | MCP 2026-07-28 changes; silent on code execution                         | [Cloudflare blog — The next generation of MCP](https://blog.cloudflare.com/mcp-v2)                                                    | 2026-08-06          | 2026-11-27          | high       |
| [6]  | Oct–Nov 2026 passing mentions; partial read                              | [Cloudflare changelog — Agents](https://developers.cloudflare.com/changelog/product/agents/)                                          | rolling             | 2026-11-27          | medium     |
| [7]  | 2,500+ endpoints in about 1,000 tokens                                   | [Cloudflare blog — Code Mode: give agents an entire API in 1,000 tokens](https://blog.cloudflare.com/code-mode-mcp/)                  | 2026-02             | search summary only | medium     |
| [8]  | Anthropic's parallel pattern, names Code Mode                            | [Anthropic — Code execution with MCP](https://www.anthropic.com/research/code-execution-with-mcp)                                     | 2025-11             | search summary only | medium     |
| [9]  | Programmatic tool calling requirements                                   | [Claude docs — Programmatic tool calling](https://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling.md) | undated             | search summary only | medium     |
| [10] | Tool search variants, `allowed_callers`, `mcp_toolset` exclusion         | [Claude docs — Tool reference](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-reference)                          | undated             | search summary only | medium     |
| [11] | Claude Code tool search on by default                                    | [eSEOspace — MCP Tool Search and Code Mode Explained](https://eseospace.com/blog/mcp-tool-search-and-code-mode/)                      | undated             | search summary only | low        |
