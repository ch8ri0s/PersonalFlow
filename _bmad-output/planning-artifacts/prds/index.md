# PRDs — Index

One folder per PRD run, named `prd-<project>-<date>/`, with the PRD itself in `prd.md` and its companions beside it. This is where `bmad-prd` writes. This index also lets skills that look for `{planning_artifacts}/*prd*/index.md` find the PRDs.

| PRD                                                                          | Scope                                                                                                                                                                                     | Status                                                                                        |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [Product PRD](./prd-PersonalFlow-2026-01-28/prd.md) (2026-01-28)             | The whole product: vision, journeys, scoping, `FR1`–`FR80`, NFRs. Its 2026-07-03 addendum covers the Architecture-Remediation program (Epics 50–59).                                      | Base PRD. Every initiative PRD layers on it.                                                  |
| [Assistant Front-End PRD](./prd-PersonalFlow-2026-09-08/prd.md) (2026-09-08) | One initiative: retire the built-in Gmail integration and make an AI assistant the primary daily surface (`FR-1`–`FR-36`). Drives Epics 69–73 and 77–85. `parent_prd` is the Product PRD. | Final. Read with `addendum.md` and `architecture-overrides-2026-10-03.md` in the same folder. |

Companions in `prd-PersonalFlow-2026-09-08/`: `addendum.md` (downstream material, not requirements), `architecture-overrides-2026-10-03.md`, `reconcile-adr-013.md`, `reconcile-brainstorm-intent.md`, `reconcile-mcp-discovery.md`, `review-rubric.md`.

Related product framing outside this folder: [`../prfaq-PersonalFlow.md`](../prfaq-PersonalFlow.md) (left at the path `bmad-prfaq` writes to).
