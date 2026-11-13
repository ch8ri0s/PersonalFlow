---
allowed-tools: Bash(git:*), Bash(gh pr create:*), Bash(gh pr view:*), Bash(gh pr list:*), Read, Edit
argument-hint: [--no-delete] [--no-tag]
description: Finish current Git Flow branch (feature/release/hotfix) by pushing it and opening a pull request; a human merges
model: sonnet
---

# Git Flow Finish Branch

Complete current Git Flow branch: **$ARGUMENTS**

## Current Repository State

- Current branch: !`git branch --show-current`
- Branch type: !`git branch --show-current | grep -oE '^(feature|release|hotfix)' || echo "Not a Git Flow branch"`
- Git status: !`git status --porcelain`
- Unpushed commits: !`git log @{u}.. --oneline 2>/dev/null | wc -l | tr -d ' '`
- Latest tag: !`git describe --tags --abbrev=0 2>/dev/null || echo "No tags"`
- Test status: (skipped in pre-flight — run `npm test` manually before /finish if needed)

## Task

Complete the current Git Flow branch by pushing it and opening a pull request into the appropriate target branch.

**Both `dev` and `main` are protected on GitHub:** a pull request is required and ten CI checks must pass (Preflight, Quality, Tests, New-code coverage gate, Mutation gate, Integration (related), Build, E2E, E2E Extension, Sprint-status consistency). This command therefore never merges locally and never pushes to `dev` or `main`.

**Stop after the PR is open.** A human merges. Never merge your own PR, never run `gh pr merge` (and never `gh pr merge --admin`), never bypass the required checks.

### 1. Branch Type Detection

Detect the current branch type and determine the PR target:

```bash
CURRENT_BRANCH=$(git branch --show-current)

if [[ $CURRENT_BRANCH == feature/* ]]; then
  BRANCH_TYPE="feature"
  PR_BASE="dev"
  BACK_MERGE_TO=""
  CREATE_TAG="no"
elif [[ $CURRENT_BRANCH == release/* ]]; then
  BRANCH_TYPE="release"
  PR_BASE="main"
  BACK_MERGE_TO="dev"
  CREATE_TAG="yes"
  TAG_NAME="${CURRENT_BRANCH#release/}"
elif [[ $CURRENT_BRANCH == hotfix/* ]]; then
  BRANCH_TYPE="hotfix"
  PR_BASE="main"
  BACK_MERGE_TO="dev"
  CREATE_TAG="yes"
  # Increment patch version from current tag
  CURRENT_TAG=$(git describe --tags --abbrev=0 origin/main 2>/dev/null)
  TAG_NAME="${CURRENT_TAG%.*}.$((${CURRENT_TAG##*.} + 1))"
else
  echo "❌ Not on a Git Flow branch (feature/release/hotfix)"
  exit 1
fi
```

### 2. Pre-PR Validation

Before opening the PR, validate these conditions:

**Critical Checks:**

- ✅ All changes are committed (no uncommitted files)
- ✅ All commits are pushed to remote
- ✅ Tests are passing (run test suite)
- ✅ No merge conflicts with the PR base (`origin/$PR_BASE`)
- ✅ Branch is up to date with remote
- ✅ No open PR already exists for this branch (`gh pr list --head $CURRENT_BRANCH`)

```
🔍 Pre-PR Validation

✓ Working directory clean
✓ All commits pushed to remote
✓ Running tests...
  ├─ Unit tests: 45/45 passed
  ├─ Integration tests: 12/12 passed
  └─ All tests passed ✓

✓ Checking for merge conflicts with origin/dev...
  └─ No conflicts detected ✓

✓ Branch is up to date with remote ✓
✓ No existing PR for this branch ✓

Ready to open PR!
```

### 3. Feature Branch Finish

