#!/usr/bin/env python3
"""PreToolUse hook (Edit|Write|MultiEdit): refuse edits to shipped migrations.

A migration under src/database/migrations/ that already exists on origin/dev
has run (or will run) on real databases, so it is fixed forward with a new
migration and never edited in place (src/database/CLAUDE.md). Creating a new
migration file stays allowed.

"Shipped" = the path exists in origin/dev (one `git ls-tree` call). When
origin/dev cannot be resolved, it falls back to "the path is tracked in HEAD".

Fails open: any internal error (bad JSON, git missing, unexpected input)
exits 0 with no output, which lets the normal permission flow continue.
"""
import json
import os
import subprocess
import sys

MIGRATIONS_DIR = "src/database/migrations/"
GIT_TIMEOUT_S = 2

REASON = """Refusing to edit a shipped migration: {rel}

This file already exists on {ref}, so it has run (or will run) on real
databases. Project rule (src/database/CLAUDE.md): "Fix shipped migrations
forward — never edit a migration that has run on any real DB; write a new one."

Way forward: create a NEW migration (npm run migration:create <name>, file
named YYYYMMDD000000-<name>.ts) that applies the correction on top of this one.
If the owner explicitly wants this file changed, they must edit it themselves."""


def git_ls_tree(repo_root, ref, rel):
    """Return True if rel exists in ref, False if not, None if ref is unusable."""
    proc = subprocess.run(
        ["git", "-C", repo_root, "ls-tree", "--name-only", ref, "--", rel],
        capture_output=True,
        text=True,
        timeout=GIT_TIMEOUT_S,
    )
    if proc.returncode != 0:
        return None
    return bool(proc.stdout.strip())


def main():
    data = json.load(sys.stdin)
    if data.get("tool_name") not in ("Edit", "Write", "MultiEdit"):
        return
    file_path = (data.get("tool_input") or {}).get("file_path") or ""
    if not file_path:
        return
    if not os.path.isabs(file_path):
        file_path = os.path.join(data.get("cwd") or os.getcwd(), file_path)
    file_path = os.path.normpath(file_path)

    marker = "/" + MIGRATIONS_DIR
    idx = file_path.rfind(marker)
    if idx < 0:
        return
    repo_root = file_path[:idx] or "/"  # checkout or worktree that owns the file
    rel = file_path[idx + 1:]
    if rel.endswith("/"):
        return

    ref = "origin/dev"
    shipped = git_ls_tree(repo_root, ref, rel)
    if shipped is None:
        ref = "HEAD"
        shipped = git_ls_tree(repo_root, ref, rel)
    if not shipped:
        return

    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": REASON.format(rel=rel, ref=ref),
        }
    }))


if __name__ == "__main__":
    try:
        main()
    except Exception:  # fail open on anything unexpected
        pass
    sys.exit(0)
