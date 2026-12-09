# Epic 93 Context: A first run that shows your own graph

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Replace today's Gmail/LinkedIn-era first run with a calm three-step onboarding that needs no account sign-in. Step 1 brings contacts in (Apple Contacts sync on macOS, CSV/vCard file import, or the contact form) while a graph pane beside the steps fills with the user's own contacts. Step 2, "Ask your contacts", sets up an assistant the user already has or local AI through Ollama, or is skipped. Step 3, "Setup complete", reports what was imported and set up and where to ask. It matters because time-to-first-graph on a 500-contact address book (SM-L1) is a release gate, and the first run must never show a hidden source or a dead option.

## Stories

- Story 93.1: The onboarding frame
- Story 93.2: A live graph pane beside the steps
- Story 93.3: Step 1 offers only the supported ways in
- Story 93.4: Sync Apple Contacts from step 1
- Story 93.5: Import a file from step 1
- Story 93.6: Create a contact in step 1
- Story 93.7: Step 2, "Ask your contacts"
- Story 93.8: Assistant and Ollama nodes in the graph pane
- Story 93.9: Step 3, "Setup complete"
- Story 93.10: First-run walkthrough and SM-L1 timing

## Requirements & Constraints

- **Sources:** macOS offers exactly Apple Contacts, Import a file, Create a contact; Windows offers import and create only (the Apple row is absent, not disabled) plus export hints for Outlook, Outlook.com, Google and iCloud. No screen names Gmail, the LinkedIn extension, calendar or Outlook sync; `/onboarding/gmail` and `/onboarding/linkedin` stay unreachable.
- **Never auto-advance.** Step 1 shows Skip until any contact is stored, then a primary Continue with the count that takes no focus. Every step can be skipped; skipping ends on step 3. Back never undoes work.
- **Step 2:** the option not chosen stays available from Settings and step 3. Continue is available even while local AI setup is unfinished. Ollama is shown as unavailable with the reason on `os_unsupported` or `below_memory_floor`.
- **Offline never blocks onboarding.** Network steps (model download, a host's install page) show their state and let the user carry on.
- **Completion:** pressing "Open the graph" or "Open contacts" on step 3 sets the existing `properties.onboarding_completed` gate.
- **Resume:** a relaunch before completion reopens onboarding; a relaunch while a guide was open resumes at the step the guide returns to.
- **SM-L1 / NFR:** time from first launch to a filled graph pane on a 500-contact fixture, no sign-in (bound still to set). WCAG 2.1 AA on every screen (axe, 716px height, 200% zoom). Every string in `en` and `fr` via `useTranslation()`, plural-aware counts (French 0/1 rules), no sentences built from fragments.
- **Voice:** count and report, never cheer; errors say what still works; one name per state; "Skip", not "Skip for now"; no duplicate button labels on one screen. Privacy sentences must stay true in the current state and never make absolute claims.

## Technical Decisions

- **Onboarding state has one reader (AD-32):** `UserService.getOnboardingStatus` returns not started / in progress / completed. The raw SQL in `earlyHandlers.ts` moves into it. Epic 94's upgrade runner reads it and maps old step numbers onto the new three-step flow. On an upgraded install that never finished onboarding, upgrade steps 1–3 run first and the upgrade dialog waits until onboarding ends. Onboarding must not show that dialog itself.
- **Graph updates come from `kg:change` (AD-16/AD-28):** services emit through the `GraphChangePort` after commit, coalesced per tick. The pane subscribes and refetches, so it never polls. A missing emission is fixed at the service, not worked around.
- **Hidden sources (AD-31):** one build-time list. Renderer surfaces read it through typed IPC and render no entry point for a hidden source.
- **Platform** comes from `utils/platform.ts`.
- **Model name** is interpolated from AD-29's constant module (`qwen3.5:4b-q4_K_M`), never written into i18n values. Ollama state is the single AD-29 status.
- **Reuse, don't fork:** Story 90.7's tokens, `choice-row`, `setup-row` and `status-mark`; Story 90.1's import engine and dialog component; Story 90.2's Windows export steps; the existing manual contact form.
- **Graph library:** the shipped `sigma`/`graphology` (and `@xyflow/react`). Do not add a second library.
- **Conventions:** snake_case behind the bridge and camelCase in React, converted in typed IPC clients. Stable React keys. `DialogDescription` on every dialog.

## UX & Interaction Patterns

- **Frame:** onboarding renders outside the shell (no rail, top bar or palette). A 480px left `main` pane sits beside the graph pane (1px left border). At 1024px the panes are 480 + 544; they never stack and there is no horizontal scroll. At 200% zoom the left pane is `min(480px, 100vw)`; when the graph pane would be under 320px it is not drawn, and its header, legend and caption move to the end of the left column. Follow the app text-size setting and never clip the left column.
- **`onboarding-pane` order:** gradient brand mark (22px, `aria-hidden`) plus "PersonalFLOW"; `step-indicator` ("Step n of 3" over three `aria-hidden` 4px segments, not navigation); one `h1` title; a one-sentence lede; content; privacy line (steps 1 and 3 only); 1px divider; navigation row (ghost Back bottom left, Skip as an underlined link with a 24px hit height bottom right).
- **Footer matrix:** step 1 has no Back, and Skip until a contact exists, then Continue with the count. Step 2 has Back, and Skip, then Continue. An onboarding guide has Back to the opener, no Skip, and Continue to step 3 that is always enabled: outline until a result, then primary, or outline "Continue without AI" after a failure. Step 3 has Back only. The footer sits at the bottom when content fits; otherwise it follows the content and the pane scrolls. It never covers content.
- **Guides:** the local AI and assistant guides mount at `/onboarding/local-ai` and `/onboarding/assistant` inside the frame. They add no step: they show the step they return to.
- **Focus and titles:** on any step or guide change, focus goes to the `h1` (`tabindex="-1"`), which starts with an `sr-only` "Step n of 3:". The document title reads like "Step 2 of 3: Ask your contacts — PersonalFLOW". Step changes have no transition (the graph fill is the only animation). Focus never drops to the body. Continue appearing, status changes and the graph fill take no focus.
- **Live region:** one polite onboarding region, always mounted outside the shell. One message per outcome: a count plus the next step ("512 contacts added from Apple Contacts. Continue is available."). Progress at most every 25%. Assertive only for failures the user did not cause. No announcements for marks, Continue or nodes.
- **Language:** a labelled language control sits at the top right of the step-1 pane. Its options are written in their own language with a `lang` attribute, and `<html lang>` follows the choice live (`index.html` is fixed to `en` today).
- **Graph pane:** not interactive and not in the tab order. The canvas is `aria-hidden`; header, legend and caption are DOM text in a labelled region, and the legend count is not a live region. With no contacts it shows placeholders (orange "You" node, dashed nodes and edges, caption "waiting"), never sample people. Fill: at most 300ms per batch, at most 3 redraws a second, no transition after a 5-second cap, one step with reduced motion. Organisation nodes are at least 1.5× the contact size, with labels only where nothing overlaps. Kinds are never told apart by colour alone.
- **Dialogs** trap focus, close on `Esc`, return focus to the opener and never stack.
- **i18n namespaces:** `onboarding.steps|contacts|ai|assistant|localAi|summary|graph|status.*`, `import.exportHints.*`.

## Cross-Story Dependencies

- Epic 93 needs Epics 90, 91 and 92: 90.7 (setup building blocks), 90.1/90.2 (import engine, Windows export steps), 90.8 (`empty-choices`, the compact `choice-row`), 91.9 (local AI guide), 92.4 (assistant guide; 92.x's registration-failure layout relies on 93.1's "Continue without AI").
- Epic 94 (Story 94.4) depends on 93.1's `UserService.getOnboardingStatus`.
- Inside the epic, 93.1 (frame, footer, live region, routing, status reader) comes first. 93.2 (graph pane) is used by 93.3–93.8. 93.3 hosts 93.4–93.6. 93.7 and 93.8 depend on the guides being mounted in the frame. 93.9 rewrites `OnboardingComplete.tsx`. 93.10 runs last over the whole flow.
- **Open UX items carried as story notes:** OQ1 (exact privacy sentences) and OQ17 (rules and strings taken from the mocks are sample copy, fine behind i18n keys). OQ6 ("You" and helper nodes outside onboarding: not drawn there). OQ5 (closing the import dialog mid-import). DESIGN visual items 1 (dark-mode ring), 2 (density and labels at about 500 contacts in 544px), 4 (dark contact node `#6BA3D6` vs `--chart-3` `#60A5FA`) and 5 (step 1 with the real graph, the import dialog, the contact form and 200% zoom are not drawn).
