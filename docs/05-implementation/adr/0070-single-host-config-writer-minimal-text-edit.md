# ADR-0070: One host-config writer, minimal text edit, never reserialize

**Status:** Accepted
**Date:** 2026-12-09
**PR:** #1166

## Context

PersonalFLOW must place its MCP server entry in a third-party assistant's config
file (Claude Desktop `claude_desktop_config.json`, Codex `~/.codex/config.toml`)
so the user does not hand-edit it. Those files belong to the user and to the
assistant: they carry other servers, comments, BOMs and formatting, and the
assistant may rewrite the file at any moment. Without a single owner, several
call sites (Settings, onboarding, future flows) would each grow their own
read-modify-write logic, and a parse-and-reserialize round trip would silently
destroy comments, ordering and unrelated entries.

## Decision

- Exactly one writer (AD-30) lives in `src/electron/mcp/hostConfig/` in the main
  process. It consumes the 92.1 host table and entry render and the 92.2 skills.
  Renderer access is a single typed IPC channel, `kg:settings:registerAssistant`
  (`{ host_id: 'claude-desktop' | 'codex-cli' }`), served by
  `assistantRegistrationHandlers.ts`.
- The entry is spliced in as a **minimal text edit**, never by reserializing the
  file. JSON uses `jsonc-parser` (validate strictly, then edit); TOML uses a
  purpose-built line scanner aware of multi-line strings/arrays, guarded by
  parse-only `smol-toml` passes before and after that assert only our table
  changed. The Codex CLI is not shelled out to.
- Writes are safe by construction: timestamped backup (newest 3 kept), temp file
  opened `wx` and fsynced, original mode preserved, atomic rename; re-runs are
  idempotent; an entry that vanishes after write (the assistant saved around us)
  yields `ENTRY_LOST_RESTART`. Symlinked, read-only, malformed, non-UTF-8 or
  unsupported-layout configs are refused with a retryable error carrying the path.
- Each step reports its own result code (`server`: `registered | up_to_date |
  already_present | failed{code}`; `skills`: `installed | up_to_date |
  one_step_left | skipped | failed`). The writer writes no consent state.

## Consequences

- Any new assistant host is added by extending the host table and one entry
  codec, not by adding another writer.
- Third-party config stays byte-for-byte intact outside our entry; the cost is
  two hand-maintained edit codecs (and the TOML scanner needs its own tests per
  edge case).
- Adds `jsonc-parser` and `smol-toml` as dependencies.
- Renderer result types currently live outside `src/shared/` (DW-900, closes with
  Story 92.5); detecting a `.mcpb` install in Claude Desktop is deferred (DW-901).

## Alternatives considered

- Parse, mutate, reserialize the config: rejected, loses comments and formatting
  and rewrites the user's file wholesale.
- Shelling out to the Codex CLI to register the server: rejected, adds a runtime
  dependency on an installed CLI and its behaviour.
- Per-feature writers in each caller: rejected by AD-30 (single writer).
