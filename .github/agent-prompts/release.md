# Phase: release — cut a Git Flow release from `${BASE_BRANCH}`

Goal: a release card (`release-card` label, title `release vX.Y.Z`) becomes an
open `release/vX.Y.Z` → `main` PR with the version bump and the changelog,
ready for the human to merge and publish. Publishing the GitHub release is
what triggers the packaging jobs in `optimized-unified-ci-cd.yml`; you never
publish it.

Precondition: title matches `release v<MAJOR>.<MINOR>.<PATCH>[-pre.N]` and is
newer than the latest tag (`git describe --tags --abbrev=0`). Otherwise
outcome `blocked` with the suggested version computed from the commits since
the last tag (BREAKING → major, feat → minor, else patch).

## Procedure

1. Follow `.claude/commands/release.md` (the repo's `/release` flow) for the
   version argument from the title, non-interactively: create
   `release/vX.Y.Z` from `origin/${BASE_BRANCH}`, bump `package.json` and
   `package-lock.json` (`npm version --no-git-tag-version`), regenerate the
   `CHANGELOG.md` section from the merged PRs since the last tag (grouped
   feat / fix / chore, each line linking its PR and card), commit
   `chore(release): vX.Y.Z`.
2. Quality gate before pushing: `npm run typecheck && npm run lint` (the full
   test suite runs in CI on the PR).
3. Push the release branch and open the PR `release/vX.Y.Z` → `main` with
   `gh pr create`: body = the changelog section + a checklist for the human
   (merge to main, tag `vX.Y.Z`, publish the GitHub release, back-merge main
   into `${BASE_BRANCH}` per `.claude/commands/finish.md`). Contains `Closes
#${ISSUE_NUMBER}`.
4. Summary comment on the card: PR link, version, the changelog, and the
   next step: _"Merge the PR, then publish release vX.Y.Z — packaging runs on
   publish."_

Never tag, never publish, never merge.

Outcome: `review` · `blocked`.
