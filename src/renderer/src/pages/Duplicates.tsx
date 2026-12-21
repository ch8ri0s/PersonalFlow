// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DuplicateListView,
  SideBySideComparisonView,
  MergeReviewPanel,
  MergeHistoryView,
  UndoConfirmationDialog,
  NWayMergeView,
} from '../components/DuplicateManagement';
import type { DuplicateGroup } from '../../../contracts/dedup/duplicate-detection.contract';
import type { MergeHistory as MergeHistoryType } from '../../../contracts/dedup/merge-operations.contract';
import type {
  FieldSelections,
  RelationshipHandling,
} from '../../../contracts/dedup/merge-operations.contract';
import {
  useDuplicateDetection,
  useMergeOperations,
  useTranslation,
} from '../hooks';
import { logger } from '../utils/logger';
import type { DuplicateListFilterState } from '../components/DuplicateManagement/hooks/useDuplicateListState';
import { useMergeNotifications } from '../components/DuplicateManagement/useMergeNotifications';
import { useMergeUndo } from '../hooks/mergeOperations/useMergeUndo';
import { useHistoricalSweep } from './duplicates/useHistoricalSweep';
import { useNotifyDuplicateQueueOnRefresh } from '../hooks/domain/useNotifyDuplicateQueueOnRefresh';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui';
import { Users, History } from 'lucide-react';

/** Context for merge operation handlers */
interface MergeContext {
  selectedGroup: DuplicateGroup | null;
  executeMerge: ReturnType<typeof useMergeOperations>['executeMerge'];
  markReviewed: ReturnType<typeof useDuplicateDetection>['markReviewed'];
  notifications: ReturnType<typeof useMergeNotifications>;
  mergeError: string | null;
  setSelectedGroup: (g: DuplicateGroup | null) => void;
  setRefreshKey: React.Dispatch<React.SetStateAction<number>>;
}

/** Handle successful merge result */
async function handleMergeSuccess(
  ctx: MergeContext,
  duplicateEntityIds: string[],
  mergeHistoryId: string
): Promise<void> {
  await ctx.markReviewed(
    ctx.selectedGroup!.id,
    'merge',
    `Merged entities: ${duplicateEntityIds.join(', ')}`
  );
  ctx.notifications.dismissNotification('merge-loading');
  ctx.notifications.showMergeSuccess({
    mergedCount: duplicateEntityIds.length + 1,
    canUndo: true,
    mergeHistoryId,
    onUndone: () => ctx.setRefreshKey((prev) => prev + 1),
  });
  ctx.setSelectedGroup(null);
  ctx.setRefreshKey((prev) => prev + 1);
}

/** Handle merge failure */
function handleMergeFailure(ctx: MergeContext, errorMessage?: string): void {
  ctx.notifications.dismissNotification('merge-loading');
  ctx.notifications.showMergeError({
    operation: 'merge',
    errorMessage: errorMessage || ctx.mergeError || 'Failed to merge records',
  });
}

type TabValue = 'duplicates' | 'history';

