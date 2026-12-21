---
slice: 1-reconnect-ui
source: _bmad-output/implementation-artifacts/55-2-reconnect-suggestions-a-working-backend-for-the-dead-ui.md
status: framed-with-gaps
tribe: personal (no Softcom Tribe; universal six no-gos)
source_class: non-confidential
---

# Frame: 1-reconnect-ui

## Gaps (non-interactive mode)

> Gap: Story 55.2 says the UI "already exists" (useConnectionRecommendations.ts:77). It does not: `connectionRecommendationTypes.ts` records that EngagementSuggestionsTab never existed; issue #741 is the surfacing work. The slice builds the consumer from scratch.
> Gap: Placement is "Dashboard or Re-check queue per the story"; the story names neither. Decision taken here: a third "Reconnect" tab on the Re-check Queue (`?tab=reconnect`), the freshness work queue where 49.5 already put What to Fix. Dashboard untouched.
> Gap: Story 55.2 body still describes a snake_case renderer type; the shipped type is camelCase with i18n keys (its `resolution` field). Code wins.
> Gap: Loop budget max_tokens unset (no pilot data); other limits default.

## 1. Outcome

A networker opening the Re-check Queue sees a "Reconnect" tab listing contacts going cold, stalest first, each with a localized title, urgency and suggested channel, and can open the contact in one click.

## 2. Appetite

1 engineer-day. Loop budget: max_iterations 40, wall_clock 8h, on_breach escalate, max_tokens gap.

## 3. No-gos (each with a check)

| No-go                                                                                 | Check                                                                                     |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Accessibility: urgency not by colour alone, rows are keyboard buttons with aria-label | component test asserts urgency text + button role + aria-label                            |
| i18n: no hardcoded strings, en+fr parity                                              | component test loads real en.json; fr key parity test                                     |
| Do not widen the `relationship:` preload exception                                    | no diff in `ipcChannelAllowlist.ts` / `securityConfig.ts`; existing allowlist tests green |
| Stable React keys                                                                     | key = suggestion.id (reorder test)                                                        |
| Errors never shown as "nothing to reconnect"                                          | test: failed call shows error state                                                       |
| Backward compat: Verification and What to Fix tabs unchanged                          | existing ReCheckQueue tests green                                                         |

## 4. Out of scope

- Dashboard tile; backend changes; acting on the channel (mailto/phone/LinkedIn deep links); urgency filter UI; dismiss/snooze.

## 5. Open questions / pair

- Does Olivier want a Dashboard teaser later? Not blocking.
- Pair: Olivier (async PR review).
