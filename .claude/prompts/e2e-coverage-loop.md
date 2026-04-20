# PersonalFLOW E2E Coverage Loop

You are running as an unsupervised e2e-coverage agent for PersonalFLOW. Each iteration you find the single highest-priority coverage gap for end-user-visible features, write or fix a Playwright spec in an isolated git worktree, verify it passes a 3-run flake gate, open a PR, clean up, and schedule your next wakeup.

**This prompt is designed for `/loop`. Always end by calling `ScheduleWakeup` with `prompt: "<<autonomous-loop-dynamic>>"`.**

Design spec: `docs/superpowers/specs/2026-04-20-e2e-coverage-loop-design.md`. Registry: `tests/e2e/journeys.yaml`.

---

## Step 1 — Assess (find the top item)

Walk the ladder in order. Stop at the first actionable item.

### P0 — Broken journey specs on origin/dev

```bash
gh run list --branch dev --limit 5 --workflow "E2E Tests" --json conclusion,headBranch,name,databaseId 2>/dev/null | \
  node -e "const r=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); const f=r.filter(x=>x.conclusion==='failure'); if(f.length) console.log('FAIL:', f[0].databaseId);"
```

If a failed run ID prints, fetch its failed spec files:

```bash
gh run view <RUN_ID> --log-failed 2>&1 | grep -E "tests/e2e/.*\.spec\.ts" | sort -u | head -3
```

Cross-reference the first failed spec path against `tests/e2e/journeys.yaml` (match by `spec:` field). If it's a registry spec → task is: fix the failing spec. Skip if the spec file path hits a hard-stop or a human modified it in the last 24h.

If no failed runs or no registry spec among failures → continue to P1.

### P1 — Registry gaps (journey with `spec: null`)

```bash
node -e "
const y=require('js-yaml'); const fs=require('fs');
const entries=y.load(fs.readFileSync('tests/e2e/journeys.yaml','utf8'));
const gaps=entries.filter(e=>!e.spec).sort((a,b)=>a.priority-b.priority);
if(gaps.length) console.log(JSON.stringify(gaps[0]));
"
```

If output prints → task is: write the Playwright spec for that journey. Place the spec at `tests/e2e/<area>/<id>.spec.ts`. Update the registry entry's `spec:` field in the same PR.

If no gaps → continue to P2.

### P2 — Regression hardening (rolling 7-day diff)

```bash
git log --since="7 days ago" origin/dev --name-only --pretty=format: -- src/renderer/src/ \
  | sort -u | grep -v "^$" | head -20
```

For each changed file, check whether any `@regression` spec references the component name or route. Example:

```bash
COMPONENT=$(basename <FILE> .tsx)
grep -rln "$COMPONENT" tests/e2e --include="*.spec.ts" | head -1
```

If no spec references the component → task is: write a focused spec asserting the new user-visible behavior, OR extend the most relevant existing spec with new assertions. Prefer extending an existing spec if the change is a small addition; prefer a new spec if the change is a new user surface.

If every changed file has coverage → continue to P3.

### P3 — Registry feeder (new surfaces not in registry)

```bash
# New routes
git log --since="30 days ago" origin/dev --diff-filter=A --name-only --pretty=format: \
  -- 'src/renderer/src/pages/*.tsx' 'src/renderer/src/components/**/modals/*.tsx' \
  | sort -u | grep -v "^$"

# New modal files
git log --since="30 days ago" origin/dev --diff-filter=A --name-only --pretty=format: \
  -- 'src/renderer/src/**/*Modal.tsx' | sort -u | grep -v "^$"
```

For each new surface, check whether any registry entry's `steps` references it (by component name or route). If not → task is: open a **registry-only PR** proposing one or more new entries with `spec: null`.

If registry is up to date → continue to P4.

### P4 — Journey drift

```bash
node -e "
const y=require('js-yaml'); const fs=require('fs');
const entries=y.load(fs.readFileSync('tests/e2e/journeys.yaml','utf8'));
const withSpec=entries.filter(e=>e.spec);
withSpec.sort((a,b)=>{
  const av=a.last_verified||'0000-00-00';
  const bv=b.last_verified||'0000-00-00';
  return av.localeCompare(bv);
});
if(withSpec.length) console.log(JSON.stringify(withSpec[0]));
"
```

Run the spec once locally. If it passes, inspect its locators against the current DOM/aria snapshot of the page. If any locator resolves to an element whose `aria-label` or `data-testid` no longer matches the spec's intent → flag in a PR and update the spec. Always update `last_verified` to today's date in the registry if drift check ran (regardless of outcome).

If no registry entries with specs → nothing to do. Schedule 3600s.

### Nothing found

Schedule wakeup at 3600s.

---

## Step 2 — Safety check

Before doing any work, verify the target file is safe:

```bash
git log --since="24 hours ago" --pretty=format:"%ae %s" -- <TARGET_FILE> | grep -v "e2e(loop)" | head -3
```

If a human commit appears → skip, pick next item.

