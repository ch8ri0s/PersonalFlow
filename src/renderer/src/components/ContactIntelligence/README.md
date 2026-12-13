# Contact Intelligence

What lives here now:

- **Profile gaps ("What to fix")**: `ProfileGapsPanel`, `WhatToFix*`,
  `ProfileGap*`, `GapDispositionNotice`, `ReconnectSuggestionsList`, and the
  `hooks/use*Gap*` / `useProfileGaps` / `useReviewDispositions` hooks.
- **Merge source badge parts** (Story 39.2/39.3): `components/MergeFieldComparison`,
  `SourceProvenanceBadge`, `PreAuditMarker` and `utils/mergeModalHelpers`. They
  have no mount site yet; wiring them into the live merge UI is tracked in
  DW-1132.

The `ContactIntelligencePanel` tree (Gmail suggestions, duplicate merge modal,
contact enhancement, profile data) was only reachable through the unmounted
`AIAssistantPanel` and was deleted in DW-151.
