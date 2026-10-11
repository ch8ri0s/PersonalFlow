# Agentic Kanban pipeline — browser-driven setup prompts

Two prompts to paste into **Claude in Chrome** (the extension drives your
signed-in github.com session). They complete the account-side setup of
`agentic-kanban-pipeline.md`: prompt 1 creates the GitHub App that feeds the
Supabase relay, prompt 2 builds the board and wires the repository.

Before pasting, replace the placeholders in the **Facts** block of each
prompt. Secrets are never typed through the assistant: both prompts stop at
every secret field and let you type or paste the value yourself.

Prerequisites: the Edge Function is deployed
(`supabase functions deploy github-kanban-relay --no-verify-jwt`) and you
know its URL; you are an owner of the organization that will hold the board.

---

## Prompt 1 — create the GitHub App (webhook → Supabase relay)

```text
You are operating my signed-in GitHub account in this browser. Goal: create and install a GitHub App that relays Projects v2 card moves to my Supabase Edge Function. Work one step at a time, read each page before acting, and STOP to ask me whenever a form asks for a secret, whenever a page differs from what I describe, or before any action that cannot be undone. Never read a secret back to me.

Facts
- Organization that will own the Kanban board: [ORG]
- App name: personalflow-kanban-relay (append -2 if the name is taken)
- Webhook URL: https://[PROJECT_REF].supabase.co/functions/v1/github-kanban-relay
- Repository the pipeline serves: ch8ri0s/PersonalFlow
- I will type the webhook secret myself when you reach that field.

Steps
1. Open https://github.com/organizations/[ORG]/settings/apps/new . If GitHub says I lack permission, stop and tell me.
2. Fill the form:
   - GitHub App name: personalflow-kanban-relay
   - Homepage URL: https://github.com/ch8ri0s/PersonalFlow
   - Description: Relays Projects v2 card moves to the PersonalFLOW agentic pipeline (Supabase Edge Function).
   - Identifying and authorizing users: leave Callback URL empty, uncheck "Request user authorization (OAuth) during installation", leave Setup URL empty.
   - Webhook: keep "Active" checked, Webhook URL = the URL above, SSL verification = enabled. When you reach "Webhook secret", STOP and tell me to type it; continue only after I say "done".
   - Repository permissions: Metadata = Read-only (default). Nothing else.
   - Organization permissions: Projects = Read-only. Nothing else.
   - Subscribe to events: check "Projects v2 item" only.
   - Where can this GitHub App be installed: "Only on this account".
3. Click "Create GitHub App". On the resulting page report the App ID and the app URL. Do NOT generate a private key; the relay does not use one.
4. In the left menu open "Install App", click "Install" next to [ORG], choose "Only select repositories" and select the organization's PersonalFlow repository if it exists (otherwise any one repository), then confirm. Projects v2 events are organization-level, so the repository choice does not matter.
5. Verify: back in the app's settings open "Advanced" → "Recent deliveries". There must be a "ping" delivery. Open it and report the response status code and the response body.
   - 200 with {"ok":true,"pong":true}: the relay is reachable and the secret matches.
   - 401: the secret differs from the GITHUB_WEBHOOK_SECRET set in Supabase; tell me, I will fix one side.
   - 404 or 5xx: the function is not deployed at that URL; tell me and stop.
6. Final report: app name, App ID, installation target, ping status. Do not do anything else.
```

---

## Prompt 2 — build the board and wire the repository

