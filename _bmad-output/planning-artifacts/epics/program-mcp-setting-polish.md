---
status: abandoned
stepsCompleted: [1, 2]
abandonedAt: '2026-10-16'
abandonedReason: 'Duplicate of Story 69.9 (and 71.3/71.4 for mcp_allow_* retirement). No Epic 89 assigned. Story 69.9 amended the same day for a fixture-tolerant demystifier so it is not gated on 69.3.'
supersededBy:
  - ./epic-69-one-command-surface.md#story-699-manage-ai-agent-access-from-one-settings-panel
  - ./epic-71-per-assistant-permissions-activity.md
program: 'mcp-setting-polish'
epicNumberCeiling: 88
nextEpicNumber: null
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
---

# PersonalFlow — MCP Setting Polish program — ABANDONED

## Verdict (2026-10-16)

This create-epics-and-stories run stopped after requirements inventory + epic proposal. The proposed work is **already covered** by the Assistant Front-End program:

| Draft FR-MSP* intent                                                                               | Canonical home           |
| -------------------------------------------------------------------------------------------------- | ------------------------ |
| AI Agent Access panel, consent, data-flow sentence, audit-linked enable/disable, demystifier, i18n | **Story 69.9**           |
| Retire `mcp_allow_*` settings + gate                                                               | **Story 71.3**           |
| Per-host settings UI                                                                               | **Story 71.4**           |
| Multi-host snippets                                                                                | **Stories 69.10 / 70.5** |

**No Epic 89 (or later) was assigned.** Do not register this program in `epics/index.md` or `sprint-status.yaml`.

**Follow-through done in the same session:** Story 69.9 was amended so **What does my assistant see?** may ship on a pinned fixture until Story 69.3's catalog exists, then rebuild from the catalog. Implement **69.9**, not a new epic.

## Retained inventory (reference only)

The Step 1 requirements inventory that led to this conclusion is kept below so the overlap analysis is auditable. It must not be sharded into `epic-89-*.md`.

<details>
<summary>Abandoned requirements inventory (FR-MSP1–10)</summary>

### Functional Requirements (abandoned program scope)

- FR-MSP1: AI Agent Access naming; MCP only in snippets → **69.9**
- FR-MSP2: `mcp_enabled` master switch, default off → **69.9**
- FR-MSP3: Consent dialog before enable → **69.9**
- FR-MSP4: Data-flow sentence → **69.9**
- FR-MSP5: Audit-linked enable confirmation → **69.9**
- FR-MSP6: Disable → next-call `MCP_DISABLED` copy → **69.9**
- FR-MSP7: Retire category toggles + restart copy → **71.3 / 71.4**
- FR-MSP8: Demystifier (now fixture-tolerant in 69.9) → **69.9**
- FR-MSP9: Snippet copy + aria-live → **69.9** (multi-host → 69.10)
- FR-MSP10: i18n en/fr + PersonalFLOW branding → **69.9**

### Proposed epic (never approved / never numbered)

- ~~Epic 89: Trustworthy AI Agent Access Settings~~ — duplicate of 69.9

</details>
