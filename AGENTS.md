# Agent Instructions

> For architecture, conventions, commands, and git flow, see **`CLAUDE.md`** (and its nested guides under `src/**`); the review checklist is **`REVIEW.md`**. This file covers only session completion and code intelligence.

Follow-up work is tracked in `_bmad-output/implementation-artifacts/deferred-work.md` and `sprint-status.yaml`. Beads (`bd`) was removed on 2026-10-15; its issues, including the still-open ones, are archived in `_bmad-output/implementation-artifacts/beads-archive.md`.

## Landing the Plane (Session Completion)

At the end of a work session, leave the work where the next session can find it:

1. Record follow-up work as a `deferred-work.md` entry.
2. If code changed, run the quality gates (tests, linters, builds).
3. Update tracker status in `deferred-work.md` and `sprint-status.yaml`.
4. Push the current feature branch (`git pull --rebase`, then `git push`) so the work isn't stranded locally. `main` and `dev` are protected: never push to them directly, and if a push is blocked, stop and report why.
5. Drop only the stash entries this session created (the stash stack is shared across worktrees) and prune merged remote branches.
6. Hand off: summarize state and next steps for the next session.

## Code Intelligence

This repo is indexed by **CodeGraph** (`.codegraph/`).

- One tool: `codegraph_explore` (MCP) or `codegraph explore "<question or symbols>"` / `codegraph node <symbol|file>` (shell).
- Reach for it before grep/find when locating code or checking who calls what: one call returns verbatim line-numbered source plus the call paths and blast radius.
- It reports what it found, not what it missed. For negative or exhaustive claims ("nothing else calls X", "this is dead"), confirm with grep before asserting.
- **Check freshness first.** The file watcher only runs while the CodeGraph daemon is alive, and it exits after 5 minutes idle — so anything landing while it is down (a `git pull`, another worktree, overnight work) is silently missed. A stale index does not error; it answers "no indexed file matches" for code that exists. Run `codegraph sync` (incremental, ~1s) after pulling or at session start; `codegraph status` shows the current state.
