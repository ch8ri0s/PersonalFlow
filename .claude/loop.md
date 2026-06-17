# .claude/loop.md

Watch the active PR's CI and keep it green. Follow the full procedure in
`.claude/prompts/ci-triage-loop.md`.

Charter (the prompt expands on each of these):

- Check the active PR. If CI is green and quiet, say so in one line and do nothing else.
- If CI is red: get the exact failing job/test from the CI log BEFORE debugging
  (logs are locked until the run completes), classify the cause
  (flake / unrelated-to-this-PR / infra-harness / real-and-ours), then push the
  smallest fix that makes it pass and resolve any review threads you addressed.
- Re-run a flake at most once before treating it as deterministic.
- Never touch files unrelated to the failing job. Never force-push. Never auto-merge.
- If the fix belongs on `dev` (infra/harness), put it there — don't bundle it onto a scoped branch.
