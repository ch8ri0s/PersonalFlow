// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared skip-duplicate create path for confirmation / merge / skip.
 */
import { logger } from '../../utils/logger';
import type { UnifiedQuery } from '../../../../types/ipc';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../types/streamlinedContact';
import { toBackendStreamlinedData } from './useStreamlinedWorkflow.transforms';

type Mutate = (
  query: UnifiedQuery
) => Promise<{ contactId?: string } | null | undefined>;

export async function createContactSkippingDuplicates(options: {
  mutate: Mutate;
  formData: StreamlinedContactData;
  workflowOptions: WorkflowOptions;
  successLog: string;
  failMessage: string;
}): Promise<{ contactId?: string }> {
  const result = await options.mutate({
    entityType: 'contact',
    operation: 'create',
    data: {
      streamlinedData: toBackendStreamlinedData(options.formData),
      workflowOptions: {
        ...options.workflowOptions,
        skipDuplicateCheck: true,
      },
    },
  });

  if (!result) {
    throw new Error(options.failMessage);
  }

  logger.info(options.successLog, { contactId: result.contactId });
  return result;
}
