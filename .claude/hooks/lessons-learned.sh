#!/usr/bin/env bash
# PostToolUse hook: after `gh pr create`, capture non-obvious lessons into memory.
#
# Input: JSON on stdin with shape:
#   { "tool_name": "Bash", "tool_input": {"command": "..."}, "tool_response": {...} }
#
# Scoped by the `if: "Bash(gh pr create*)"` filter in settings.json, but we still
# defensively verify we have a PR URL in the output before doing anything.

set -euo pipefail

PROMPT_FILE="/Users/olivier/Projects/PersonalFlow/.claude/prompts/lessons-learned.md"

# Read stdin once — hook input is a single JSON object
INPUT=$(cat)

# Pull the combined stdout/stderr from the tool response (field names vary slightly
# across Claude Code versions; try the common ones).
OUTPUT=$(printf '%s' "$INPUT" | jq -r '
  .tool_response.stdout // .tool_response.output // .tool_response.content // ""
' 2>/dev/null || true)

# Extract the first GitHub PR URL. If none, exit silently — not every `gh pr create`
# succeeds, and we only want to log lessons for actual PR creations.
PR_URL=$(printf '%s' "$OUTPUT" | grep -oE 'https://github\.com/[^/[:space:]]+/[^/[:space:]]+/pull/[0-9]+' | head -1 || true)
[[ -z "$PR_URL" ]] && exit 0

# Run the analysis in the background so the hook returns immediately and never
# blocks the user's shell. Failures are swallowed — a flaky memory write must
# never break the PR workflow.
(
  claude --print \
    --append-system-prompt "$(cat "$PROMPT_FILE")" \
    "PR just created: $PR_URL" \
    >/dev/null 2>&1 || true
) &

exit 0
