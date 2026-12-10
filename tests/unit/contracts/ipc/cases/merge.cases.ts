// SPDX-License-Identifier: EUPL-1.2
/** merge:* — `mergeDirectClient` (snake-casing direct client over window.kg.merge). */
import { mergeDirectClient } from '../../../../../src/renderer/src/ipc/clients';
import type { ContractCase } from '../contract';
import { id, text } from '../sentinels';

// last_name is required by MergeFieldSelectionService (business rule, not a
// contract question); the UI blocks execute until one is picked.
const nwaySelections = () => ({
  first_name: id(),
  last_name: id(),
  company_id: id(),
  selected_email_ids: [id()],
  selected_phone_ids: [id()],
  selected_meeting_ids: [],
});

const twoRecord = () => {
  const args = {
    primaryEntityId: id(),
    duplicateEntityIds: [id()],
    fieldSelections: { first_name: id() },
    createSnapshot: true,
  };
  return args;
};

// Every caller passes createSnapshot: true, and the merge path snapshots
// unconditionally (EntityMergeService.mergeEntities → createMergeSnapshots),
// so the preload drops the flag on purpose.
const SNAPSHOT_IMPLIED = {
  'key:createSnapshot':
    'every merge snapshots unconditionally (EntityMergeService.mergeEntities calls createMergeSnapshots); the flag has no wire meaning',
};

export function mergeCases(): ContractCase[] {
  const execute = twoRecord();
  const preview = twoRecord();
  const validate = twoRecord();
  const history = { entityId: id(), limit: 50, offset: 0 };
  const snapshot = { entityId: id(), metadata: { reason: text('reason') } };
  const undoId = id();
  const canUndoId = id();
  const snapshotsFor = id();
  const restoreId = id();
  const candidatesFor = id();
  const nway = {
    duplicateGroupId: id(),
    representativeEntityId: id(),
    duplicateEntityIds: [id(), id()],
    fieldSelections: nwaySelections(),
  };
  const previewSel = {
    duplicateGroupId: id(),
    fieldSelections: nwaySelections(),
  };

  return [
    {
      channel: 'merge:execute',
      label: 'two-record merge (PR #1169)',
      site: 'mergeDirectClient.execute',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeExecution.ts:27',
      args: [execute],
      untraced: SNAPSHOT_IMPLIED,
      call: () => mergeDirectClient.execute(execute),
    },
    {
      channel: 'merge:preview',
      site: 'mergeDirectClient.preview',
      source: 'src/renderer/src/hooks/mergeOperations/useMergePreview.ts:39',
      args: [preview],
      untraced: SNAPSHOT_IMPLIED,
      call: () => mergeDirectClient.preview(preview),
    },
    {
      channel: 'merge:validate',
      site: 'mergeDirectClient.validate',
      source: 'src/renderer/src/hooks/mergeOperations/useMergePreview.ts:83',
      args: [validate],
      untraced: SNAPSHOT_IMPLIED,
      call: () => mergeDirectClient.validate(validate),
    },
    {
      channel: 'merge:get-history',
      site: 'mergeDirectClient.getHistory',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeHistory.ts:38',
      args: [history],
      call: () => mergeDirectClient.getHistory(history),
    },
    {
      channel: 'merge:get-recent',
      site: 'mergeDirectClient.getRecent',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeHistory.ts:79',
      call: () => mergeDirectClient.getRecent(10),
    },
    {
      channel: 'merge:create-snapshot',
      site: 'mergeDirectClient.createSnapshot',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeSnapshots.ts:31',
      args: [snapshot],
      reproduces:
        'strips payload keys (value never reaches the handler): metadata',
      knownMismatch:
        'preload sends `metadata`, schema knows only `reason` (stripped); the handler is an unimplemented stub that always fails and no screen calls it — dead, propose delete',
      call: () => mergeDirectClient.createSnapshot(snapshot),
    },
    {
      channel: 'merge:get-snapshots',
      site: 'mergeDirectClient.getSnapshots',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeSnapshots.ts:65',
      args: [snapshotsFor],
      call: () => mergeDirectClient.getSnapshots(snapshotsFor),
    },
    {
      channel: 'merge:restore-from-snapshot',
      site: 'mergeDirectClient.restoreFromSnapshot',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeSnapshots.ts:100',
      args: [restoreId],
      call: () => mergeDirectClient.restoreFromSnapshot(restoreId),
    },
    {
      channel: 'merge:undo',
      site: 'mergeDirectClient.undo',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeUndo.ts:26',
      args: [undoId],
      call: () => mergeDirectClient.undo(undoId),
    },
    {
      channel: 'merge:can-undo',
      site: 'mergeDirectClient.canUndo',
      source: 'src/renderer/src/hooks/mergeOperations/useMergeUndo.ts:66',
      args: [canUndoId],
      call: () => mergeDirectClient.canUndo(canUndoId),
    },
    {
      channel: 'merge:get-candidates',
      site: 'mergeDirectClient.getCandidates',
      source:
        'src/renderer/src/components/DuplicateManagement/hooks/useMergeFieldSelection.ts:122',
      args: [candidatesFor],
      call: () => mergeDirectClient.getCandidates(candidatesFor),
    },
    {
      channel: 'merge:execute-with-selections',
      label: 'N-way merge',
      site: 'mergeDirectClient.executeWithSelections',
      source:
        'src/renderer/src/components/DuplicateManagement/NWayMergeView.tsx:94',
      args: [nway],
      call: () => mergeDirectClient.executeWithSelections(nway),
      // EntityMergeService.mergeWithFieldSelections's real answer: safeExecute
      // wraps the transaction's return value in a ServiceResult.
      serviceReturns: {
        path: 'duplicatesFacade.merge.mergeWithFieldSelections',
        value: {
          success: true,
          data: {
            success: true,
            merged_entity_id: 'nway-survivor-id',
            merge_history_id: 'nway-history-id',
            deleted_entity_count: 2,
            deleted_relation_count: 0,
          },
        },
      },
      // NWayMergeView.tsx:103-116 — `response.success ? response.data` and
      // then both ids; a miss shows "Failed to load merge candidates" (#1169).
      rendererReads: (result) => {
        const r = result as {
          success?: boolean;
          data?: { merged_entity_id?: string; merge_history_id?: string };
        };
        const merged = r?.success ? r.data : undefined;
        const problems: string[] = [];
        if (merged?.merged_entity_id !== 'nway-survivor-id')
          problems.push('NWayMergeView reads no data.merged_entity_id');
        if (merged?.merge_history_id !== 'nway-history-id')
          problems.push('NWayMergeView reads no data.merge_history_id');
        return problems;
      },
    },
    {
      channel: 'merge:preview-with-selections',
      site: 'mergeDirectClient.previewWithSelections',
      source:
        'src/renderer/src/components/DuplicateManagement/hooks/useMergeFieldSelection.ts:183',
      args: [previewSel],
      call: () => mergeDirectClient.previewWithSelections(previewSel),
    },
  ];
}
