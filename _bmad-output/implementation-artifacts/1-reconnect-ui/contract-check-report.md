# Contract-check report: 1-reconnect-ui

Framework: BMAD (artifacts beside the story). source_class: non-confidential.

| ID     | Statement                                                                    | Tag        | Verification                      |
| ------ | ---------------------------------------------------------------------------- | ---------- | --------------------------------- |
| AC-001 | Hook returns suggestions/loading/error, error never empty list               | fact       | unit test                         |
| AC-002 | List renders localized title/description, urgency text, action label, key=id | fact       | component test, real en.json      |
| AC-003 | Row is keyboard button with aria-label, navigates to contact                 | fact       | component test                    |
| AC-004 | Loading/error/empty distinct                                                 | fact       | component test                    |
| AC-005 | Third tab `reconnect`, `?tab=reconnect`                                      | fact       | ReCheckQueue test                 |
| AC-006 | en/fr key parity                                                             | fact       | unit test                         |
| AC-007 | relationship: exception not widened                                          | fact       | existing allowlist tests, no diff |
| none   | Dashboard teaser later                                                       | commentary | out of scope                      |

Totals: 7 facts, 1 commentary, 0 deleted. No manual review gates.

Red flags: no audit-trail claim (read-only UI, accepted); no performance budget (25-item list, accepted); no backward-compat contract change (client and types already shipped).

Gaps carried from the frame: story claims UI exists (false); placement chosen by frame; max_tokens unset.
