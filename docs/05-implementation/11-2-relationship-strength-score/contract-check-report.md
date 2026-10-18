## Contract-check report — contract.md (Story 11.2)

Framework: spec-kit/BMAD hybrid repo, native engine; artifacts beside the slice. `source_class: non-confidential`.
HTML companion not rendered (markdown canonical; render on request with softcom-render).

| ID | Statement | Tag | Verification |
| --- | --- | --- | --- |
| AC-001 | Formula examples 100/strong and 18/cold | fact | unit test |
| AC-002 | Integer 0..100, consistent band | fact | property test |
| AC-003 | Monotone in interactions, recency, coattend | fact | property test |
| AC-004 | No signals -> none / 0 | fact | unit test |
| AC-005 | All components persisted | fact | repository integration |
| AC-006 | Cascade delete + reversible migration | fact | migration integration |
| AC-007 | Scorer inputs (12m, channels, meetings, declined excluded) | fact | service integration |
| AC-008 | No observations written | fact | row-count assertion |
| AC-009 | Nightly pass, boot catch-up, batches of 500 | fact | fake-timer unit |
| AC-010 | 30 s debounced per-contact recompute | fact | fake-timer unit |
| AC-011 | Notify only on real insert | fact | unit test |
| AC-012 | get/recompute/list handlers | fact | unit test |
| AC-013 | Channels reachable end to end | fact | contract snapshot |
| AC-014 | strength sort | fact | real-SQLite test |
| AC-015 | Strength column accessible | fact | component test |
| AC-016 | Header chip with reasons | fact | component test |
| AC-017 | Locale parity | fact | locale-parity test |
| AC-018 | No network in scoring | fact | grep guard |
| - | Attio does not document its levels | commentary | none |

### Totals

- 18 facts, 1 commentary, 0 deleted. Net: 18 verifiable claims.

### Red flags

- Gherkin scenario 1 was loose ("good or strong"): tightened to the computed value (score 87, strong).
- Universal no-gos: audit (AC-008), a11y (AC-015/016), privacy (AC-018), domain conformance (AC-001..003), performance (AC-009), backward compatibility (AC-013) all present.
- No `manual review gate` facts.

Cleaned doc: contract.md is already in fact form (every row has an id and a verification method). Next: ship (red tests first).
