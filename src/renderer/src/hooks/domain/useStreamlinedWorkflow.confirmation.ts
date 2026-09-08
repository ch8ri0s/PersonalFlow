// SPDX-License-Identifier: EUPL-1.2
/**
 * Routes a create-contact result onto confirmation / merge / company dialogs.
 */
import type { WorkflowOptions } from '../../types/streamlinedContact';
import type { CompanyExtractionData } from './useStreamlinedWorkflow.types';

export interface CreateConfirmationRoute {
  showCompanyDialog: boolean;
  companyExtraction: CompanyExtractionData | null;
  showMergeDialog: boolean;
  selectedDuplicate: { confidence: number } | null;
  showConfirmation: boolean;
  startTimer: boolean;
}

export type CreateConfirmationPayload = {
  companyExtraction?: CompanyExtractionData;
  duplicates?: Array<{ confidence: number }>;
};

export function routeCreateConfirmation(
  confirmationData: CreateConfirmationPayload | null | undefined,
  workflowOptions: WorkflowOptions
): CreateConfirmationRoute {
  const empty: CreateConfirmationRoute = {
    showCompanyDialog: false,
    companyExtraction: null,
    showMergeDialog: false,
    selectedDuplicate: null,
    showConfirmation: false,
    startTimer: false,
  };
  if (!confirmationData) return empty;

  if (confirmationData.companyExtraction?.extractedCompanies?.length) {
    return {
      ...empty,
      showCompanyDialog: true,
      companyExtraction: confirmationData.companyExtraction,
    };
  }

  if (confirmationData.duplicates?.length) {
    const duplicates = confirmationData.duplicates;
    const best = duplicates.reduce(
      (top, current) => (current.confidence > top.confidence ? current : top),
      duplicates[0]
    );
    return { ...empty, showMergeDialog: true, selectedDuplicate: best };
  }

  return {
    ...empty,
    showConfirmation: true,
    startTimer: Boolean(workflowOptions.backgroundMode),
  };
}