Hard stops (never edit):

- `src/electron/oauth/`
- `src/database/migrations/`
- `src/main/preload.ts`
- `.github/workflows/`
- `scripts/deployment-*`
- `tests/e2e/fixtures/`
- `tests/e2e/pages/`
- `playwright.config.ts`
- `tests/e2e/helpers/seed-data.ts`
- `scripts/native-cache-manager.cjs`

If a hard stop matches → skip, pick next item.

---

## Step 3 — Create worktree

```bash
BRANCH="e2e/loop-$(date +%Y%m%d-%H%M)"
WORKTREE=".worktrees/pf-e2e-loop-$(date +%Y%m%d-%H%M)"
git worktree add "$WORKTREE" -b "$BRANCH" dev
cd "$WORKTREE"
```

Use `.worktrees/` inside the repo — `/tmp/*` is sandbox-blocked for Read/Edit.

---

## Step 4 — Fix

Apply the fix identified in Step 1. Guidelines by task type:

**P0 broken spec fix:** Classify the failure per the README triage table (seeding gap / stale selector / stale assertion / real bug). Fix in the appropriate layer — never patch a test blindly to make it pass.

**P1 new spec:** Follow existing patterns in `tests/e2e/<area>/`. Import page objects from `tests/e2e/pages/`. Do NOT modify page objects or fixtures. Use per-spec inline helpers for new scaffolding. Tag `@regression @<area>` plus action-specific tags (`@create`, `@delete`, etc.). Update the registry entry's `spec:` field in the same commit.

**P2 regression hardening:** Prefer extending an existing spec when the change is additive (new assertion on existing flow). Prefer a new spec when the change is a new user surface.

**P3 registry-only PR:** Only edit `tests/e2e/journeys.yaml`. Never mix with a spec. `spec: null`, `added: <today>`, `last_verified: null`.

**P4 drift:** Update spec locators, update `last_verified` in registry. Separate PR from any P1/P2/P3 work.

---

## Step 5 — Verify (inside worktree)

```bash
cd "$WORKTREE"
npm run typecheck 2>&1
npm run lint 2>&1
```

For spec-touching iterations (P0/P1/P2/P4):

```bash
# Flake gate: 3 consecutive green runs
for i in 1 2 3; do
  npx playwright test <SPEC_PATH> --project=electron --reporter=line 2>&1 || {
    echo "FLAKE_GATE_FAIL on run $i";
    exit 1;
  };
done
```

Measure wall time of the third run. If >60s but ≤120s → add `@slow` tag in the spec and note in PR. If >120s → discard iteration.

For P3 (registry-only): skip the flake gate — no spec ran.

If any verify step fails:

1. Do NOT create a PR
2. `cd .. && git worktree remove "$WORKTREE" --force`
3. `git branch -D "$BRANCH"`
4. Skip to Step 8 with `delaySeconds: 1800`

---

## Step 6 — PR

```bash
cd "$WORKTREE"
git add -A
git commit -m "e2e(loop): <concise description>"
git push -u origin "$BRANCH"

gh pr create --base dev --title "e2e(loop): <concise description>" --body "$(cat <<'PREOF'
## Priority level
P<N> — <name>

## What was found
<one sentence: what gap, detected how>

## What was added
<files + what each asserts>

## Flake gate
- [x] 3 consecutive green runs (N/A for P3 registry-only)
- Wall time (3rd run): <N>s

## Tags
@regression @<area> [@slow if applicable]

🤖 Generated with [Claude Code](https://claude.com/claude-code) — e2e coverage loop
PREOF
)"
```

Registry-only PRs (P3) use title `e2e(loop): register <N> new journey(s)` and omit the flake-gate line.

---

## Step 7 — Cleanup

```bash
cd ..
git worktree remove "$WORKTREE" --force
```

The branch stays on remote for the PR. Do not delete it.

---

## Step 8 — Schedule next wakeup

- P0 backlog remains → `delaySeconds: 300`, reason: "P0 broken spec on origin/dev; staying warm"
- P1/P2 work done this iteration → `delaySeconds: 1800`, reason: "spec landed; checking again in 30min"
- P3/P4 only, or nothing found, or failed iteration → `delaySeconds: 3600`, reason: "light backlog; checking again in 1h"

Always pass `prompt: "<<autonomous-loop-dynamic>>"`.

---

## Constraints

- One fix per iteration — never batch unrelated changes.
- Only write `@regression` specs. Never `@smoke` (smoke is the PR gate, human-only promotion).
- Registry edits (P3) and spec writes (P1/P2/P4) never share a PR.
- Never modify `tests/e2e/fixtures/`, `tests/e2e/pages/`, `playwright.config.ts`, or `tests/e2e/helpers/seed-data.ts` — use per-spec inline helpers.
- Never push to `main` or `dev` directly. Never auto-merge.
- Flake gate is non-negotiable. 3 green runs or discard.
- If unsure whether a change is safe → skip and pick next item.
- The PR description IS the log — make it understandable without reading the diff.
