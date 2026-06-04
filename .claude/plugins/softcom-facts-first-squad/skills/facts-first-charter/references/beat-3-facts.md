# Beat 3 — Facts

**Time-box:** ½ day. **Participants:** solo slice owner. **Output:** a fully-red test suite that constrains the slice.

## Purpose

Before writing a single line of production code, write every check that the slice must satisfy. By the end of this beat, the slice is fully constrained by red facts. The only way to make the slice green is to implement it correctly.

This is the beat where superpowers and Claude-Code agents are most useful.

## What gets written in beat 3

The Gherkin scenarios from beat 2 are already in the repo and red. Beat 3 adds the layers below them so that _every_ claim from the Frame doc has a mechanical check.

| Claim type                  | Becomes a fact via                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| User-visible behavior       | Gherkin scenario (already from beat 2)                                                           |
| API contract                | Contract test (Pact / OpenAPI validator / type-level test)                                       |
| Schema shape / validation   | Schema validator test                                                                            |
| Authorization rule          | Auth-policy test, often parameterized                                                            |
| Audit trail requirement     | Gherkin assertion: "Then an audit record is written"                                             |
| Accessibility no-go         | axe-core assertion in component / e2e test                                                       |
| Privacy no-go (PII in logs) | Log-scanner test that fails on regex match                                                       |
| Performance / SLO budget    | Lighthouse / k6 / custom budget gate in CI                                                       |
| Backward compatibility      | Contract diff check vs. the published version                                                    |
| Domain conformance          | Schema validator in CI (eCH for eGov · IEC 61968 / CIM for Energy · GTFS / GTFS-RT for Mobility) |
| Internal invariants         | Property-based tests (fast-check / hypothesis)                                                   |

## Order of writing

1. Start from the Gherkin scenarios that are already red.
2. For each `Then`, decide what layer enforces it. Write that layer's test next, also red.
3. Move outward from the user-facing assertion toward the contract test, then toward unit / property tests where needed.
4. Last, encode the no-gos from the Frame doc as their own checks.

Do **not** write any production code in this beat. If a test is hard to write because the code shape is unclear — write a stub interface, not the implementation. The point is to get the constraint set complete and red.

## superpowers / Claude-Code usage

This is the beat where AI-assisted implementation pays off most. The slice is fully specified, the contract is in the repo, and the tests are red. An agent can now make progress without inventing intent.

Recommended prompt shape for the agent:

> "The contract is at `path/to/contract.yaml`. The acceptance scenarios are at `path/to/scenarios.feature`. The current test failures are <paste>. Write the smallest production code that turns the failing tests green without touching the contract or scenarios."

The contract and scenarios become the agent's grounding. Without them, the agent invents — and that is where bugs and rework come from.

## Exit criteria — green to enter beat 4

- Every claim from the Frame doc has at least one red test pointing at it.
- Every no-go has at least one red test pointing at it.
- The test suite runs in CI and is red on the correct lines (sanity check: no green-by-accident).
- A stub of the production code exists where needed to make tests compile / load.

No production logic. Only failing checks.

## Common mistakes

- **Writing production code first.** This is the failure mode the entire charter exists to prevent. Don't.
- **Tests that pass by accident.** Run the failing test against a wrong-on-purpose implementation to confirm it actually fails.
- **Skipping no-gos.** No-gos are the highest-leverage facts because they catch entire classes of regression. Always write them.
- **Mocking the contract.** The contract is the thing being asserted. Mock the world _outside_ the contract, never the contract itself.
