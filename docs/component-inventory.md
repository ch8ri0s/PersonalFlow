# PersonalFlow UI Component Inventory

> Comprehensive inventory of all React UI components, hooks, pages, and state management in the PersonalFlow CRM application.

**Tech Stack**: React 19 + TypeScript 5.x + Tailwind CSS v4 + Radix UI + shadcn/ui

**Last Updated**: January 2026

---

## Table of Contents

1. [Component Overview](#1-component-overview)
2. [Feature Components](#2-feature-components)
3. [Shared and Utility Components](#3-shared-and-utility-components)
4. [UI Library and Design System](#4-ui-library-and-design-system)
5. [Pages and Routes](#5-pages-and-routes)
6. [Custom Hooks Catalog](#6-custom-hooks-catalog)
7. [State Management](#7-state-management)
8. [Component Patterns and Conventions](#8-component-patterns-and-conventions)

---

## 1. Component Overview

### Summary Metrics

| Metric                       | Count  |
| ---------------------------- | ------ |
| Total TSX files              | 447    |
| Component TSX files (no tests/stories) | 424    |
| Component directories        | 107    |
| App-level hooks              | 87     |
| Feature-level hooks (co-located) | 59     |
| Storybook story files        | 18     |
| Zustand stores               | 2      |
| React contexts               | 1      |
| Pages (routes)               | 12     |

### Feature Component Directory Map

| Feature Directory       | Purpose                            | Files | Hooks |
| ----------------------- | ---------------------------------- | ----- | ----- |
| AIAssistant/            | AI chat panel and intelligence      | 26    | 2     |
| BulkImport/             | CSV import wizard                   | 52    | 9     |
| ContactModal/           | Contact create/edit wizard          | 36    | 5     |
| ContactTable/           | Virtualized contact list            | 10    | 3     |
| CompaniesTable/         | Virtualized company list            | 8     | 2     |
| ContactDetail/          | Contact detail view and tags        | 6     | 0     |
| ContactEnhancement/     | LinkedIn enrichment sidebar         | 53    | 10    |
| ContactIntelligence/    | Gmail, duplicates, bulk add         | 47    | 8     |
| Company/                | Company management and merge        | 26    | 2     |
| CompanyAutocomplete/    | Company search autocomplete         | 7     | 5     |
| CompanyInsightsPanel/   | Company analytics cards             | 11    | 4     |
| CompanyDetail/          | Company detail view                 | 5     | 0     |
| DuplicateManagement/    | Duplicate detection and merge       | 69    | 7     |
| RelationshipGraph/      | Network visualization               | 16    | 0     |
| settings/               | Application settings panels         | 13    | 0     |
| sidebar/                | Navigation sidebar                  | 5     | 0     |
| intelligence/           | Network health and analytics        | 17    | 0     |

---

## 2. Feature Components

### 2.1 AIAssistant/ -- AI Chat and Intelligence Panel

**Root path**: `src/renderer/src/components/AIAssistant/`

The AI assistant provides a contextual chat interface, processing dashboards, and intelligence panels for company research and report insights.

| File | Type | Description |
| ---- | ---- | ----------- |
| `AIAssistantPanel.tsx` | Component | Main panel container; manages chat, processing, and panel switching |
| `index.ts` | Barrel | Public exports |

**components/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `AIContextualChat.tsx` | Component | Context-aware chat interface with message history |
| `AIProcessingDashboard.tsx` | Component | Dashboard showing AI processing pipeline steps |
| `ChatInput.tsx` | Component | Message input with submit handling |
| `ChatMessage.tsx` | Component | Individual chat message bubble (user or AI) |
| `LoadingIndicator.tsx` | Component | Animated loading state for AI responses |
| `ProcessingStepCard.tsx` | Component | Individual processing pipeline step card |
| `QuickActions.tsx` | Component | Predefined action buttons for common AI tasks |

**components/utils/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `chatQuerySuggestions.ts` | Utility | Generates contextual query suggestions |
| `chatResponseGenerator.ts` | Utility | Formats and generates AI response content |
| `processingStepsGenerator.ts` | Utility | Creates processing pipeline step definitions |

**panels/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `CompanyIntelligencePanel.tsx` | Component | Company-focused intelligence analysis panel |
| `ReportInsightsPanel.tsx` | Component | Report-based insights display panel |

**panels/components/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `InsightCard.tsx` | Component | Individual insight display card |
| `QuickMetricsSection.tsx` | Component | Summary metrics row within panels |
| `SuggestionCard.tsx` | Component | Actionable suggestion card |

**panels/utils/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `insightsGenerator.ts` | Utility | Generates intelligence insights from data |

**ui/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `AIContextBar.tsx` | Component | Context indicator bar showing active AI context |
| `ResizeHandle.tsx` | Component | Draggable resize handle for panel width |

**ui/components/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `StatusIndicator.tsx` | Component | AI status dot indicator (ready, processing, error) |

**ui/utils/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `contextInfo.ts` | Utility | Context information helpers |

**hooks/**

| File | Description |
| ---- | ----------- |
| `useChatMessages.ts` | Manages chat message state, sending, and history |
| `useReportInsights.ts` | Fetches and manages report-based insights |

---

### 2.2 BulkImport/ -- CSV Import Wizard

**Root path**: `src/renderer/src/components/BulkImport/`

Multi-step wizard for importing contacts from CSV files. Includes file upload, column mapping, import execution, and result display, plus import history management.

**Top-level components:**

| File | Type | Description |
| ---- | ---- | ----------- |
| `CSVUploadZone.tsx` | Component | File upload interface with drag-and-drop |
| `ColumnMappingInterface.tsx` | Component | Column-to-field mapping configuration |
| `ImportExecution.tsx` | Component | Import progress and execution display |
| `ImportHistory.tsx` | Component | Historical import sessions view |
| `ImportOptionsPanel.tsx` | Component | Import configuration options panel |
| `ValidationResults.tsx` | Component | Pre-import validation results display |

**components/ -- File upload sub-components:**

| File | Description |
| ---- | ----------- |
| `UploadDropZone.tsx` | Drag-and-drop drop zone area |
| `UploadError.tsx` | File upload error display |
| `FileRequirements.tsx` | CSV format requirements info |
| `ValidationLoading.tsx` | Validation in-progress indicator |
| `ValidationPrompt.tsx` | Prompt to start validation |
| `ValidationResultsContent.tsx` | Detailed validation results |
| `ValidationSummaryCards.tsx` | Summary cards for validation outcome |

**components/ -- Mapping sub-components:**

| File | Description |
| ---- | ----------- |
| `MappingAlerts.tsx` | Mapping warnings and error alerts |
| `MappingHeader.tsx` | Mapping step header with stats |
| `MappingNavigation.tsx` | Navigation within mapping step |
| `MappingSummary.tsx` | Summary of mapped/unmapped columns |
| `MappingTable.tsx` | Full mapping table container |
| `MappingTableRow.tsx` | Individual column mapping row |

**components/ -- Import options sub-components:**

| File | Description |
| ---- | ----------- |
| `AdditionalImportOptions.tsx` | Extended import options panel |
| `AutoTagOption.tsx` | Auto-tagging toggle and configuration |
| `BatchSizeOption.tsx` | Batch size selection for import |
| `CompanyCreationOption.tsx` | Auto-create companies toggle |
| `DuplicateHandlingOptions.tsx` | Duplicate handling strategy selector |
| `DuplicateWarning.tsx` | Duplicate detection warning display |
| `ImportSettingsInfo.tsx` | Import settings summary info |
| `ImportSummaryBox.tsx` | Pre-import summary box |

**components/ -- Progress and results sub-components:**

| File | Description |
| ---- | ----------- |
| `ImportProgressState.tsx` | Active import progress state view |
| `ProgressCircle.tsx` | Circular progress indicator |
| `ProgressStats.tsx` | Import statistics during execution |
| `ImportCompleteState.tsx` | Import completion success view |
| `ImportErrorState.tsx` | Import failure error view |
| `ImportResultSummary.tsx` | Final import results summary |
| `ErrorBreakdownPanel.tsx` | Detailed error breakdown |
| `ErrorFilterButtons.tsx` | Error type filter buttons |
| `ErrorTable.tsx` | Tabular error display |

**components/ -- History sub-components:**

| File | Description |
| ---- | ----------- |
| `HistoryHeader.tsx` | Import history section header |
| `HistoryFilters.tsx` | History list filter controls |
| `HistorySessionsList.tsx` | List of past import sessions |
| `ImportSessionCard.tsx` | Individual session summary card |
| `SessionDateInfo.tsx` | Session date formatting display |

**hooks/**

| File | Description |
| ---- | ----------- |
| `useColumnMapping.ts` | Column mapping state and auto-mapping logic |
| `useConfidenceBadge.tsx` | Confidence score badge rendering |
| `useFileDrop.ts` | File drag-and-drop event handling |
| `useFileValidation.ts` | CSV file validation logic |
| `useImportExecution.ts` | Import process execution and IPC calls |
| `useImportHistory.ts` | Import history data fetching |
| `useImportProgress.ts` | Real-time import progress tracking |
| `useMappingValidation.ts` | Mapping completeness validation |
| `useTimeEstimation.ts` | Import time estimation calculations |

**utils/**

| File | Description |
| ---- | ----------- |
| `errorHelpers.tsx` | Error message formatting helpers |

---

### 2.3 ContactModal/ -- Contact Create/Edit Wizard

**Root path**: `src/renderer/src/components/ContactModal/`

Multi-step modal for creating and editing contacts. Supports two variants: a wizard flow (multi-step) and a form variant (single-page). Includes deduplication checking.

**Top-level:**

| File | Type | Description |
| ---- | ---- | ----------- |
| `ContactModal.tsx` | Component | Main modal container with variant switching |
| `index.tsx` | Barrel | Public exports |
| `types.ts` | Types | Modal-specific type definitions |

**components/**

| File | Description |
| ---- | ----------- |
| `StepIndicator.tsx` | Wizard step progress indicator dots |

**steps/**

| File | Description |
| ---- | ----------- |
| `InformationStep.tsx` | Contact info form (name, title, emails, phones) |
| `CompanyStep.tsx` | Company association step |
| `DeduplicationStep.tsx` | Legacy deduplication step wrapper |

**steps/components/**

| File | Description |
| ---- | ----------- |
| `ContactMethodsManager.tsx` | Email and phone number management UI |

**steps/DeduplicationStep/ -- Deduplication sub-module:**

| File | Description |
| ---- | ----------- |
| `index.tsx` | DeduplicationStep entry point |
| `types.ts` | Deduplication step types |
| `components/CheckingState.tsx` | Loading state during duplicate check |
| `components/DuplicatesFoundState.tsx` | View when duplicates are found |
| `components/NoDuplicatesState.tsx` | View when no duplicates are found |
| `components/DuplicatesList.tsx` | List of potential duplicate contacts |
| `components/MergeFieldSelector.tsx` | Field-by-field merge selection UI |
| `components/AdvancedSettings.tsx` | Advanced deduplication settings |
| `components/ErrorState.tsx` | Error state during deduplication |
| `hooks/useDeduplicationStep.ts` | Deduplication step state and logic |

**variants/**

| File | Type | Description |
| ---- | ---- | ----------- |
| `FormVariant.tsx` | Component | Single-page form layout variant |
| `FormVariantDialogs.tsx` | Component | Confirmation dialogs for form variant |
| `ValidationErrors.tsx` | Component | Validation error message display |
| `WizardVariant.tsx` | Component | Multi-step wizard layout variant |
| `WizardFooter.tsx` | Component | Wizard navigation footer (back/next/submit) |
| `WizardStepContent.tsx` | Component | Step content container with transitions |
| `WizardStepIndicator.tsx` | Component | Visual step progress indicator |
| `useFormVariantState.ts` | Hook | Form variant state management |
| `useWizardHandlers.ts` | Hook | Wizard navigation event handlers |
| `useWizardState.ts` | Hook | Wizard step and data state |
| `useWizardSubmit.ts` | Hook | Wizard submission logic |
| `wizardDataHelpers.ts` | Utility | Data transformation for wizard steps |
| `wizardValidation.ts` | Utility | Step-level validation rules |
| `workflowSteps.ts` | Utility | Step definitions and ordering |

---

### 2.4 ContactTable/ -- Virtualized Contact List

**Root path**: `src/renderer/src/components/ContactTable/`

High-performance virtualized table for displaying and managing the contact list. Supports inline editing, filtering, and bulk actions.

| File | Type | Description |
| ---- | ---- | ----------- |
| `VirtualizedContactTable.tsx` | Component | Main virtualized table with TanStack Table |
| `index.ts` | Barrel | Public exports |
| `components/ContactTableRow.tsx` | Component | Individual table row renderer |
| `components/ContactTableActions.tsx` | Component | Row-level action menu (edit, delete, merge) |
| `components/EditableCell.tsx` | Component | Inline-editable table cell |
| `hooks/useContactTableActions.ts` | Hook | Table action handlers (CRUD operations) |
| `hooks/useContactTableFilters.ts` | Hook | Filter state and filter logic |
| `hooks/useContactTableState.ts` | Hook | Table selection, sorting, pagination state |

---

### 2.5 CompaniesTable/ -- Virtualized Company List

**Root path**: `src/renderer/src/components/CompaniesTable/`

Virtualized table for the companies list view. Mirrors the ContactTable pattern.

| File | Type | Description |
| ---- | ---- | ----------- |
| `VirtualizedCompaniesTable.tsx` | Component | Main virtualized company table |
| `index.ts` | Barrel | Public exports |
| `hooks/useCompaniesTableActions.ts` | Hook | Company CRUD action handlers |
| `hooks/useCompaniesTableAnalytics.ts` | Hook | Company table analytics tracking |

---

### 2.6 ContactDetail/ -- Contact Detail View

**Root path**: `src/renderer/src/components/ContactDetail/`

Tag management and contact info display within the contact detail page.

| File | Type | Description |
| ---- | ---- | ----------- |
| `index.ts` | Barrel | Public exports |
| `components/AddTagPopover.tsx` | Component | Tag creation/selection popover |
| `components/TagBadge.tsx` | Component | Individual tag display badge |
| `components/TagsDisplay.tsx` | Component | Tags list with add/remove |
| `tabs/ContactInfoTab.tsx` | Component | Contact information tab content |

---

### 2.7 ContactEnhancement/ -- LinkedIn Enrichment Sidebar

**Root path**: `src/renderer/src/components/ContactEnhancement/`

Sidebar panel for enriching contacts with LinkedIn data. Includes embedded browser controls, profile search, field diff comparison, and suggestion management.

**Top-level components (7):**

| File | Description |
| ---- | ----------- |
| `ChangeHighlighter.tsx` | Highlights changed fields between original and enriched data |
| `ConfidenceIndicator.tsx` | Confidence score visual indicator |
| `EnhancedEnhancementSidebar.tsx` | Main enhancement sidebar container |
| `EnhancementProgress.tsx` | Enhancement pipeline progress tracker |
| `EnhancementSidebarPortal.tsx` | Portal-based sidebar for overlay rendering |
| `InlineEnhancementView.tsx` | Inline (non-sidebar) enhancement view |
| `RelationshipDiscovery.tsx` | Discovered relationships display |

**components/ (33 files):**

Includes browser controls (`BrowserControlsPanel`, `BrowserDebugSection`, `BrowserStatusBanner`, `BrowserTab`), enhancement views (`EnhancementEmptyView`, `EnhancementErrorView`, `EnhancementFooter`, `EnhancementHeader`, `EnhancementLoadingView`, `EnhancementSidebarLayout`), field diff views (`FieldDiffActions`, `FieldDiffRow`), LinkedIn integration (`LinkedInSearchInput`, `LinkedInSearchTab`, `ProfileCandidatesList`, `SelectedProfileView`), portal layout (`PortalContentArea`, `PortalFooter`, `PortalHeader`, `PortalSuggestedTab`, `PortalTabs`), progress tracking (`ProgressLog`, `ProgressStep`, `ProgressStepIndicator`), relationship items (`RelationshipHeader`, `RelationshipItem`), sidebar layout (`SidebarContent`, `TabNavigation`), and suggestions (`SuggestedUpdatesTab`, `SuggestionActions`, `SuggestionCard`, `SuggestionHeader`, `SuggestionValues`).

**hooks/ (10 hooks):**

| File | Description |
| ---- | ----------- |
| `useAcceptAllHandler.ts` | Accept all suggestions handler |
| `useContactEnhancement.ts` | Core enhancement workflow logic |
| `useEnhancementProgress.ts` | Enhancement progress state tracking |
| `useEnhancementSidebarState.ts` | Sidebar open/close and tab state |
| `useEnhancementSteps.ts` | Enhancement pipeline step management |
| `useFieldSelection.ts` | Field selection state for merge |
| `useLinkedInEventListeners.ts` | LinkedIn browser event handlers |
| `useLinkedInSearch.ts` | LinkedIn profile search logic |
| `usePortalDarkMode.ts` | Dark mode support for portal |
| `useSidebarResize.ts` | Sidebar drag-to-resize logic |

---

### 2.8 ContactIntelligence/ -- Gmail Integration and Duplicate Detection

**Root path**: `src/renderer/src/components/ContactIntelligence/`

Intelligence panel integrating Gmail contact suggestions, duplicate detection, bulk add, and contact enhancement. One of the larger feature modules.

**Top-level components (8):**

| File | Description |
| ---- | ----------- |
| `BulkAddContactModal.tsx` | Modal for bulk adding multiple contacts |
| `ContactEnhancementPanel.tsx` | Contact enhancement integration panel |
| `ContactIntelligencePanel.tsx` | Main intelligence panel container |
| `DuplicateContactsPanel.tsx` | Duplicate contacts detection panel |
| `DuplicateMergeModal.tsx` | Merge duplicate contacts modal |
| `GmailContactModal.tsx` | Individual Gmail contact import modal |
| `GmailSuggestionsPanel.tsx` | Gmail-suggested contacts panel |
| `ProfileDataPanel.tsx` | Profile data display panel |

**components/ (22 sub-components):**

Includes bulk add (`AdvancedOptionsSection`, `BulkAddModalContent`, `BulkContactForm`, `BulkContactItem`), contact overview (`ContactOverviewCard`), field comparison (`FieldComparisonCard`, `FieldComparisonRow`, `FieldSelectionCard`), Gmail integration (`GmailConnectionStatus`, `GmailPanelAlerts`, `GmailPanelContent`, `GmailPanelHeader`, `GmailSuggestionItem`, `GmailSuggestionsList`, `GmailSuggestionsListStates`), and merge workflow (`MergeContactOverview`, `MergeFieldComparison`, `MergeModalContent`, `MergeModalFooter`, `MergeModalHeader`, `SuggestedMergeCard`).

**hooks/ (8 hooks):**

| File | Description |
| ---- | ----------- |
| `useBulkAdd.ts` | Bulk contact add state and logic |
| `useContactEnhancement.ts` | Contact enhancement logic |
| `useContactIntelligenceAnalytics.ts` | Analytics tracking for intelligence features |
| `useContactModalState.ts` | Modal open/close state management |
| `useContactNameParsing.ts` | Name parsing and normalization |
| `useDuplicateDetection.ts` | Duplicate detection logic |
| `useGmailStatus.ts` | Gmail connection status |
| `useGmailSuggestions.ts` | Gmail suggested contacts fetching |

---

### 2.9 Company/ -- Company Management

**Root path**: `src/renderer/src/components/Company/`

Company listing, filtering, enrichment, and merge functionality.

**Top-level components (13):**

| File | Description |
| ---- | ----------- |
| `BulkEnrichmentDialog.tsx` | Bulk company enrichment dialog |
| `CompanyActionButtons.tsx` | Company action button group |
| `CompanyCard.tsx` | Company summary card |
| `CompanyExtractionDialog.tsx` | Company data extraction dialog |
| `CompanyFilters.tsx` | Company list filter controls |
| `CompanyIntelligencePanelHeader.tsx` | Intelligence panel header |
| `CompanyList.tsx` | Company list container |
| `CompanyStatsCard.tsx` | Company statistics card |
| `FieldComparison.tsx` | Side-by-side field comparison |
| `MergeOverview.tsx` | Merge overview summary |
| `MergePreview.tsx` | Merge result preview |
| `MergeStrategySelector.tsx` | Merge strategy selection (keep newer, keep older, etc.) |
| `SmartMergeDialog.tsx` | AI-assisted smart merge dialog |

**components/ (8 sub-components):**

`AnalysisProgress`, `CompanyActions`, `CompanyDetails`, `EnrichmentActions`, `EnrichmentErrors`, `EnrichmentOverview`, `EnrichmentProgress`, `EnrichmentResults`.

**hooks/**: `useBulkEnrichment.ts`, `useEnrichmentStatus.tsx`

---

### 2.10 CompanyAutocomplete/ -- Company Search Autocomplete

**Root path**: `src/renderer/src/components/CompanyAutocomplete/`

Autocomplete input for company search and selection, used in contact creation and editing.

| File | Type | Description |
| ---- | ---- | ----------- |
| `CompanyAutocomplete.tsx` (root) | Component | Root-level wrapper |
| `components/CompanyInput.tsx` | Component | Text input with autocomplete triggers |
| `components/DropdownContent.tsx` | Component | Dropdown results display |
| `hooks/useAutoSuggest.ts` | Hook | Auto-suggestion trigger logic |
| `hooks/useCompanyAutocompleteState.ts` | Hook | Autocomplete overall state |
| `hooks/useCompanyInput.ts` | Hook | Input value and change handling |
| `hooks/useCompanySearch.ts` | Hook | Company search IPC calls |
| `hooks/useDropdownVisibility.ts` | Hook | Dropdown open/close management |

---

### 2.11 CompanyInsightsPanel/ -- Company Analytics

**Root path**: `src/renderer/src/components/CompanyInsightsPanel/`

Analytics dashboard cards for company detail pages showing insights, metrics, and network analysis.

| File | Type | Description |
| ---- | ---- | ----------- |
| `CompanyInsightsPanel.tsx` (root) | Component | Root-level wrapper |
| `components/InsightsCard.tsx` | Component | General insights card |
| `components/LoadingState.tsx` | Component | Panel loading skeleton |
| `components/MetricsCard.tsx` | Component | Key metrics display card |
| `components/NetworkAnalysisCard.tsx` | Component | Network analysis visualization card |
| `components/RecommendedActionsCard.tsx` | Component | Recommended actions card |
| `hooks/useCompanyInsights.ts` | Hook | Company insights data fetching |
| `hooks/useCompanyMetrics.ts` | Hook | Company metrics computation |
| `hooks/useLocalInsights.ts` | Hook | Local (non-AI) insights generation |
| `hooks/useNetworkAnalysis.ts` | Hook | Network graph analysis for company |
| `types.ts` | Types | Panel-specific type definitions |
| `utils.ts` | Utility | Helper functions |

---

### 2.12 CompanyDetail/ -- Company Detail View

**Root path**: `src/renderer/src/components/CompanyDetail/`

Company detail page components including header, notes, and full detail view.

| File | Type | Description |
| ---- | ---- | ----------- |
| `CompanyDetailView.tsx` | Component | Full company detail layout |
| `CompanyDetailHeader.tsx` | Component | Company name, logo, actions header |
| `AddNoteDialog.tsx` | Component | Dialog for adding notes to a company |
| `NotesList.tsx` | Component | Company notes list display |
| `index.ts` | Barrel | Public exports |

---

### 2.13 DuplicateManagement/ -- Duplicate Detection and Merge

**Root path**: `src/renderer/src/components/DuplicateManagement/`

Comprehensive duplicate management system including list views, side-by-side comparison, N-way merge, batch review, merge history, and undo capabilities. The largest feature module by file count.

**Top-level components (12):**

| File | Description |
| ---- | ----------- |
| `BatchReviewQueue.tsx` | Batch duplicate review queue |
| `BatchSessionSummary.tsx` | Batch review session summary |
| `DiffHighlighter.tsx` | Text diff highlighting for field comparison |
| `DuplicateListView.tsx` | Main duplicate groups list |
| `DuplicateWarningModal.tsx` | Warning modal before merge |
| `MergeHistoryView.tsx` | Merge history timeline view |
| `MergePreviewPanel.tsx` | Merge result preview panel |
| `NWayMergePreview.tsx` | N-way (3+) merge preview |
| `NWayMergeView.tsx` | N-way merge interface |
| `RelationshipMergeSelector.tsx` | Relationship merge strategy selector |
| `SideBySideComparisonView.tsx` | Side-by-side duplicate comparison |
| `UndoConfirmationDialog.tsx` | Undo merge confirmation dialog |

**components/ -- Core sub-components (17):**

| File | Description |
| ---- | ----------- |
| `BatchReviewControls.tsx` | Batch review navigation controls |
| `BatchReviewStates.tsx` | Batch review loading/empty/error states |
| `ComparisonActions.tsx` | Comparison view action buttons |
| `ComparisonHeader.tsx` | Comparison view header |
| `ComparisonTable.tsx` | Field-by-field comparison table |
| `DuplicateGroupCard.tsx` | Duplicate group summary card |
| `DuplicateListControls.tsx` | List view filter and sort controls |
| `DuplicateListStates.tsx` | List view loading/empty/error states |
| `EmailPhoneSelector.tsx` | Email and phone merge selector |
| `EntityCard.tsx` | Entity preview card in merge view |
| `EntityCardsSection.tsx` | Section containing entity cards |
| `FieldComparisonRow.tsx` | Individual field comparison row |
| `FieldSelectionPanel.tsx` | Field selection panel for merge |
| `FieldValue.tsx` | Field value display with formatting |
| `HelpText.tsx` | Contextual help text |
| `MeetingSelector.tsx` | Meeting merge selector |
| `RelationshipSettingsPanel.tsx` | Relationship merge settings |

**components/mergeHistory/ (13 files):**

| File | Description |
| ---- | ----------- |
| `EmptyState.tsx` | No merge history state |
| `ErrorState.tsx` | History load error state |
| `LoadingState.tsx` | History loading skeleton |
| `MergeHistoryContent.tsx` | History content container |
| `MergeHistoryFilters.tsx` | History filter controls |
| `MergeHistoryHeader.tsx` | History section header |
| `MergeHistoryItem.tsx` | Individual merge history item |
| `MergeHistoryList.tsx` | Merge history list container |
| `MergeHistoryPagination.tsx` | History list pagination |
| `MergeItemActions.tsx` | History item action buttons |
| `MergeItemDetails.tsx` | History item expanded details |
| `MergeItemEntityInfo.tsx` | Entity info within history item |
| `MergeItemHeader.tsx` | History item header |
| `MergeItemUndoInfo.tsx` | Undo availability info |
| `formatters.ts` | Date and label formatters |
| `useMergeHistoryData.ts` | History data fetching hook |

**components/relationshipMerge/ (7 files):**

`PreviewText`, `RelationshipTypeSelector`, `SelectorHeader`, `StrategyOptionButton`, `constants.tsx`, `helpers.ts`, `types.ts`.

**components/undoDialog/ (6 files):**

`UndoDialogFooter`, `UndoDialogHeader`, `UndoMergeDetails`, `UndoReasonInput`, `UndoWarningSection`, `helpers.ts`.

**hooks/ (6 hooks):**

| File | Description |
| ---- | ----------- |
| `useBatchKeyboardShortcuts.ts` | Keyboard shortcuts for batch review |
| `useBatchReviewState.ts` | Batch review session state |
| `useComparisonState.ts` | Side-by-side comparison state |
| `useDuplicateListState.ts` | Duplicate list filtering and pagination |
| `useMergeFieldSelection.ts` | Field selection state for merge |
| `useMergeNotifications.ts` | Merge result notification logic |

---

### 2.14 RelationshipGraph/ -- Network Visualization

**Root path**: `src/renderer/src/components/RelationshipGraph/`

Knowledge graph visualization using `@xyflow/react` (React Flow). Displays entity relationships as an interactive network diagram.

| File | Type | Description |
| ---- | ---- | ----------- |
| `KnowledgeGraphView.tsx` | Component | Main graph view container |
| `ReactFlowGraph.tsx` | Component | React Flow graph renderer |
| `GraphControls.tsx` | Component | Zoom, pan, fit controls |
| `GraphEmptyState.tsx` | Component | Empty graph placeholder |
| `GraphExportButton.tsx` | Component | Export graph as image |
| `GraphLayoutSelector.tsx` | Component | Graph layout algorithm selector |
| `GraphLegend.tsx` | Component | Node/edge type legend |
| `GraphLoadingState.tsx` | Component | Graph loading skeleton |
| `GraphSizeWarning.tsx` | Component | Large graph performance warning |
| `GraphStatsPanel.tsx` | Component | Graph statistics panel |
| `NodeDetailsPanel.tsx` | Component | Selected node details panel |
| `EntityContextMenu.tsx` | Component | Right-click context menu on entities |
| `EntityDetailsModal.tsx` | Component | Entity details modal from graph |
| `entityIcons.ts` | Utility | Entity type icon mapping |
| `types.ts` | Types | Graph-specific type definitions |
| `index.ts` | Barrel | Public exports |

---

### 2.15 settings/ -- Application Settings

**Root path**: `src/renderer/src/components/settings/`

Settings panels for AI configuration, general preferences, integrations, privacy, and sync.

**panels/ (6 panels):**

| File | Description |
| ---- | ----------- |
| `AISettingsPanel.tsx` | AI model selection and configuration |
| `AppleContactsSyncPanel.tsx` | Apple Contacts sync settings |
| `GeneralSettingsPanel.tsx` | General application preferences |
| `IntegrationsPanel.tsx` | Third-party integrations settings |
| `PrivacySettingsPanel.tsx` | Privacy and data consent settings |
| `SyncSettingsPanel.tsx` | Data synchronization settings |

**components/ (3 shared components):**

| File | Description |
| ---- | ----------- |
| `SettingsRow.tsx` | Standard settings row layout (label + control) |
| `SettingsSearch.tsx` | Settings search/filter input |
| `SettingsSelect.tsx` | Settings dropdown select |

**modals/**

| File | Description |
| ---- | ----------- |
| `PromptManagementModal.tsx` | AI prompt template management modal |

---

### 2.16 intelligence/ -- Network Health Analytics

**Root path**: `src/renderer/src/components/intelligence/`

Network health dashboards, relationship visualization, and AI-driven recommendations.

**Top-level components (8):**

| File | Description |
| ---- | ----------- |
| `ConnectionRecommendationsPanel.tsx` | AI-driven connection recommendations |
| `DeduplicationReviewPanel.tsx` | Deduplication review panel |
| `InfluenceScoreWidget.tsx` | Contact influence score widget |
| `IntelligenceDashboard.tsx` | Main intelligence dashboard |
| `NetworkHealthDashboard.tsx` | Network health overview dashboard |
| `RelationshipMapComponent.tsx` | Relationship map visualization |
| `RelationshipTimelineComponent.tsx` | Relationship timeline display |
| `TagRecommendationPanel.tsx` | AI tag recommendations panel |

**components/ (4 sub-components):**

`HealthScoreCard`, `MetricCard`, `OverviewTab`, `RecommendationsTab`, `SegmentsTab`, `TrendsTab`.

---

### 2.17 sidebar/ -- Navigation Sidebar

**Root path**: `src/renderer/src/components/sidebar/`

Main application navigation sidebar with expanded and collapsed states.

| File | Type | Description |
| ---- | ---- | ----------- |
| `index.tsx` | Component | Sidebar container with state switching |
| `Expanded.tsx` | Component | Full sidebar with labels and icons |
| `Collapsed.tsx` | Component | Icon-only collapsed sidebar |
| `components.tsx` | Utility | Shared sidebar sub-components |

---

### 2.18 contact/ -- Streamlined Contact Forms

**Root path**: `src/renderer/src/components/contact/`

Streamlined (simplified) contact creation and editing forms used as alternatives to the full wizard flow.

| File | Description |
| ---- | ----------- |
| `StreamlinedContactForm.tsx` | Simplified contact creation form |
| `StreamlinedContactAdvanced.tsx` | Advanced options for streamlined form |
| `StreamlinedCompanyDialog.tsx` | Company association dialog |
| `StreamlinedConfirmationDialog.tsx` | Save confirmation dialog |
| `StreamlinedMergeDialog.tsx` | Inline merge dialog |

---

### 2.19 Additional Feature Directories

**CompanyTracking/**

| File | Description |
| ---- | ----------- |
| `CompanyDetail.tsx` | Company tracking detail view |

**ContactEnrichment/**

| File | Description |
| ---- | ----------- |
| `EnrichmentHistoryPanel.tsx` | Historical enrichment log panel |

**ContactMethods/**

| File | Description |
| ---- | ----------- |
| `ContactMethodsList.tsx` | Email and phone list display |

**Employment/**

| File | Description |
| ---- | ----------- |
| `EmploymentHistoryCard.tsx` | Employment history timeline card |

**Notes/**

| File | Description |
| ---- | ----------- |
| `EntityNotesTab.tsx` | Notes tab for entities (contacts and companies) |

**Interaction/**

| File | Description |
| ---- | ----------- |
| `InteractionTimeline.tsx` | Interaction history timeline |

**DetailPage/**

| File | Description |
| ---- | ----------- |
| `DetailPageHeader.tsx` | Shared detail page header layout |

**debug/**

Development-only debug panels:

| File | Description |
| ---- | ----------- |
| `ContactCreationDebugPanel.tsx` | Debug panel for contact creation flow |
| `tabs/DeduplicationTab.tsx` | Deduplication debug tab |
| `tabs/FormDataTab.tsx` | Form data inspector tab |
| `tabs/ValidationTab.tsx` | Validation state debug tab |
| `tabs/WorkflowTab.tsx` | Workflow execution debug tab |

**dialogs/**

| File | Description |
| ---- | ----------- |
| `MergeContactDialog.tsx` | Standalone merge contact dialog |

---

## 3. Shared and Utility Components

### 3.1 molecules/ -- Mid-Level Building Blocks

**Root path**: `src/renderer/src/components/molecules/`

| File | Description |
| ---- | ----------- |
| `PageHeader.tsx` | Reusable page header with title, subtitle, and action buttons |
| `StatCard.tsx` | Metric statistic card with icon, value, and trend indicator |

### 3.2 organisms/ -- Complex Composed Components

**Root path**: `src/renderer/src/components/organisms/`

| File | Description |
| ---- | ----------- |
| `TableCard.tsx` | Card wrapper for table views with header and actions |

### 3.3 shared/ -- Cross-Feature Shared Components

**Root path**: `src/renderer/src/components/shared/`

| File | Description |
| ---- | ----------- |
| `EditableCell.tsx` | Reusable inline-editable cell for table views |

### 3.4 ErrorBoundary/ -- Error Handling Components

**Root path**: `src/renderer/src/components/ErrorBoundary/`

Hierarchical error boundary system providing different recovery strategies at different levels.

| File | Description |
| ---- | ----------- |
| `ErrorBoundary.tsx` | Base error boundary class component |
| `AsyncErrorBoundary.tsx` | Error boundary for async/Suspense operations |
| `ComponentErrorBoundary.tsx` | Granular error boundary for individual components |
| `RouteErrorBoundary.tsx` | Route-level error boundary with full-page fallback |

### 3.5 Drawer/ -- Side Panel System

**Root path**: `src/renderer/src/components/Drawer/`

| File | Description |
| ---- | ----------- |
| `ContextualDrawer.tsx` | Slide-out drawer for entity detail panels |

### 3.6 SidePanel/ -- Contact Details Sidebar

**Root path**: `src/renderer/src/components/SidePanel/`

| File | Description |
| ---- | ----------- |
| `SidePanel.tsx` | Generic side panel container |
| `ContactDetailsSidebar.tsx` | Contact-specific side panel content |

### 3.7 Toolbar/ -- Page-Level Toolbar

**Root path**: `src/renderer/src/components/Toolbar/`

| File | Description |
| ---- | ----------- |
| `Toolbar.tsx` | Reusable page toolbar with search, filters, and actions |

### 3.8 Root-Level Components

**Root path**: `src/renderer/src/components/` (top-level files)

These components are used globally across the application.

| File | Category | Description |
| ---- | -------- | ----------- |
| `Header.tsx` | Layout | Application header bar with navigation and user menu |
| `UserNav.tsx` | Layout | User navigation dropdown menu |
| `LoadingSpinner.tsx` | Feedback | Reusable spinner loading indicator |
| `ErrorMessage.tsx` | Feedback | Inline error message display |
| `ErrorState.tsx` | Feedback | Full-page error state with retry action |
| `FormField.tsx` | Form | Reusable form field with label and validation |
| `AboutModal.tsx` | Modal | Application about/version dialog |
| `AddContactModal.tsx` | Modal | Quick add contact modal wrapper |
| `ContactsModal.tsx` | Modal | Contacts selection modal |
| `GlobalConfirmationModal.tsx` | Modal | Global confirmation dialog (driven by UIStore) |
| `MergeContactDialog.tsx` | Modal | Contact merge dialog |
| `FeedbackWidget.tsx` | Utility | User feedback submission widget |
| `UpdateNotification.tsx` | Utility | Application update notification banner |
| `ServiceStatusDebug.tsx` | Debug | Service health status debug panel |
| `ContactList.tsx` | Feature | Contact list (non-virtualized version) |
| `ContactTable.tsx` | Feature | Contact table wrapper component |
| `ContactTable.analytics.tsx` | Feature | Contact table analytics wrapper |
| `CompanyAutocomplete.tsx` | Feature | Company autocomplete wrapper |
| `CompanyInsightsPanel.tsx` | Feature | Company insights panel wrapper |
| `BusinessMetrics.tsx` | Dashboard | Business metrics display |
| `EngagementMetrics.tsx` | Dashboard | Engagement metrics display |
| `ConnectorAnalyticsDashboard.tsx` | Dashboard | Connector/integration analytics |

---

## 4. UI Library and Design System

### 4.1 shadcn/ui Base Primitives

**Root path**: `src/renderer/src/ui/shadcn/`

These are shadcn/ui components built on Radix UI primitives. They follow shadcn conventions and should not be modified directly; customization goes through the enhanced layer.

| File | Radix Primitive | Description |
| ---- | --------------- | ----------- |
| `alert.tsx` | -- | Alert component |
| `alert-dialog.tsx` | AlertDialog | Accessible alert dialog with overlay |
| `badge.tsx` | -- | Badge/chip component |
| `button.tsx` | -- | Button with variant system (default, destructive, outline, secondary, ghost, link) |
| `card.tsx` | -- | Card container with header, content, footer |
| `checkbox.tsx` | Checkbox | Checkbox input |
| `dialog.tsx` | Dialog | Accessible modal dialog |
| `dropdown-menu.tsx` | DropdownMenu | Dropdown menu with items, separators, sub-menus |
| `input.tsx` | -- | Text input |
| `label.tsx` | Label | Form label |
| `progress.tsx` | Progress | Progress bar |
| `radio-group.tsx` | RadioGroup | Radio button group |
| `scroll-area.tsx` | ScrollArea | Custom scrollbar container |
| `select.tsx` | Select | Dropdown select with search |
| `separator.tsx` | Separator | Visual separator line |
| `skeleton.tsx` | -- | Loading skeleton placeholder |
| `switch.tsx` | Switch | Toggle switch |
| `textarea.tsx` | -- | Multi-line text input |

### 4.2 Enhanced UI Components

**Root path**: `src/renderer/src/ui/`

Enhanced and custom components built on top of shadcn primitives or independently.

| File | Description |
| ---- | ----------- |
| `Alert.tsx` | Enhanced alert with icon and variant support |
| `Avatar.tsx` | User/entity avatar with fallback initials |
| `Badge.tsx` | Enhanced badge with additional variants |
| `Card.tsx` | Enhanced card component |
| `ConfirmationModal.tsx` | Reusable confirmation modal component |
| `DataTableToolbar.tsx` | Toolbar for data table filtering and actions |
| `DateRangePicker.tsx` | Date range picker input |
| `Form.tsx` | Form wrapper with React Hook Form integration |
| `Label.tsx` | Enhanced label component |
| `Popover.tsx` | Popover component |
| `Progress.tsx` | Enhanced progress bar |
| `RadioGroup.tsx` | Enhanced radio group |
| `Separator.tsx` | Enhanced separator |
| `Table.tsx` | Base table component |
| `TableShared.tsx` | Shared table utilities |
| `Tabs.tsx` | Tab navigation component |
| `Textarea.tsx` | Enhanced textarea |
| `Tooltip.tsx` | Tooltip with controlled/uncontrolled modes |

### 4.3 VirtualizedDataTable/ -- Virtualized Table System

**Root path**: `src/renderer/src/ui/VirtualizedDataTable/`

Reusable virtualized data table built on TanStack Table with virtual scrolling for large datasets.

| File | Type | Description |
| ---- | ---- | ----------- |
| `VirtualizedTable.tsx` | Component | Main virtualized table renderer |
| `VirtualizedDataTable.tsx` (parent) | Component | Root-level wrapper |
| `calculations.ts` | Utility | Row height and scroll calculations |
| `helpers.ts` | Utility | Table helper functions |

**components/**

| File | Description |
| ---- | ----------- |
| `EmptyState.tsx` | No data state for table |
| `PageSizeSelector.tsx` | Rows-per-page selector |
| `Pagination.tsx` | Table pagination controls |
| `TableBodyContent.tsx` | Table body with virtual row rendering |
| `TableHeaderCell.tsx` | Sortable/resizable header cell |
| `TableLayout.tsx` | Table layout container |

**hooks/**

| File | Description |
| ---- | ----------- |
| `usePaginationState.ts` | Pagination state management |
| `useTableInstance.ts` | TanStack Table instance setup |
| `useTableSettings.ts` | Table column and display settings |

### 4.4 TiptapEditor/ -- Rich Text Editor

**Root path**: `src/renderer/src/ui/TiptapEditor/`

Rich text editor built on Tiptap (ProseMirror).

| File | Description |
| ---- | ----------- |
| `TiptapEditor.tsx` (parent) | Editor component with toolbar |
| `formatJSON.ts` | JSON content formatting utility |

### 4.5 Storybook Stories

**UI library stories** (`src/renderer/src/ui/__stories__/`):

| Story File | Components Covered |
| ---------- | ------------------ |
| `Atoms.stories.tsx` | Typography, colors, spacing tokens |
| `Primitives.stories.tsx` | All shadcn/ui primitives |
| `Button.stories.tsx` | Button variants and states |
| `Card.stories.tsx` | Card compositions |
| `Input_Select_Switch_Badge.stories.tsx` | Form inputs and badges |
| `DropdownMenu.stories.tsx` | Dropdown menus |
| `Overlays.stories.tsx` | Dialogs, popovers, tooltips |
| `VirtualizedDataTable.stories.tsx` | Data table with mock data |

**Feature component stories** (co-located):

| Story File | Feature |
| ---------- | ------- |
| `ContactTable/__stories__/VirtualizedContactTable.stories.tsx` | Contact table |
| `CompaniesTable/__stories__/VirtualizedCompaniesTable.stories.tsx` | Companies table |
| `ContactIntelligence/__stories__/ContactIntelligence.stories.tsx` | Intelligence panel |
| `SidePanel/__stories__/SidePanel.stories.tsx` | Side panel |
| `molecules/__stories__/PageHeader.stories.tsx` | Page header |
| `molecules/__stories__/StatCard.stories.tsx` | Stat card |
| `organisms/__stories__/TableCard.stories.tsx` | Table card |
| `settings/panels/__stories__/GeneralSettingsPanel.stories.tsx` | Settings panel |
| `sidebar/__stories__/Sidebar.stories.tsx` | Sidebar |

**Storybook documentation** (`src/renderer/src/stories/docs/`):

`Navigation.mdx`, `Panels.mdx`, `Tables.mdx`, `UI.mdx`

---

## 5. Pages and Routes

### 5.1 Route Configuration

All routes are defined in `src/renderer/src/layout/AppRoutes.tsx` using React Router v6 with lazy loading via `React.lazy()` and `Suspense`.

### 5.2 Application Pages

| Route | Page File | Description |
| ----- | --------- | ----------- |
| `/` , `/dashboard` | `Dashboard.tsx` | Home dashboard with metrics and activity feed |
| `/contacts` | `Contacts.tsx` | Contact list with table, search, filters |
| `/contacts/:id` | `ContactDetail.tsx` | Individual contact detail view |
| `/import-contacts` | `ImportContacts.tsx` | Bulk CSV import wizard |
| `/companies` | `Companies.tsx` | Company list with table view |
| `/companies/:id` | `CompanyDetail.tsx` | Individual company detail view |
| `/network` | `Network.tsx` | Relationship graph visualization |
| `/duplicates` | `Duplicates.tsx` | Duplicate detection and merge management |
| `/settings` | `Settings.tsx` | Application settings with tabbed panels |
| `/oauth/callback` | `OAuthCallback.tsx` | OAuth redirect handler |
| `*` | `NotFound.tsx` | 404 page |

**Development-only routes:**

| Route | Page File | Description |
| ----- | --------- | ----------- |
| `/dev/error-boundary-test` | `ErrorBoundaryTest.tsx` | Error boundary testing page |

**Redirect routes:**

| Old Route | Redirects To |
| --------- | ------------ |
| `/organizations` | `/companies` |
| `/reports` | `/network` |
| `/batch-review/:batchId` | `/duplicates` |
| `/merge-history` | `/duplicates?tab=history` |

### 5.3 Page Sub-Components

Some pages have co-located sub-components:

**contacts/** (`src/renderer/src/pages/contacts/`):

| File | Description |
| ---- | ----------- |
| `index.tsx` | Contacts page composition |
| `ContactActions.tsx` | Contact page action buttons |
| `ContactModals.tsx` | Contact page modal orchestration |

**settings/** (`src/renderer/src/pages/settings/`):

| File | Description |
| ---- | ----------- |
| `index.tsx` | Settings page composition |
| `SettingsHeader.tsx` | Settings page header |
| `SettingsTabs.tsx` | Settings tab navigation |

**Network/** (`src/renderer/src/pages/Network/`):

| File | Description |
| ---- | ----------- |
| `NetworkControls.tsx` | Graph control panel |
| `NetworkGraphContainer.tsx` | Graph container with loading/error states |
| `NetworkHeader.tsx` | Network page header |
| `components/DepthControl.tsx` | Traversal depth slider control |
| `components/RelationsFilter.tsx` | Relationship type filter |
| `components/SearchInput.tsx` | Entity search input |

**companies/** (`src/renderer/src/pages/companies/`):

Test files for the companies page.

### 5.4 Layout Components

**Root path**: `src/renderer/src/layout/`

| File | Description |
| ---- | ----------- |
| `AppLayout.tsx` | Main application layout shell (sidebar + header + content area) |
| `AppRoutes.tsx` | Route definitions and lazy loading configuration |

---

## 6. Custom Hooks Catalog

### 6.1 App-Level Hooks

**Root path**: `src/renderer/src/hooks/app/`

Hooks for application-wide concerns: theme, settings, sidebar, analytics, and service readiness.

| Hook | Description |
| ---- | ----------- |
| `useAnalytics.ts` | Application analytics event tracking |
| `useAppState.ts` | Global application state aggregation |
| `useConnectors.ts` | External connector status management |
| `useIntegrationStatus.ts` | Third-party integration health status |
| `usePostHogAnalytics.ts` | PostHog analytics integration |
| `useServiceReadiness.ts` | Backend service readiness checks |
| `useSettings.ts` | Application settings read/write via IPC |
| `useSidebar.ts` | Sidebar expand/collapse state |
| `useStartupOptimization.ts` | Startup performance optimization |
| `useTheme.ts` | Theme mode management (light/dark/system) |
| `useToast.ts` | Toast notification trigger |
| `useTranslation.ts` | i18n translation helper |

### 6.2 Domain Hooks

**Root path**: `src/renderer/src/hooks/domain/`

Hooks encapsulating business logic for contacts, companies, tags, entities, duplicates, and graph operations.

| Hook | Description |
| ---- | ----------- |
| `useCompanyDetail.ts` | Company detail data fetching and state |
| `useCompanyIntelligence.ts` | Company intelligence data |
| `useCompanyOperations.ts` | Company CRUD operations via IPC |
| `useContactDetail.ts` | Contact detail data fetching and state |
| `useContactForm.ts` | Contact form data management |
| `useContactNavigation.ts` | Contact list navigation (next/prev) |
| `useContactNotes.ts` | Contact notes CRUD |
| `useContactOperations.ts` | Contact CRUD operations via IPC |
| `useContactTags.ts` | Contact tag management |
| `useDuplicateDetection.ts` | Duplicate detection logic |
| `useEntityNavigation.ts` | Entity-agnostic navigation |
| `useEntityNotes.ts` | Entity-agnostic notes CRUD |
| `useGraphData.ts` | Knowledge graph data fetching |
| `useGraphInteractions.ts` | Graph node/edge interaction handlers |
| `useGraphNavigation.ts` | Graph navigation and focus |
| `usePreSaveDuplicateCheck.ts` | Pre-save duplicate check before contact creation |
| `useStreamlinedContact.ts` | Streamlined contact operations |
| `useStreamlinedContactForm.ts` | Streamlined contact form state |
| `useStreamlinedWorkflow.ts` | Streamlined workflow execution |
| `useTagOperations.ts` | Tag CRUD and search operations |
| `useUnifiedData.ts` | Unified data fetching across entity types |

### 6.3 UI Utility Hooks

**Root path**: `src/renderer/src/hooks/ui/`

General-purpose UI hooks for async operations, debouncing, form validation, pagination, and user interactions.

| Hook | Description |
| ---- | ----------- |
| `useAsync.ts` | Generic async operation state (loading, data, error) |
| `useAsyncOperation.ts` | Async operation with success/error callbacks |
| `useClickOutside.ts` | Detect clicks outside a ref element |
| `useColumnPersistence.ts` | Persist table column visibility to localStorage |
| `useConfirmationModal.ts` | Confirmation modal trigger and state |
| `useDebounce.ts` | Debounced value with configurable delay |
| `useDeleteConfirmation.ts` | Delete confirmation dialog trigger |
| `useFormValidation.ts` | Form validation state and rules |
| `useIntersectionObserver.ts` | Intersection Observer wrapper for lazy loading |
| `useKeyPress.ts` | Keyboard shortcut and key press detection |
| `useLocalStorage.ts` | localStorage read/write with serialization |
| `usePagination.ts` | Pagination state (page, page size, total) |
| `useSettingsSearch.ts` | Settings panel search/filter |
| `useTableActions.ts` | Generic table action handlers |
| `useTableState.ts` | Generic table state (sort, filter, selection) |

### 6.4 Merge Operations Hooks

**Root path**: `src/renderer/src/hooks/mergeOperations/`

Specialized hooks for contact and entity merge operations including preview, execution, history, and undo.

| Hook | Description |
| ---- | ----------- |
| `useMergeOperations.ts` | Merge operations facade (combines sub-hooks) |
| `useMergeExecution.ts` | Merge execution via IPC with progress tracking |
| `useMergePreview.ts` | Merge result preview computation |
| `useMergeHistory.ts` | Merge history data fetching |
| `useMergeSnapshots.ts` | Pre-merge entity snapshot management |
| `useMergeUndo.ts` | Merge undo operation |
| `utils.ts` | Merge utility functions |
| `types.ts` | Merge operation type definitions |

### 6.5 Feature-Level Hooks Summary

These hooks are co-located with their feature components. See the individual feature sections above for complete listings.

| Feature | Hook Count | Key Hooks |
| ------- | ---------- | --------- |
| AIAssistant | 2 | `useChatMessages`, `useReportInsights` |
| BulkImport | 9 | `useColumnMapping`, `useFileDrop`, `useImportExecution`, `useImportProgress` |
| ContactModal | 5 | `useDeduplicationStep`, `useWizardState`, `useWizardHandlers`, `useWizardSubmit` |
| ContactTable | 3 | `useContactTableActions`, `useContactTableFilters`, `useContactTableState` |
| CompaniesTable | 2 | `useCompaniesTableActions`, `useCompaniesTableAnalytics` |
| ContactEnhancement | 10 | `useContactEnhancement`, `useLinkedInSearch`, `useSidebarResize` |
| ContactIntelligence | 8 | `useBulkAdd`, `useDuplicateDetection`, `useGmailSuggestions` |
| CompanyAutocomplete | 5 | `useCompanySearch`, `useAutoSuggest`, `useDropdownVisibility` |
| CompanyInsightsPanel | 4 | `useCompanyInsights`, `useCompanyMetrics`, `useNetworkAnalysis` |
| Company | 2 | `useBulkEnrichment`, `useEnrichmentStatus` |
| DuplicateManagement | 7 | `useBatchReviewState`, `useMergeFieldSelection`, `useMergeHistoryData` |

---

## 7. State Management

### 7.1 Zustand Stores

PersonalFlow uses Zustand for global state management with the `devtools` middleware for debugging.

#### UIStore (`src/renderer/src/stores/uiStore.ts`)

Manages all global UI state. Accessed via `useUIStore`.

**State slices:**

| Slice | Fields | Description |
| ----- | ------ | ----------- |
| Drawer | `drawerOpen`, `selectedEntityId` | Entity detail drawer panel |
| Sidebar panels | `detailsSidebarOpen`, `enhancementSidebarOpen`, `aiSidebarOpen`, `aiAssistantOpen`, `aiAssistantWidth` | Right-side panel states |
| Add contact modal | `showGlobalAddModal`, `submittingContact` | Global add contact modal |
| Confirmation modal | `confirmationModalOpen`, `confirmationModalLoading`, `confirmationOptions` | Global confirmation dialog |
| Global loading | `globalLoading`, `loadingMessage` | Application-wide loading overlay |

**Selectors** (for render optimization):

- `selectSidebars` -- sidebar panel states
- `selectConfirmationModal` -- confirmation modal state
- `selectGlobalLoading` -- loading state
- `selectDrawer` -- drawer state
- `selectGlobalAddModal` -- add modal state

#### ContactFormStore (`src/renderer/src/stores/contactFormStore.ts`)

Manages contact creation and editing form state. Accessed via `useContactFormStore`.

**State slices:**

| Slice | Fields | Description |
| ----- | ------ | ----------- |
| Form data | `formData` (ContactFormData) | First name, last name, job title, company, notes, emails, phones, LinkedIn URL |
| Workflow options | `workflowOptions` | Background mode, skip duplicate check, skip enrichment, auto-confirm |
| Validation | `validationErrors`, `touched` | Field-level validation errors and touched state |
| UI state | `isDirty`, `isSubmitting`, `showAdvanced` | Form interaction state |
| Mode | `mode`, `contactId` | Create vs. edit mode |

**Actions:**

- Form initialization and reset
- Field-level updates with automatic error clearing
- Email management (add, remove, update, set primary)
- Phone management (add, remove, update, set primary)
- Form validation with email and phone format checks
- Workflow option updates

**Selectors**:

- `selectFormData` -- form data
- `selectValidationErrors` -- validation errors
- `selectIsValid` -- form validity
- `selectIsDirty` -- dirty state
- `selectIsSubmitting` -- submission state

### 7.2 React Context

#### ConfirmationModalContext (`src/renderer/src/contexts/ConfirmationModalContext.tsx`)

Provides confirmation modal functionality through React Context. Wraps the UIStore-based confirmation modal for components that prefer the Context API pattern.

### 7.3 State Architecture Summary

```
Global State (Zustand)
|
|-- UIStore
|   |-- Drawer state
|   |-- Sidebar panel states (4 panels)
|   |-- Global modals (add contact, confirmation)
|   |-- Global loading overlay
|
|-- ContactFormStore
|   |-- Form data (contact fields)
|   |-- Workflow options
|   |-- Validation state
|   |-- Form UI state
|
Context API
|
|-- ConfirmationModalContext
|   |-- Wraps UIStore confirmation modal
|
Component-Local State
|
|-- Feature hooks (co-located with components)
|-- React useState/useReducer within components
```

---

## 8. Component Patterns and Conventions

### 8.1 File Organization

PersonalFlow follows a **feature-first** directory structure with co-located hooks, types, and utilities:

```
FeatureName/
  FeatureName.tsx          # Main component (or index.tsx)
  index.ts                 # Barrel exports
  types.ts                 # Feature-specific types
  components/              # Sub-components
    SubComponent.tsx
    index.ts
  hooks/                   # Feature-specific hooks
    useFeatureHook.ts
    index.ts
  utils/                   # Feature utilities
    helpers.ts
  __tests__/               # Co-located tests
    FeatureName.test.tsx
  __stories__/             # Co-located stories
    FeatureName.stories.tsx
```

### 8.2 Component Naming Conventions

- **Components**: PascalCase filenames matching the exported component name (`ContactModal.tsx` exports `ContactModal`)
- **Hooks**: `use` prefix with camelCase (`useContactTableActions.ts`)
- **Types**: Co-located `types.ts` files within feature directories
- **Barrel exports**: `index.ts` or `index.tsx` files for clean imports
- **Stories**: `ComponentName.stories.tsx` inside `__stories__/` directories
- **Tests**: `ComponentName.test.tsx` inside `__tests__/` directories

### 8.3 Component Patterns

**Virtualized tables**: Both `ContactTable` and `CompaniesTable` follow the same virtualized table pattern using `VirtualizedDataTable` as the base, with feature-specific row renderers and action handlers.

**Multi-step wizards**: The `ContactModal` and `BulkImport` wizards use a step-based pattern where each step maintains local state, flushes data through `onNext(stepData)`, and the parent modal collects and merges step data.

**Sidebar panels**: Enhancement, AI assistant, and detail sidebars are managed through `UIStore` toggle actions and rendered via portal or conditional rendering patterns.

**Error boundaries**: A hierarchical error boundary system provides recovery at three levels: route-level (`RouteErrorBoundary`), component-level (`ComponentErrorBoundary`), and async/Suspense-level (`AsyncErrorBoundary`).

**Facade wrappers**: Root-level files like `CompanyAutocomplete.tsx` and `CompanyInsightsPanel.tsx` serve as thin wrappers that re-export the feature directory implementation, providing backward compatibility for imports.

### 8.4 Naming Convention Boundary

As documented in the project architecture:

- **Frontend (React components, hooks, stores)**: `camelCase` for all properties and variables
- **Backend (services, database, IPC)**: `snake_case` for all properties and variables
- **Transformer layer**: Converts between the two at the IPC boundary

### 8.5 Import Patterns

```typescript
// Feature components - import from barrel
import { ContactModal } from '../components/ContactModal';
import { VirtualizedContactTable } from '../components/ContactTable';

// UI library - import from ui barrel
import { Button, Card, Input } from '../ui/shadcn';
import { Alert, Tabs, Tooltip } from '../ui';

// Hooks - import from hooks barrel
import { useContactOperations } from '../hooks/domain';
import { useDebounce, useAsync } from '../hooks/ui';
import { useTheme, useSettings } from '../hooks/app';

// Stores - direct import
import { useUIStore, selectDrawer } from '../stores/uiStore';
import { useContactFormStore, selectFormData } from '../stores/contactFormStore';
```

### 8.6 Storybook Coverage

The project maintains Storybook stories for:

- All shadcn/ui primitives and enhanced UI components (8 story files)
- Key feature components: ContactTable, CompaniesTable, ContactIntelligence, SidePanel, Sidebar
- Design system building blocks: PageHeader, StatCard, TableCard
- Settings panel: GeneralSettingsPanel
- Documentation pages: Navigation, Panels, Tables, UI patterns

### 8.7 Technology Dependencies

| Technology | Version | Usage |
| ---------- | ------- | ----- |
| React | 19.x | UI framework |
| TypeScript | 5.x | Type safety |
| Tailwind CSS | 4.x | Utility-first styling |
| Radix UI | Latest | Accessible primitives |
| shadcn/ui | Latest | Component library base |
| Zustand | Latest | Global state management |
| React Router | 6.x | Client-side routing |
| TanStack Table | Latest | Table state management |
| @xyflow/react | Latest | Graph visualization |
| Tiptap | Latest | Rich text editing |
| React Hook Form | Latest | Form management |
| Storybook | Latest | Component development and documentation |