/** Duplicates page - Duplicate detection and management with merge history */
const Duplicates: React.FC = () => {
  const { tDuplicates } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as TabValue) || 'duplicates';

  const [activeTab, setActiveTab] = useState<TabValue>(initialTab);
  const [selectedGroup, setSelectedGroup] = useState<DuplicateGroup | null>(
    null
  );
  const [refreshKey, setRefreshKey] = useState(0);
  // Every post-resolution refresh bumps refreshKey; tell the rail badge too
  // (DW-344).
  useNotifyDuplicateQueueOnRefresh(refreshKey);
  // The list unmounts while a group is open and remounts after each action;
  // its filters and page live here so a review session keeps its place.
  const listFiltersRef = useRef<DuplicateListFilterState | undefined>(
    undefined
  );
  const rememberListFilters = useCallback(
    (filters: DuplicateListFilterState) => {
      listFiltersRef.current = filters;
    },
    []
  );
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  // Merge history state
  const [selectedMerge, setSelectedMerge] = useState<MergeHistoryType | null>(
    null
  );
  const [showUndoDialog, setShowUndoDialog] = useState(false);
  const [modifiedFields, setModifiedFields] = useState<string[] | undefined>();
  const [hasModifications, setHasModifications] = useState(false);

  const { dismiss, markReviewed } = useDuplicateDetection();
  const {
    executeMerge,
    undoMerge,
    validationResult,
    isLoading: isMerging,
  } = useMergeOperations();
  const { canUndoMerge } = useMergeUndo();
  const notifications = useMergeNotifications();
  const mergeError = validationResult?.errors?.[0] || null;

  // Check for post-merge modifications when dialog opens
  useEffect(() => {
    if (showUndoDialog && selectedMerge) {
      canUndoMerge(selectedMerge.id)
        .then((result) => {
          if (result) {
            setHasModifications(result.has_modifications || false);
            setModifiedFields(result.modified_fields);
          }
        })
        .catch((err) => {
          logger.error(
            'Failed to check undo status:',
            err instanceof Error ? { message: err.message } : { error: err }
          );
        });
    } else {
      setHasModifications(false);
      setModifiedFields(undefined);
    }
  }, [showUndoDialog, selectedMerge, canUndoMerge]);

  const handleTabChange = useCallback(
    (value: string) => {
      const tab = value as TabValue;
      setActiveTab(tab);
      setSearchParams({ tab });
    },
    [setSearchParams]
  );

  const handleSelectGroup = useCallback(
    (group: DuplicateGroup) => setSelectedGroup(group),
    []
  );
  const handleBack = useCallback(() => setSelectedGroup(null), []);

  const handleDismiss = useCallback(async () => {
    if (!selectedGroup) return;
    try {
      await dismiss(selectedGroup.id, 'User marked as not duplicates');
      notifications.showDismissSuccess();
      setSelectedGroup(null);
      setRefreshKey((prev) => prev + 1);
    } catch {
      notifications.showDismissError();
    }
  }, [selectedGroup, dismiss, notifications]);

  // Story 52.7 / PERF-02: user-invoked (and cancellable) historical sweep.
  const refreshList = useCallback(() => setRefreshKey((prev) => prev + 1), []);
  const {
    isSweeping,
    runSweep: handleRunSweep,
    cancelSweep: handleCancelSweep,
  } = useHistoricalSweep({ notifications, tDuplicates, onSwept: refreshList });

  const handleMerge = useCallback(
    async (
      primaryEntityId: string,
      duplicateEntityIds: string[],
      fieldSelections: FieldSelections,
      relationshipHandling: RelationshipHandling
    ) => {
      if (!selectedGroup) return;
      const ctx: MergeContext = {
        selectedGroup,
        executeMerge,
        markReviewed,
        notifications,
        mergeError,
        setSelectedGroup,
        setRefreshKey,
      };
      notifications.showMergeLoading('Merging records...');
      try {
        const result = await executeMerge({
          primaryEntityId,
          duplicateEntityIds,
          fieldSelections,
          relationshipHandling,
          createSnapshot: true,
        });
        if (result) {
          await handleMergeSuccess(
            ctx,
            duplicateEntityIds,
            result.merge_history_id
          );
          // Also refresh history tab
          setHistoryRefreshKey((prev) => prev + 1);
        } else handleMergeFailure(ctx);
      } catch (err) {
        handleMergeFailure(
          ctx,
          err instanceof Error ? err.message : 'Unknown error'
        );
      }
    },
    [selectedGroup, executeMerge, markReviewed, notifications, mergeError]
  );

  // Merge history handlers
  const handleUndoRequest = useCallback((merge: MergeHistoryType) => {
    setSelectedMerge(merge);
    setShowUndoDialog(true);
  }, []);

  const handleSelectMerge = useCallback((merge: MergeHistoryType) => {
    setSelectedMerge(merge);
    if (!merge.is_undone) {
      setShowUndoDialog(true);
    }
  }, []);

  const handleConfirmUndo = useCallback(
    async (mergeId: string, _reason?: string) => {
      try {
        const result = await undoMerge(mergeId);

        if (result) {
          notifications.showUndoSuccess({
            restoredCount: result.restored_entities?.length || 0,
          });
          setShowUndoDialog(false);
          setSelectedMerge(null);
          // Trigger both lists refresh
          setRefreshKey((prev) => prev + 1);
          setHistoryRefreshKey((prev) => prev + 1);
        } else {
          notifications.showMergeError({
            operation: 'undo',
            errorMessage: 'Failed to undo merge',
          });
        }
      } catch (err) {
        notifications.showMergeError({
          operation: 'undo',
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    },
    [undoMerge, notifications]
  );

  const handleCancelUndo = useCallback(() => {
    setShowUndoDialog(false);
    setSelectedMerge(null);
  }, []);

  // Handle successful N-way merge
  const handleNWayMergeComplete = useCallback(
    async (mergedEntityId: string) => {
      // Resolve the group like the two-record merge does
      // (handleMergeSuccess); otherwise it stays `pending` with its merged
      // members gone.
      if (selectedGroup) {
        await markReviewed(
          selectedGroup.id,
          'merge',
          `N-way merge into ${mergedEntityId}`
        );
      }
      notifications.showMergeSuccess({
        mergedCount: selectedGroup?.members?.length || 2,
        canUndo: true,
        mergeHistoryId: mergedEntityId,
      });
      setSelectedGroup(null);
      setRefreshKey((prev) => prev + 1);
      setHistoryRefreshKey((prev) => prev + 1);
    },
    [selectedGroup, markReviewed, notifications]
  );

  // If a group is selected, show comparison view
  // Use N-Way merge view for groups with 3+ entities
  if (selectedGroup) {
    const memberCount = selectedGroup.members?.length || 0;
    const useNWayMerge = memberCount >= 3;

    if (useNWayMerge) {
      return (
        <div
          className="p-6 max-w-7xl mx-auto"
          data-testid="duplicates-page-container"
        >
          <NWayMergeView
            duplicateGroupId={selectedGroup.id}
            onBack={handleBack}
            onMergeComplete={handleNWayMergeComplete}
          />
        </div>
      );
    }

    return (
      <div
        className="p-6 max-w-7xl mx-auto"
        data-testid="duplicates-page-container"
      >
        {/* Story 52.6: the explainable "why flagged" + star-pick review panel.
            Mounted above the classic side-by-side view so it is reachable
            (previously it was unreferenced). Self-contained: its own confirm
            merges + pins and its own dismiss writes keep_separate, so on
            success we just clear the selection and refresh the list. */}
        <div className="mb-6">
          <MergeReviewPanel
            group={selectedGroup}
            onConfirmed={() => {
              setSelectedGroup(null);
              setRefreshKey((prev) => prev + 1);
            }}
            onDismissed={() => {
              setSelectedGroup(null);
              setRefreshKey((prev) => prev + 1);
            }}
          />
        </div>
        <SideBySideComparisonView
          group={selectedGroup}
          onBack={handleBack}
          onDismiss={handleDismiss}
          onMerge={handleMerge}
          isMerging={isMerging}
          validationErrors={validationResult?.errors}
          validationWarnings={validationResult?.warnings}
        />
      </div>
    );
  }

  return (
    <div
      className="p-6 max-w-7xl mx-auto"
      data-testid="duplicates-page-container"
    >
      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="w-full"
      >
        <TabsList className="grid w-full max-w-md grid-cols-2 mb-6">
          <TabsTrigger
            value="duplicates"
            className="flex items-center gap-2"
            data-testid="duplicates-tab"
          >
            <Users className="h-4 w-4" />
            {tDuplicates('tabs.duplicates')}
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="flex items-center gap-2"
            data-testid="history-tab"
          >
            <History className="h-4 w-4" />
            {tDuplicates('tabs.mergeHistory')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="duplicates" data-testid="duplicates-tab-content">
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border p-3">
            <p className="text-sm text-muted-foreground">
              {tDuplicates('historicalSweep.description')}
            </p>
            <button
              type="button"
              onClick={handleRunSweep}
              disabled={isSweeping}
              className="inline-flex shrink-0 items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
              data-testid="run-historical-sweep-button"
              aria-busy={isSweeping}
            >
              {isSweeping
                ? tDuplicates('historicalSweep.running')
                : tDuplicates('historicalSweep.run')}
            </button>
            {isSweeping && (
              <button
                type="button"
                onClick={handleCancelSweep}
                className="inline-flex shrink-0 items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                data-testid="cancel-historical-sweep-button"
              >
                {tDuplicates('historicalSweep.cancel')}
              </button>
            )}
          </div>
          <DuplicateListView
            key={refreshKey}
            onSelectGroup={handleSelectGroup}
            initialFilters={listFiltersRef.current}
            onFiltersChange={rememberListFilters}
          />
        </TabsContent>

        <TabsContent value="history" data-testid="history-tab-content">
          <MergeHistoryView
            key={historyRefreshKey}
            onUndoRequest={handleUndoRequest}
            onSelectMerge={handleSelectMerge}
          />
        </TabsContent>
      </Tabs>

      <UndoConfirmationDialog
        open={showUndoDialog}
        merge={selectedMerge}
        isUndoing={isMerging}
        hasModifications={hasModifications}
        modifiedFields={modifiedFields}
        onConfirm={handleConfirmUndo}
        onCancel={handleCancelUndo}
      />
    </div>
  );
};

export default Duplicates;
