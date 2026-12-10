// SPDX-License-Identifier: EUPL-1.2
/**
 * duplicate:* — `duplicateDirectClient` (duplicateConfig: snake-cases
 * outgoing keys) and `duplicatePinClient` (no transform) over
 * window.kg.duplicate.
 */
import {
  duplicateDirectClient,
  duplicatePinClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, type ContractCase } from '../contract';
import { id, text } from '../sentinels';

export function duplicateCases(): ContractCase[] {
  return [
    viaClient(
      {
        channel: 'duplicate:cancel-scan',
        site: 'duplicateDirectClient.cancelScan',
        source:
          'src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection.ts:158',
      },
      duplicateDirectClient.cancelScan
    ),
    viaClient(
      {
        channel: 'duplicate:create-batch',
        site: 'duplicateDirectClient.createBatch',
        source: 'src/renderer/src/hooks/domain/useDuplicateDetection.ts:281',
      },
      duplicateDirectClient.createBatch,
      { groupIds: [id(), id()], batchName: text('batch') }
    ),
    viaClient(
      {
        channel: 'duplicate:dismiss',
        site: 'duplicateDirectClient.dismiss',
        source:
          'src/renderer/src/components/DuplicateManagement/ManualMergeDialog.tsx:165',
      },
      duplicateDirectClient.dismiss,
      id()
    ),
    viaClient(
      {
        channel: 'duplicate:find-all',
        site: 'duplicateDirectClient.findAll',
        source:
          'src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection.ts:79',
      },
      duplicateDirectClient.findAll,
      { entityType: 'Company', similarityThreshold: 0.6 }
    ),
    viaClient(
      {
        channel: 'duplicate:find-for-entity',
        site: 'duplicateDirectClient.findForEntity',
        source: 'src/renderer/src/hooks/domain/useDuplicateDetection.ts:148',
      },
      duplicateDirectClient.findForEntity,
      id(),
      { similarityThreshold: 0.7 }
    ),
    viaClient(
      {
        channel: 'duplicate:get-batch-queue',
        site: 'duplicateDirectClient.getBatchQueue',
        source: 'src/renderer/src/hooks/domain/useDuplicateDetection.ts:341',
      },
      duplicateDirectClient.getBatchQueue,
      id()
    ),
    viaClient(
      {
        channel: 'duplicate:get-group',
        site: 'duplicateDirectClient.getGroup',
        source: 'src/renderer/src/hooks/domain/useDuplicateDetection.ts:244',
      },
      duplicateDirectClient.getGroup,
      id()
    ),
    viaClient(
      {
        channel: 'duplicate:get-groups',
        site: 'duplicateDirectClient.getGroups',
        source:
          'src/renderer/src/hooks/domain/useCompanyIntelligence.duplicateScan.ts:31',
      },
      duplicateDirectClient.getGroups,
      {
        filters: { entity_type: 'Company', status: 'pending', batch_id: id() },
        pagination: { limit: 50, offset: 0 },
        include_members: true,
      }
    ),
    viaClient(
      {
        channel: 'duplicate:mark-reviewed',
        site: 'duplicateDirectClient.markReviewed',
        source:
          'src/renderer/src/components/DuplicateManagement/ManualMergeDialog.tsx:124',
      },
      duplicateDirectClient.markReviewed,
      id(),
      'merge'
    ),
    viaClient(
      {
        channel: 'duplicate:run-historical-sweep',
        site: 'duplicateDirectClient.runHistoricalSweep',
        source: 'src/renderer/src/pages/duplicates/useHistoricalSweep.ts:51',
      },
      duplicateDirectClient.runHistoricalSweep
    ),
    viaClient(
      {
        channel: 'duplicate:pin-field',
        site: 'duplicatePinClient.pinField',
        source:
          'src/renderer/src/components/DuplicateManagement/hooks/useMergeReviewState.ts:155',
      },
      duplicatePinClient.pinField,
      { entityId: id(), field: 'job_title', value: text('pinned') }
    ),
    viaClient(
      {
        channel: 'duplicate:create-manual-group',
        site: 'duplicateDirectClient.createManualGroup',
        source:
          'src/renderer/src/components/DuplicateManagement/ManualMergeDialog.tsx:71',
      },
      duplicateDirectClient.createManualGroup,
      { entityIds: [id(), id()], entityType: 'Company' }
    ),
  ];
}
