# Planning Artifacts — Folder Map

BMAD planning outputs for PersonalFLOW. One folder per artifact type; each type has an `index.md` that says which document is current. Reorganized 2026-10-08. Every move is recorded in git and every reference in the repo was rewritten.

| Path                     | What lives there                                                                                                                                                            | Written by                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `architecture.md`        | Architecture spine (AD-1..AD-28). Pinned by the root `CLAUDE.md` — do not move.                                                                                             | `bmad-architecture`                                          |
| `architecture/`          | Per-initiative architecture runs (`architecture-<project>-<initiative>-<date>/`).                                                                                           | `bmad-architecture`                                          |
| `prds/`                  | One folder per PRD (`prd-<project>-<date>/prd.md` + companions). [`prds/index.md`](./prds/index.md) lists them.                                                             | `bmad-prd`                                                   |
| `prfaq-PersonalFlow.md`  | Working-backwards press release + FAQ.                                                                                                                                      | `bmad-prfaq` (fixed path)                                    |
| `ux-designs/`            | One folder per UX run (`ux-<project>-<date>/`: `DESIGN.md` + `EXPERIENCE.md`, or the legacy spec). [`ux-designs/index.md`](./ux-designs/index.md) lists them.               | `bmad-ux`                                                    |
| `epics/`                 | One `epic-NN-<slug>.md` per epic, one `program-<slug>.md` per multi-epic program, and [`epics/index.md`](./epics/index.md), the registry of every epic number.              | `bmad-create-epics-and-stories`, then sharded                |
| `research/`              | Research runs (`<type>-<topic>-<date>/`) and standalone reports.                                                                                                            | `bmad-deep-recon`                                            |
| `reviews/`               | Implementation-readiness reports, reviews of planning documents, sprint-change proposals.                                                                                   | `bmad-sprint-planning`, `bmad-review`, `bmad-correct-course` |
| `archive/`               | Superseded documents kept as history: pre-2026-04-26 epic sources and their monolith backup, and the AI Agent CLI and Assistant Proposals programs (superseded 2026-10-05). | —                                                            |
| `signing-server-spec.md` | Standalone spec for the license signing server (Epic 24). Not a BMAD output.                                                                                                | —                                                            |

## Rules

- **Never create `epics.md` here.** That filename was shared by every epics run; on 2026-08-14 one run overwrote another program's only copy. A new program is written to `epics/program-<slug>.md`, then each `## Epic N:` section is moved verbatim into `epics/epic-NN-<slug>.md`. The team guard in `_bmad/custom/bmad-create-epics-and-stories.toml` enforces this.
- **A program is finished when it is tracked:** a registry line in `epics/index.md` and epic and story keys in `../implementation-artifacts/sprint-status.yaml`, edited surgically and never regenerated.
- **Skills that write to this folder's top level** — `bmad-sprint-planning` (`implementation-readiness.md`), `bmad-correct-course` (`sprint-change-proposal-<date>.md`) — leave their output at the fixed path. Once it has been acted on, move it into `reviews/` with a date in the name.
- **Superseded documents go to `archive/`.** Frontmatter `status: superseded` plus a banner naming the replacement.
- **Cite epics and stories by file and heading** (`epics/epic-54-outlook-contacts-sync.md` § "Story 54.1"), not by line number. Line numbers in story specs written before 2026-10-08 point into the program documents of that day; `git show f41f55a07:<old path>` recovers them.
- `.memlog.md` files are BMAD session logs. They are history; do not edit them by hand.