```text
You are operating my signed-in GitHub account in this browser. Goal: set up the Kanban board and the repository settings for the PersonalFLOW agentic pipeline. Work one step at a time, read each page before acting, and STOP to ask me whenever a form asks for a token or secret value, whenever a page differs from what I describe, or before deleting or renaming anything that already has items. Never read a token back to me.

Facts
- Organization that owns the board: [ORG]
- Repository: ch8ri0s/PersonalFlow (user-owned; it is NOT in the organization and does not need to be)
- Board name: PersonalFLOW pipeline
- The board's single-select field "Status" must have EXACTLY these options, in this order:
  Inbox · ▶ Frame · ▶ Slice · ▶ Ship · ▶ Validate · ▶ Fix · ▶ Close · ▶ Release · ⏳ Running · 👀 Review · ⛔ Blocked · ✅ Done
  (copy the names character for character, including the symbols and the single space after them)
- Repository labels to create (name · colour · description):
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
1. Open https://github.com/orgs/[ORG]/projects . If a project named "PersonalFLOW pipeline" already exists, open it and skip to step 3; otherwise click "New project", choose the "Board" template, name it "PersonalFLOW pipeline", create it.
2. Report the project number from the URL (https://github.com/orgs/[ORG]/projects/<number>). I need it.
3. Open the project settings (the "..." menu at the top right → Settings). Under "Fields" open "Status". Make the options match the list in Facts exactly: rename "Todo" to "Inbox", rename "In Progress" to "⏳ Running", rename "Done" to "✅ Done", then add the missing options and drag them into the listed order. Do not delete an option that still has items; tell me instead. Save.
4. Open the project's "Workflows" (left menu in settings). Set: "Item added to project" → Status = Inbox (enabled); "Item closed" → ✅ Done (enabled); "Pull request merged" → ✅ Done (enabled); "Item reopened" → Inbox (enabled). Leave "Auto-add to project" disabled: it cannot see a repository outside the organization; a repository workflow adds the cards instead.
5. Open the board view, confirm the twelve columns appear in order, and report them.
6. Make the project visibility "Private" (settings → Danger zone / Visibility) unless it already is.

Part B — the repository
7. Open https://github.com/ch8ri0s/PersonalFlow/labels . For each label in Facts: if it exists, edit it to the given colour and description; otherwise click "New label" and create it. Report the final count of labels starting with "agent".
8. Open https://github.com/settings/tokens/new (classic token). Note: "Tokens (classic)", not fine-grained; the token must write both the organization board and this user repository. Set Note = "personalflow-kanban PROJECT_TOKEN", Expiration = 90 days, scopes = "repo" and "project" (tick "workflow" only if I say so). Click "Generate token". STOP: tell me the token is on screen and that I must copy it myself now; do not read or copy it. Wait for me to say "copied". If [ORG] enforces SAML single sign-on, remind me to click "Configure SSO" → authorize [ORG] for this token before leaving the page.
9. Open https://github.com/ch8ri0s/PersonalFlow/settings/secrets/actions . Click "New repository secret", Name = PROJECT_TOKEN. STOP at the Secret field and let me paste the token; continue after I say "done". Then click "Add secret".
10. Still on the secrets page: tell me whether CLAUDE_CODE_OAUTH_TOKEN exists. If I say the Softcom marketplace repository is private, add a second secret SOFTCOM_PLUGINS_TOKEN the same way (I paste the value).
11. Open the "Variables" tab on the same page. Add a repository variable only if I ask for one (AGENT_MODEL or SOFTCOM_PLUGINS_REPO); otherwise skip.
12. Open https://github.com/ch8ri0s/PersonalFlow/settings/installations and report whether the "Claude" GitHub App is installed on this repository (the review and dispatch workflows need it). Do not install anything.

Part C — end-to-end check
13. Open https://github.com/ch8ri0s/PersonalFlow/issues/new/choose and start a new issue from the "Agent task" template. Title: "[task] Pipeline smoke test". User story: "As the maintainer, I want a smoke-test card, so that I can verify the board wiring." Acceptance criteria: "- WHEN this card is dragged to ▶ Frame, the system SHALL post a '## ▶ frame' comment on this issue." Out of scope: "- No code changes". Submit it and report the issue number.
14. Open https://github.com/ch8ri0s/PersonalFlow/actions/workflows/kanban-intake.yml . Within about a minute a run for that issue should appear and succeed. Report its status. If it failed, open the run, copy the last error lines, and stop.
15. Open the board. The smoke-test card must be in "Inbox". Do NOT drag it to any ▶ column; that launches an hours-long paid agent run and is my decision.
16. Final report: project number, the twelve columns in order, the four workflows and their states, the labels created or updated, which secrets exist, the Claude App installation state, the smoke-test issue number and the intake run status. Then remind me to update project.owner, project.ownerType = "organization" and project.number in .github/kanban.json and to push.
```