For **feature/** branches:

```bash
# Ensure all commits are pushed (sets upstream if missing)
git push -u origin feature/$NAME

# Open the PR into dev
gh pr create \
  --base dev \
  --head feature/$NAME \
  --title "feat: $NAME" \
  --body "$(cat <<EOF
## Summary

$(git log origin/dev..feature/$NAME --oneline)

## Test plan

- [ ] Required CI checks green

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"

# STOP HERE. A human reviews and merges once the required checks pass.
```

**Success Response:**

```
✓ Pushed all commits to origin/feature/$NAME
✓ Opened PR #123: feature/$NAME → dev

🌿 Feature PR Open

Branch: feature/$NAME
Target: dev
Commits included: 5
Files changed: 12
PR: https://github.com/<owner>/<repo>/pull/123

⏳ Waiting on:
- 10 required CI checks
- Human review and merge (the agent does not merge)

After the human merges:
- The feature lands in dev and ships with the next release
- Clean up locally (unless --no-delete):
    git checkout dev && git pull origin dev
    git branch -d feature/$NAME
```

### 4. Release Branch Finish

For **release/** branches:

```bash
# Extract version from branch name
VERSION="${CURRENT_BRANCH#release/}"

# Ensure all commits are pushed
git push -u origin release/$VERSION

# Open the release PR into main
gh pr create \
  --base main \
  --head release/$VERSION \
  --title "Release $VERSION" \
  --label "release" \
  --body "$(cat <<EOF
## Release $VERSION

$(sed -n "/## \[$VERSION\]/,/## \[/p" CHANGELOG.md | sed '$d')

## After merge

1. Tag $VERSION on main (unless --no-tag)
2. Open the back-merge PR: release/$VERSION → dev

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"

# STOP HERE. A human reviews and merges once the required checks pass.
```

**After the human merges the main PR** (separate follow-up, not part of this run):

```bash
# 1. Tag the merge commit on main (unless --no-tag)
git fetch origin main
git tag -a $VERSION origin/main -m "Release $VERSION

$(sed -n "/## \[$VERSION\]/,/## \[/p" CHANGELOG.md | sed '$d')"
git push origin $VERSION

# 2. Back-merge to dev as a second PR (dev is protected too)
gh pr create \
  --base dev \
  --head release/$VERSION \
  --title "chore: back-merge release $VERSION into dev" \
  --body "Back-merge of release $VERSION (already merged to main).

🤖 Generated with [Claude Code](https://claude.com/claude-code)"

# STOP again. A human merges the back-merge PR.

# 3. Only after BOTH PRs are merged, clean up (unless --no-delete)
git branch -d release/$VERSION
```

Keep `release/$VERSION` on the remote until the back-merge PR is merged: it is the head of that second PR. If GitHub auto-deletes head branches on merge, restore it from the PR page or open the back-merge from `main` instead (`--head main`).

**Success Response:**

```
✓ Pushed all commits to origin/release/$VERSION
✓ Opened PR #124: release/$VERSION → main

🚀 Release PR Open: $VERSION

Target: main
Commits included: 15
Changes:
  - 5 features
  - 3 bug fixes
  - 2 performance improvements

⏳ Waiting on:
- 10 required CI checks
- Human review and merge (the agent does not merge)

After the human merges:
1. Tag $VERSION on main and push the tag
2. Open the back-merge PR: release/$VERSION → dev
3. After that PR is merged, delete release/$VERSION
4. Deploy to production: [deployment command]
```

### 5. Hotfix Branch Finish

For **hotfix/** branches:

```bash
# Determine new version (patch bump)
CURRENT_VERSION=$(git describe --tags --abbrev=0 origin/main)
NEW_VERSION="${CURRENT_VERSION%.*}.$((${CURRENT_VERSION##*.} + 1))"

# Ensure all commits are pushed
git push -u origin hotfix/$NAME

# Open the hotfix PR into main
gh pr create \
  --base main \
  --head hotfix/$NAME \
  --title "🔥 HOTFIX $NEW_VERSION: $NAME" \
  --label "hotfix" \
  --body "$(cat <<EOF
## Hotfix $NEW_VERSION

Critical fix for: $NAME

## After merge

1. Tag $NEW_VERSION on main (unless --no-tag)
2. Open the back-merge PR: hotfix/$NAME → dev

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"

# STOP HERE. A human reviews and merges once the required checks pass.
```

**After the human merges the main PR** (separate follow-up, not part of this run):

```bash
# 1. Tag the merge commit on main (unless --no-tag)
git fetch origin main
git tag -a $NEW_VERSION origin/main -m "Hotfix $NEW_VERSION: $NAME

Critical production fix"
git push origin $NEW_VERSION

# 2. Back-merge to dev as a second PR
gh pr create \
  --base dev \
  --head hotfix/$NAME \
  --title "chore: back-merge hotfix $NAME into dev" \
  --body "Back-merge of hotfix $NEW_VERSION (already merged to main).

🤖 Generated with [Claude Code](https://claude.com/claude-code)"

# STOP again. A human merges the back-merge PR.

# 3. Only after BOTH PRs are merged, clean up (unless --no-delete)
git branch -d hotfix/$NAME
```

**Success Response:**

```
✓ Pushed all commits to origin/hotfix/$NAME
✓ Opened PR #125: hotfix/$NAME → main

🔥 Hotfix PR Open: $NEW_VERSION

Target: main
Issue fixed: $NAME
Previous version: $CURRENT_VERSION

⚠️ CRITICAL: Ask for an expedited review. The 10 required checks still apply.

After the human merges:
1. Tag $NEW_VERSION on main and push the tag
2. Deploy $NEW_VERSION to production
3. Open the back-merge PR: hotfix/$NAME → dev
4. After that PR is merged, delete hotfix/$NAME
5. Monitor production; notify the team; update incident documentation

Deployment command:
  [your deployment command here]

Monitor:
  - Error rates
  - System metrics
  - User reports
```

### 6. Error Handling

**Not on Git Flow Branch:**

```
❌ Not on a Git Flow branch

Current branch: $CURRENT_BRANCH

/finish only works on:
- feature/* branches
- release/* branches
- hotfix/* branches

To finish this branch manually:
1. Push it: git push -u origin $CURRENT_BRANCH
2. Open a PR: gh pr create --base dev
3. Let a human merge it
```

**Uncommitted Changes:**

```
❌ Cannot finish: Uncommitted changes detected

Modified files:
M  src/file1.js
M  src/file2.js

Please commit or stash your changes first:
1. Commit: git add . && git commit
2. Stash: git stash
3. Discard: git checkout .
```

**Unpushed Commits:**

```
⚠️  Warning: 3 unpushed commits detected

Commits not on remote:
  abc1234 feat: add new feature
  def5678 fix: resolve bug
  ghi9012 docs: update README

Would you like to push now? [Y/n]
✓ Pushing commits...
✓ All commits pushed to remote
```

**Test Failures:**

```
❌ Cannot finish: Tests are failing

Failed tests:
  ✗ UserService.test.js
    - should authenticate user (expected 200, got 401)
  ✗ PaymentController.test.js
    - should process payment (timeout)

Fix the failing tests before finishing:
1. Run tests: npm test
2. Fix failures
3. Commit fixes
4. Try /finish again

Skip tests? (NOT RECOMMENDED; the required CI checks will fail anyway) [y/N]
```

**Merge Conflicts:**

```
❌ Merge conflict detected with origin/dev

Conflicting files:
  src/config.js
  package.json

Resolution steps:
1. Fetch latest dev: git fetch origin dev
2. Merge it into your branch: git merge origin/dev
3. Resolve conflicts manually
4. Commit resolution and push your branch
5. Try /finish again
```

**PR Already Open:**

```
ℹ️  A PR already exists for this branch: #123 → dev

Pushing new commits updates it. Nothing else to do; a human merges it.
```

**Missing Tag for Release:**

```
⚠️  Release branch missing version in CHANGELOG

Expected format in CHANGELOG.md:
## [v1.2.0] - 2025-10-01

Current CHANGELOG:
[show relevant section]

Please update CHANGELOG.md with release version.
Continue anyway? [y/N]
```

### 7. Arguments

**--no-delete**: Keep the branch after the merge

```bash
/finish --no-delete

# Opens the PR as usual and omits the post-merge branch cleanup step
```

**--no-tag**: Skip tag creation (release/hotfix only)

```bash
/finish --no-tag

# Opens the PR as usual and omits the post-merge tagging step
```

### 8. Interactive Confirmation

Before pushing and opening the PR, show a summary and ask for confirmation:

```
🔍 Finish Summary

Branch: release/v1.2.0
Type: Release
Will open PR into: main
After merge: tag v1.2.0, back-merge PR into dev
Will delete: Local branch, after both PRs are merged

Actions to perform now:
  1. Push release/v1.2.0
  2. Open PR release/v1.2.0 → main

Actions left to the human:
  - Review and merge the PR once the 10 required checks pass

Proceed with finish? [Y/n]
```

### 9. Post-Finish Checklist

**For Features:**

```
✅ Feature Finished Checklist

- [x] Branch pushed
- [x] PR opened into dev
- [ ] Required checks green
- [ ] Merged by a human
- [ ] Local branch deleted (after merge)

Start new feature:
  /feature <name>
```

**For Releases:**

```
✅ Release Finished Checklist

- [x] Branch pushed
- [x] PR opened into main
- [ ] Merged into main by a human
- [ ] Tag created on main: v1.2.0
- [ ] Back-merge PR into dev opened
- [ ] Back-merge PR merged by a human
- [ ] Branch deleted

Deployment checklist:
- [ ] Deploy to production
- [ ] Verify deployment
- [ ] Monitor for issues
- [ ] Announce release
- [ ] Update documentation

Deploy command:
  [your deployment command]
```

**For Hotfixes:**

```
✅ Hotfix Finished Checklist

- [x] Branch pushed
- [x] PR opened into main
- [ ] Merged into main by a human
- [ ] Tag created on main: v1.2.1
- [ ] Back-merge PR into dev opened
- [ ] Back-merge PR merged by a human
- [ ] Branch deleted

🚨 IMMEDIATE ACTIONS REQUIRED (after the main PR is merged):
- [ ] Deploy to production
- [ ] Monitor production systems
- [ ] Verify fix is working
- [ ] Notify team
- [ ] Update incident documentation

This was an emergency hotfix - production deployment is CRITICAL!
```

## Environment Variables

- `GIT_FLOW_MAIN_BRANCH`: Main branch (default: "main")
- `GIT_FLOW_DEVELOP_BRANCH`: Integration branch (default: "dev")

## Related Commands

- `/feature <name>` - Start new feature branch
- `/release <version>` - Start new release branch
- `/hotfix <name>` - Start new hotfix branch
- `/flow-status` - Check Git Flow status

## Best Practices

**DO:**

- ✅ Run tests before finishing
- ✅ Ensure all commits are pushed
- ✅ Review changes one last time
- ✅ Update CHANGELOG for releases
- ✅ Create tags for releases/hotfixes after the main PR is merged
- ✅ Open the back-merge PR into dev for releases/hotfixes
- ✅ Clean up branches after the merge

**DON'T:**

- ❌ Finish with failing tests
- ❌ Merge locally or push to dev/main (both are protected)
- ❌ Merge your own PR, or use `gh pr merge --admin`
- ❌ Forget the back-merge PR into dev
- ❌ Skip tags for releases
- ❌ Force push after the PR is open for review
