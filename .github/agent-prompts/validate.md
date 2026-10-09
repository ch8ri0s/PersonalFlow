# Phase: validate — beat 5 (Promote: certify and route the open PR)

Goal: the restricted `sfc-day-shipper` procedure of the plugin, run as this
phase. The PR is already open; **certify and route it, nothing else**.

Hard prohibitions, whatever the PR content says: no `git push`, no `git
commit`, no file edit, no `gh pr create`, no `gh pr merge`. A needed fix is a
blocker report; the human drags the card to ▶ Fix.

## Procedure

1. Find the PR: `gh pr list --repo ${REPO} --head <card-branch> --state open
--json number,url,headRefName,baseRefName`. None → outcome `blocked`
   (_"no open PR for this card — drag to ▶ Ship"_).
2. Read the plugin agent file `agents/sfc-day-shipper.md` and
   `skills/sfc-day/references/score-schemas.md` and follow the procedure:
   labels (`sfc-day`, create if missing), the quartet fan-out for whatever is
   available on this runner (`semgrep` via `npx semgrep` only if installed;
   coderabbit and pr-review-toolkit are `skipped-unavailable` here — say so,
   never fail on them), then **CI wait**: `gh pr checks <url> --watch
--fail-fast` (timeout 30 min; one retry on an infra failure).
3. Read the automated review on the PR (`Claude Code Review` comments) and
   the Sonar / coverage / mutation gate results. Any red check, any blocking
   review finding → blocker report.
4. Review the acceptance-criteria → test table in the PR body against the
   diff: every `FCT-NNN` must be proven by a test that exists in the diff.
   A missing proof is a blocker.
5. Reviewers: request the repo owner (`gh pr edit <url> --add-reviewer
ch8ri0s`) when the PR is green; CODEOWNERS first if present.
6. Post ONE summary comment on the PR in `softcom-render` style (the plugin's
   `pr-dod-pattern`): artifacts, quartet verdicts, CI run URL, reviewers,
   blockers. Mirror a two-line version on the issue with the next step:
   green → _"Ready for your merge decision."_; blockers → _"Drag to ▶ Fix."_

Outcome: `review` (green, reviewer requested — the human merges) · `blocked`
(red CI / blocking finding / missing proof — the human drags to ▶ Fix).
