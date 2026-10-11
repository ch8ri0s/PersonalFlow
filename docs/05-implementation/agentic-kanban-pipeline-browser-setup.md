# Agentic Kanban pipeline — browser-driven setup prompt

One prompt to paste into **Claude in Chrome** (the extension drives your
signed-in github.com session). It completes the account-side setup of
`agentic-kanban-pipeline.md`: board columns, labels, token, secrets and an
intake smoke test. Everything stays under your own account.

Secrets are never typed through the assistant: the prompt stops at every
secret field and lets you type or paste the value yourself. The self-hosted
runner registration (runbook § Runner) is done on the machine, not in the
browser.

```text
You are operating my signed-in GitHub account in this browser. Goal: set up my personal Kanban board and the repository settings for the PersonalFLOW agentic pipeline. Everything stays under my own account. Work one step at a time, read each page before acting, and STOP to ask me whenever a form asks for a token or secret value, whenever a page differs from what I describe, or before deleting or renaming anything that already has items. Never read a token back to me.

Facts
- Account: ch8ri0s
- Repository: ch8ri0s/PersonalFlow
- Board: https://github.com/users/ch8ri0s/projects/1 (if it does not exist, create a new Board project named "PersonalFLOW pipeline" at https://github.com/users/ch8ri0s/projects and report its number)
- The board's single-select field "Status" must have EXACTLY these options, in this order:
  Inbox · ▶ Frame · ▶ Slice · ▶ Ship · ▶ Validate · ▶ Fix · ▶ Close · ▶ Release · ⏳ Running · 👀 Review · ⛔ Blocked · ✅ Done
  (copy the names character for character, including the symbols and the single space after them)
- Repository labels (name · colour · description):
  agent-task · 0E8A16 · Kanban card for the agentic pipeline (issue template: Agent task)
  release-card · 5319E7 · Release card — title 'release vX.Y.Z'; ▶ Release cuts the release branch
  agent:frame · 1D76DB · Pipeline: run Frame + Check (beats 1-2) on this card
  agent:slice · 1D76DB · Pipeline: run Slice (beat 3) on this card
  agent:ship · 1D76DB · Pipeline: run Ship (beat 4) on this card
  agent:validate · 1D76DB · Pipeline: run Validate / promote (beat 5) on this card
  agent:fix · 1D76DB · Pipeline: re-enter beat 4 on review feedback / red CI
  agent:close · 1D76DB · Pipeline: close the loop (observe → next intent) after merge
  agent:release · 1D76DB · Pipeline: cut a release branch + PR to main
  agent:epic · FBCA04 · Card was split into per-slice sub-issues; ship the children, not the parent

Part A — the board
1. Open the board URL in Facts. Report its title, its number, and the current column names. If the project has items, tell me how many and in which columns before changing anything.
2. Open the project settings ("..." menu at the top right → Settings). Under "Fields" open "Status". Make the options match the list in Facts exactly: rename "Todo" to "Inbox", "In Progress" to "⏳ Running", "Done" to "✅ Done", add the missing options, drag them into the listed order. Do not delete an option that still has items; tell me instead. Save.
3. Open "Workflows" in the project settings. Set: "Item added to project" → Inbox (enabled); "Item closed" → ✅ Done (enabled); "Pull request merged" → ✅ Done (enabled); "Item reopened" → Inbox (enabled). Leave "Auto-add to project" as it is; a repository workflow adds the cards.
4. Open the board view, confirm the twelve columns appear in order, and report them. Keep the project private.

Part B — the repository
5. Open https://github.com/ch8ri0s/PersonalFlow/labels . For each label in Facts: edit it if it exists (colour and description), otherwise create it with "New label". Report the final count of labels starting with "agent".
6. Open https://github.com/settings/personal-access-tokens/new (fine-grained token). Token name = "personalflow-kanban PROJECT_TOKEN", Expiration = 90 days, Resource owner = ch8ri0s, Repository access = "Only select repositories" → ch8ri0s/PersonalFlow. Repository permissions: Contents = Read and write, Issues = Read and write, Pull requests = Read and write, Metadata = Read-only (automatic); Workflows = Read and write ONLY if I say so. Account permissions: Projects = Read and write. Click "Generate token". STOP: tell me the token is on screen and that I must copy it myself now; do not read or copy it. Wait for me to say "copied".
7. Open https://github.com/ch8ri0s/PersonalFlow/settings/secrets/actions . "New repository secret", Name = PROJECT_TOKEN. STOP at the Secret field and let me paste; continue after I say "done". Click "Add secret".
8. On the same page tell me whether CLAUDE_CODE_OAUTH_TOKEN exists. If I say the Softcom marketplace repository is private, add SOFTCOM_PLUGINS_TOKEN the same way (I paste the value).
9. Open https://github.com/ch8ri0s/PersonalFlow/settings/installations and report whether the "Claude" GitHub App is installed on this repository. Do not install anything.
10. Open https://github.com/ch8ri0s/PersonalFlow/settings/actions/runners and report the registered self-hosted runners and their status (Idle / Offline). If there is none, tell me; the dispatch workflow needs one (runbook § Runner) and I register it on the machine myself.

Part C — end-to-end check
11. Open https://github.com/ch8ri0s/PersonalFlow/issues/new/choose and start a new issue from the "Agent task" template. Title: "[task] Pipeline smoke test". User story: "As the maintainer, I want a smoke-test card, so that I can verify the board wiring." Acceptance criteria: "- WHEN this card is dragged to ▶ Frame, the system SHALL post a '## ▶ frame' comment on this issue." Out of scope: "- No code changes". Submit it and report the issue number.
12. Open https://github.com/ch8ri0s/PersonalFlow/actions/workflows/kanban-intake.yml . Within about a minute a run for that issue should appear and succeed. Report its status. If it failed, open the run, copy the last error lines, and stop.
13. Open the board. The smoke-test card must be in "Inbox". Do NOT drag it to any ▶ column; that launches a paid agent run on my machine and is my decision.
14. Final report: project number, the twelve columns in order, the workflows and their states, labels created or updated, which secrets exist, the Claude App installation state, the runner list, the smoke-test issue number and the intake run status. If the project number is not 1, remind me to update project.number in .github/kanban.json.
```
