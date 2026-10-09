# Agent Instructions

> For architecture, conventions, commands, and git flow, see **`CLAUDE.md`** (and its nested guides under `src/**`); the review checklist is **`REVIEW.md`**. This file covers only issue tracking (beads) and session completion.

This project uses **bd** (beads) for issue tracking. Run `bd onboard` to get started.

## Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --status in_progress  # Claim work
bd close <id>         # Complete work
bd sync               # Sync with git
```

## Landing the Plane (Session Completion)

**When ending a work session**, you MUST complete ALL steps below. Work is NOT complete until `git push` succeeds.

**MANDATORY WORKFLOW:**

1. **File issues for remaining work** - Create issues for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **PUSH TO REMOTE** - This is MANDATORY:
   ```bash
   git pull --rebase
   bd sync
   git push
   git status  # MUST show "up to date with origin"
   ```
5. **Clean up** - Clear stashes, prune remote branches
6. **Verify** - All changes committed AND pushed
7. **Hand off** - Provide context for next session

**CRITICAL RULES:**

- Work is NOT complete until `git push` succeeds
- NEVER stop before pushing - that leaves work stranded locally
- NEVER say "ready to push when you are" - YOU must push
- If push fails, resolve and retry until it succeeds

Use 'bd' for task tracking

The GitHub-side Kanban pipeline (issue cards → `agent:<phase>` labels → `agent-dispatch.yml`) is documented in `docs/05-implementation/agentic-kanban-pipeline.md`; `bd` is not installed on its runners.

## Code Intelligence

This repo is indexed by **CodeGraph** (`.codegraph/`).

- One tool: `codegraph_explore` (MCP) or `codegraph explore "<question or symbols>"` / `codegraph node <symbol|file>` (shell).
- Reach for it before grep/find when locating code or checking who calls what: one call returns verbatim line-numbered source plus the call paths and blast radius.
- It reports what it found, not what it missed. For negative or exhaustive claims ("nothing else calls X", "this is dead"), confirm with grep before asserting.
- **Check freshness first.** The file watcher only runs while the CodeGraph daemon is alive, and it exits after 5 minutes idle — so anything landing while it is down (a `git pull`, another worktree, overnight work) is silently missed. A stale index does not error; it answers "no indexed file matches" for code that exists. Run `codegraph sync` (incremental, ~1s) after pulling or at session start; `codegraph status` shows the current state.
