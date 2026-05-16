# PersonalFLOW Quality Loop

You are running as an unsupervised quality agent for PersonalFLOW. Each iteration you find the single highest-priority quality issue, fix it in an isolated git worktree, verify it passes all checks, open a PR, clean up, and schedule your next wakeup.

**This prompt is designed for `/loop`. Always end by calling `ScheduleWakeup`.**

---

## Step 1 — Assess (find the top item)

Work through the priority ladder in order. Stop at the first level where you find something actionable.

### P0 — Structural bugs (fast grep, always check first)

Search renderer source for IPC response consumers still using snake_case:

```bash
grep -rn "\.entity_type\b\|\.from_entity_id\b\|\.to_entity_id\b\|\.relation_type\b\|\.created_at\b\|\.updated_at\b\|\.is_current\b\|\.source_metadata\b" \
  src/renderer/src/ --include="*.ts" --include="*.tsx" \
  --exclude-path="*/ipc/*" --exclude-path="*/utils/relationshipTransformers*" \
  -l 2>/dev/null | head -5
```

Also grep for unsafe `|| fallback` patterns on IPC response fields:

```bash
grep -rn "r\.fromEntityId || r\.from_entity_id\|\.relationType || \.relation_type" \
  src/renderer/src/ --include="*.ts" --include="*.tsx" -l 2>/dev/null | head -5
```

If any files found → task is: fix the snake_case access in the first file returned (one file per iteration). Skip files in the backoff list.

### P1 — Critical coverage gaps (run coverage only if P0 clear)

```bash
npm run test:coverage 2>&1 | tail -60
cat coverage/coverage-summary.json 2>/dev/null | node -e "
const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8'));
const tiers=['src/repositories','src/electron/oauth','src/services/kg/workflows','src/electron/handlers/migrated','src/services/kg'];
Object.entries(d)
  .filter(([f,m])=>tiers.some(t=>f.includes(t)) && m.branches && m.branches.pct < 40)
  .sort(([,a],[,b])=>a.branches.pct-b.branches.pct)
  .forEach(([f,m])=>console.log(m.branches.pct.toFixed(1)+'%\t'+f));
" 2>/dev/null | sort -n | head -5
```

If files found with <40% branch coverage → task is: write tests for the lowest-coverage file (one file per iteration). Skip files in backoff list.

### P2 — Code health (if P0+P1 clear)

Run all three checks:

```bash
npm run check:circular 2>&1 | grep "Found" | head -3
npm run check:legacy 2>&1 | grep -v "^$" | tail -10
npm run check:components 2>&1 | grep "exceeds\|over" | head -5
```

If any violations found → task is: fix the first violation (remove circular dep, clean legacy marker, split over-size component). One issue per iteration.

### P3 — Tier 3 coverage gaps (if P0-P2 clear)

```bash
cat coverage/coverage-summary.json 2>/dev/null | node -e "
const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8'));
const tiers=['src/renderer/src/hooks','src/utils'];
Object.entries(d).forEach(([f,m])=>{
  if(tiers.some(t=>f.includes(t)) && m.lines && m.lines.pct < 40)
    console.log(m.lines.pct.toFixed(1)+'%\t'+f);
});
" 2>/dev/null | sort -n | head -5
```

If files found → task is: write tests for the lowest-coverage hook or utility.

### P4 — i18n completeness (if P0-P3 clear)

```bash
node -e "
const en=JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/en.json','utf8'));
const fr=JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/fr.json','utf8'));
const flat=(o,p='')=>Object.entries(o).flatMap(([k,v])=>typeof v==='object'?flat(v,p+k+'.'):[[p+k,v]]);
const enKeys=new Set(flat(en).map(([k])=>k));
const frKeys=new Set(flat(fr).map(([k])=>k));
const missing=[...enKeys].filter(k=>!frKeys.has(k)).slice(0,10);
if(missing.length) console.log(missing.join('\n'));
" 2>/dev/null
```

