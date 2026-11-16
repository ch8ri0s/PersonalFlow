#!/usr/bin/env python3
"""PreToolUse hook (Edit|Write|MultiEdit): during a bug fix, fix the code, not the test.

OPT-IN via the environment variable CLAUDE_FIX_TASK:
  - unset / anything other than "1": the hook does nothing.
  - CLAUDE_FIX_TASK=1: edits to EXISTING test files are denied; creating NEW
    test files (e.g. a regression test) stays allowed.
Set it in the environment Claude Code is launched from, e.g.
  CLAUDE_FIX_TASK=1 claude "fix the dedup crash in ..."
Hooks inherit Claude Code's environment, so it applies to the whole session.

Test files: any path with a `tests` directory segment, or a file named
*.test.ts / *.test.tsx / *.spec.ts / *.spec.tsx.

Fails open: any internal error exits 0 with no output.
"""
import json
import os
import re
import sys

TEST_NAME = re.compile(r"\.(test|spec)\.tsx?$")

REASON = """CLAUDE_FIX_TASK=1: refusing to edit an existing test file: {path}

This session is a bug fix. Fix the production code so the existing test
passes; do not weaken, rewrite or delete the test that exposes the bug.
Adding a NEW test file (e.g. a regression test) is allowed.
If the test itself is genuinely wrong, stop and explain why to the user;
they can make that change or relaunch without CLAUDE_FIX_TASK=1."""


def is_test_file(path):
    parts = path.replace("\\", "/").split("/")
    return "tests" in parts[:-1] or bool(TEST_NAME.search(parts[-1]))


def main():
    if os.environ.get("CLAUDE_FIX_TASK") != "1":
        return
    data = json.load(sys.stdin)
    if data.get("tool_name") not in ("Edit", "Write", "MultiEdit"):
        return
    file_path = (data.get("tool_input") or {}).get("file_path") or ""
    if not file_path:
        return
    if not os.path.isabs(file_path):
        file_path = os.path.join(data.get("cwd") or os.getcwd(), file_path)
    if not is_test_file(file_path) or not os.path.exists(file_path):
        return
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": REASON.format(path=file_path),
        }
    }))


if __name__ == "__main__":
    try:
        main()
    except Exception:  # fail open on anything unexpected
        pass
    sys.exit(0)
