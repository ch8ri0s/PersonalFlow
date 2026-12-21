// SPDX-License-Identifier: EUPL-1.2
/**
 * Optional company reassignment after a streamlined contact update.
 */
import { contactClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import type { StreamlinedContactData } from '../../types/streamlinedContact';
import { companyChangedOnUpdate } from './useStreamlinedWorkflow.transforms';

export async function changeCompanyIfNeeded(
  contactId: string,
  formData: StreamlinedContactData,
  originalData?: Partial<StreamlinedContactData>
): Promise<void> {
  if (!companyChangedOnUpdate(formData, originalData)) return;
  if (!formData.companyName?.trim()) return;

  try {
    await contactClient.changeCompany({
      contactId,
      companyId: formData.companyId || undefined,
      companyName: formData.companyId ? undefined : formData.companyName,
    });
  } catch (companyError: unknown) {
    logger.error('useStreamlinedWorkflow: Company change failed', {
      contactId,
      error:
        companyError instanceof Error ? companyError.message : companyError,
    });
  }
}