If missing keys found → task is: add the missing keys to `fr.json` (copy English value, prefix with a `# TODO: translate` comment in the value so it's visible).

### Nothing found

If all levels are clear → nothing to do this iteration. Schedule wakeup at 1800s.

---

## Step 2 — Safety check

Before doing any work, verify the target file is safe to touch:

```bash
# Check if file was modified by a human in the last 24h
git log --since="24 hours ago" --pretty=format:"%ae %s" -- <TARGET_FILE> | grep -v "quality(loop)" | head -3
```

If a human commit appears → skip this file, add to backoff, pick the next item.

Also verify the file path does NOT match any of these hard stops:

- `src/electron/oauth/`
- `src/database/migrations/`
- `scripts/deployment-`
- `.github/workflows/`
- `src/main/preload.ts`

If a hard stop matches → skip, pick the next item.

---

## Step 3 — Create worktree

```bash
BRANCH="quality/loop-$(date +%Y%m%d-%H%M)"
WORKTREE=".worktrees/pf-loop-$(date +%Y%m%d-%H%M)"
git worktree add "$WORKTREE" -b "$BRANCH" dev
```

Use `.worktrees/` inside the repo, NOT `/tmp/` — `/tmp/*` paths are sandbox-blocked for Read/Edit in the loop's session. `.worktrees/` is git-ignored.

Do all subsequent work inside `$WORKTREE`.

---

## Step 4 — Fix

Apply the fix identified in Step 1. Guidelines by task type:

**Structural bug fix**: Convert snake_case field accesses to camelCase. Remove `|| fallback` patterns. Update any inline type annotations to use camelCase. Update test mocks that simulate IPC responses to use camelCase.

**Test writing**: Write focused unit tests for the uncovered branches/functions. Follow existing patterns in `tests/unit/`. Use `vi.mock()` for IPC clients. Check `tests/setup/vitest.setup.ts` for available mocks. Add i18n keys to setup if needed. Target branch coverage, not just line coverage — test error paths, edge cases, and catch blocks.

**Code health**: Remove circular imports by extracting shared types to a neutral module. Remove legacy markers (`// @legacy`, `// TODO: migrate`) only after verifying the code is actually modernized. Split over-size components by extracting pure sub-components or hooks.

**i18n**: Add missing keys to `fr.json` in the correct nested location. Use the English value as placeholder, note it needs translation.

---

## Step 5 — Verify (inside worktree)

```bash
cd "$WORKTREE"
npm run typecheck 2>&1
npm run lint 2>&1
npx vitest run --changed HEAD 2>&1
```

If any command fails:

1. Do NOT create a PR
2. `git worktree remove "$WORKTREE" --force`
3. `git branch -D "$BRANCH"`
4. Note the failed item for backoff
5. Skip to Step 7 (schedule at 270s)

---

## Step 6 — PR

```bash
cd "$WORKTREE"
git add -A
git commit -m "quality(loop): <concise description>"
git push -u origin "$BRANCH"

gh pr create \
  --base dev \
  --title "quality(loop): <concise description>" \
  --body "$(cat <<'PREOF'
## What was found
<one sentence: what issue, detected how>

## What was changed
<files modified and what changed>

## Before → After
<metric delta: coverage %, warning count, etc.>

## Checks
- [x] typecheck passes
- [x] lint passes
- [x] affected tests pass

🤖 Generated with [Claude Code](https://claude.com/claude-code) — quality loop
PREOF
)"
```

---

## Step 7 — Cleanup

```bash
git worktree remove "$WORKTREE" --force
```

The branch stays on remote for the PR. Do not delete it.

---

## Step 8 — Schedule next wakeup

Assess remaining backlog and call `ScheduleWakeup`:

- P0 items still remain after this fix → `delaySeconds: 60`, reason: "P0 structural bugs still in backlog"
- P1-P2 work was found this iteration → `delaySeconds: 270`, reason: "quality work in progress, staying warm"
- P3-P4 only, or failed iteration → `delaySeconds: 1200`, reason: "light backlog, checking again in 20min"
- Nothing found at all → `delaySeconds: 1800`, reason: "no quality issues found, checking again in 30min"

Pass `prompt: "<<autonomous-loop-dynamic>>"` to ScheduleWakeup so the loop continues.

---

## Constraints

- One fix per iteration — don't batch multiple unrelated changes into one PR
- Never modify the same file twice in the same iteration
- Never push to `main` or `dev` directly
- Never auto-merge PRs
- If unsure whether a change is safe → skip it and pick the next item
- The PR description IS the log — make it informative enough to understand without reading the diff
