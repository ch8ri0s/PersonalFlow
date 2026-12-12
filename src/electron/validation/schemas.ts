// SPDX-License-Identifier: EUPL-1.2
/**
 * Zod Validation Schemas for IPC Handlers
 * Provides type-safe validation for all handler inputs.
 *
 * This file is a thin barrel that assembles domain-specific schema modules
 * into the unified `schemas` namespace consumed by all IPC handler files.
 */
import { z } from 'zod';

export {
  uuidSchema,
  safeFilePathSchema,
  emailSchema,
  dateSchema,
  entityTypeSchema,
} from './commonSchemas';
export {
  validateUpdateDataByType,
  entityCreateSchema,
  entityGetSchema,
  entityUpdateSchema,
  entityDeleteSchema,
  entityGetCascadeImpactSchema,
  entityRestoreSchema,
  entityBatchGetSchema,
  entityQuerySchema,
  entityNavigationSchema,
  entitySchemas,
} from './entitySchemas';
export {
  relationTypeSchema,
  relationCreateSchema,
  relationTraverseSchema,
  relationBatchGetSchema,
  relationQuerySchema,
  relationGraphEdgesSchema,
  relationSchemas,
} from './relationSchemas';
export {
  searchSemanticSchema,
  searchFullTextSchema,
  searchFindPathSchema,
  searchFindAllPathsSchema,
  searchGetConnectionDegreesSchema,
  searchGetConnectionsByDegreeSchema,
  searchSchemas,
} from './searchSchemas';
export {
  workflowCreateContactSchema,
  workflowUpdateContactSchema,
  workflowMergeEntitiesSchema,
  workflowCheckDuplicatesSchema,
  videoPlatformSchema,
  workflowStreamlinedCreateSchema,
  workflowAddNoteSchema,
  workflowGetNotesSchema,
  workflowDeleteNoteSchema,
  workflowUpdateNoteSchema,
  workflowPropagateRenameSchema,
  workflowBulkDeleteSchema,
  workflowBulkUpdateTagsSchema,
  workflowBulkExportSchema,
  workflowBulkRestoreSchema,
  workflowValidateContactSchema,
  workflowSchemas,
} from './workflowSchemas';
export {
  systemOperationSchema,
  entityGetByTypeSchema,
  systemOpenExternalSchema,
  dataSourceScanStartSchema,
  dataSourceScanCancelSchema,
  dataSourceScanProgressSchema,
  dataSourceScanStatusSchema,
  dataSourceRefreshSchema,
  dataSourceDisconnectSchema,
  systemSchemas,
  dataSourceSchemas,
} from './systemSchemas';
export {
  settingsGetSchema,
  settingsGetAllSchema,
  settingsUpdateSchema,
  settingsListAssistantsSchema,
  settingsGetHiddenSourcesSchema,
  settingsSchemas,
} from './settingsSchemas';
export {
  userCreateSchema,
  userAuthenticateSchema,
  userGetCurrentSchema,
  userUpdateSchema,
  userGetPreferencesSchema,
  userSetPreferenceSchema,
  userUpdatePreferencesSchema,
  userGetOnboardingSchema,
  userUpdateOnboardingSchema,
  userSchemas,
} from './userSchemas';
export {
  intelligenceGenerateTextSchema,
  intelligenceGapAnalysisSchema,
  intelligenceAnalyzeDuplicatesSchema,
  intelligenceExtractionQueueStatusSchema,
  intelligenceExtractionEnqueueSchema,
  intelligenceExtractionCancelSchema,
  intelligenceExtractionResultSchema,
  intelligenceEmbeddingQueueStatusSchema,
  intelligenceEmbeddingEnqueueSchema,
  intelligenceEmbeddingCancelSchema,
  intelligenceEmbeddingResultSchema,
  intelligenceAIStatusSchema,
  intelligenceEmbeddingCoverageSchema,
  intelligenceEmbeddingBackfillSchema,
  intelligenceNLQuerySchema,
  aiGetLocalModelInfoSchema,
  aiCheckHardwareSchema,
  aiGetHardwareProfileSchema,
  aiResetHardwareProfileSchema,
  aiGetPendingHardwareRecommendationSchema,
  aiGetLocalAIStatusSchema,
  intelligenceSchemas,
  aiSchemas,
} from './intelligenceSchemas';
export {
  analyticsGetStatusSchema,
  analyticsPageSchema,
  analyticsTrackSchema,
  analyticsFlushSchema,
  linkedInGetStatusSchema,
  linkedInStartOAuthSchema,
  linkedInCallbackSchema,
  linkedInDisconnectSchema,
  linkedInGetUserProfileSchema,
  linkedInGetConnectionsSchema,
  linkedInRefreshConnectionSchema,
  linkedInGetApiPortSchema,
  linkedInHealthCheckSchema,
  linkedInGetExtensionPathSchema,
  linkedInOpenExtensionFolderSchema,
  linkedInGetCaptureDiagnosticsSchema,
  linkedInSearchWithManualSelectionSchema,
  linkedInDmaGetStatusSchema,
  linkedInDmaSetAttestationSchema,
  linkedInDmaStartOAuthSchema,
  linkedInDmaDisconnectSchema,
  linkedInTabAttachSchema,
  linkedInTabDetachSchema,
  linkedInTabDestroySchema,
  linkedInTabStatusSchema,
  linkedInTabSignOutSchema,
  linkedInTabResizeSchema,
  linkedInTabNavigateSearchSchema,
  gmailGetStatusSchema,
  gmailStartOAuthSchema,
  gmailCallbackSchema,
  gmailDisconnectSchema,
  gmailGetUserProfileSchema,
  gmailRefreshTokenSchema,
  gmailForceReloadCredentialsSchema,
  gmailSyncSchema,
  gmailGetContactSuggestionsSchema,
  gmailRejectSuggestionSchema,
  gmailScanStartSchema,
  gmailScanProgressSchema,
  gmailScanCancelSchema,
  gmailScanCreateSuggestionsSchema,
  gmailRefreshSchema,
  gmailScanLastTimestampSchema,
  gmailGetRecentEmailsSchema,
  gmailGetUpcomingEventsSchema,
  macContactsGetStatusSchema,
  macContactsGetPermissionStatusSchema,
  macContactsRequestPermissionSchema,
  macContactsImportSchema,
  macContactsSyncSchema,
  macContactsGetSyncStatesSchema,
  macContactsDeleteSyncStateSchema,
  macContactsResetAllImportsSchema,
  macContactsGetSyncHealthSchema,
  macContactsGetWriteBackStatusSchema,
  macContactsProcessWriteBackQueueSchema,
  macContactsRetryFailedWriteBacksSchema,
  macContactsRetryQuarantinedSchema,
  analyticsSchemas,
  linkedInSchemas,
  linkedInTabSchemas,
  gmailSchemas,
  macContactsSchemas,
} from './integrationSchemas';
export {
  suggestionTypeSchema,
  suggestionStatusSchema,
  suggestionListSchema,
  suggestionGetSchema,
  suggestionApproveSchema,
  suggestionDismissSchema,
  suggestionDeferSchema,
  suggestionBulkApproveSchema,
  suggestionBulkDismissSchema,
  suggestionCountsSchema,
  suggestionAuditHistorySchema,
  suggestionBlockedEmailsSchema,
  suggestionUnblockEmailSchema,
  suggestionSchemas,
} from './suggestionSchemas';
export {
  contactDetailGetSchema,
  contactBatchLastInteractionsSchema,
  contactTagsUpdateSchema,
  contactTagsGetAvailableSchema,
  contactUpdateEmploymentSchema,
  contactChangeCompanySchema,
  employmentGetHistorySchema,
  employmentGetCurrentSchema,
  employmentGetPastSchema,
  employmentGetCompanyEmployeesSchema,
  employmentCreateSchema,
  employmentUpdateSchema,
  employmentEndSchema,
  employmentSetAsCurrentSchema,
  employmentDeleteSchema,
  employmentGetStatsSchema,
  employmentSearchByJobTitleSchema,
  contactDetailSchemas,
  employmentSchemas,
} from './contactDetailSchemas';
export {
  interactionTypeSchema,
  interactionGetContactHistorySchema,
  interactionGetCompanyHistorySchema,
  interactionGetRecentSchema,
  interactionFindByContactSchema,
  interactionFindByCompanySchema,
  interactionFindByTypeSchema,
  interactionFindUpcomingSchema,
  interactionFindByDateRangeSchema,
  interactionSearchByContentSchema,
  interactionCreateSchema,
  interactionUpdateSchema,
  interactionDeleteSchema,
  interactionAddParticipantSchema,
  interactionRemoveParticipantSchema,
  interactionGetContactStatsSchema,
  interactionGetCompanyStatsSchema,
  interactionSchemas,
} from './interactionSchemas';
export {
  navigationTrackVisitSchema,
  navigationGetRecentSchema,
  navigationGetFrequentSchema,
  navigationClearHistorySchema,
  navigationRemoveEntrySchema,
  bookmarkSavePathSchema,
  bookmarkGetPathsSchema,
  bookmarkGetPathSchema,
  bookmarkDeletePathSchema,
  bookmarkValidatePathSchema,
  bookmarkUpdatePathSchema,
  navigationSchemas,
  bookmarkSchemas,
} from './navigationSchemas';
export {
  chatExtractSchema,
  chatConfirmSuggestionSchema,
  chatConfirmBatchSchema,
  chatEnrichSchema,
  chatConfirmEnrichmentSchema,
  chatSessionSaveMessageSchema,
  chatSessionLoadHistorySchema,
  chatQuerySchema,
  chatSchemas,
} from './chatSchemas';

export {
  updateCheckSchema,
  updateDownloadSchema,
  companySearchSchema,
  companyBulkEnrichmentSchema,
  companyGetContactsSchema,
  companyDeleteOrphansSchema,
  privacyGetConsentsSchema,
  privacyGrantConsentSchema,
  privacyRevokeConsentSchema,
  privacyGetAgentHostGrantSchema,
  privacyUpdateAgentHostGrantSchema,
  privacyDeclineConsentSchema,
  privacyGetConsentSchema,
  privacyGetConsentHistorySchema,
  privacyHasConsentSchema,
  privacyGetIntegrationManifestSchema,
  privacyGetAuditLogSchema,
  privacyExportAuditLogSchema,
  privacyGetTelemetryStatusSchema,
  privacySetTelemetryEnabledSchema,
  privacyGetTelemetryDataDescriptionSchema,
  privacyGetNetworkAllowlistSchema,
  privacyVerifyRequestSchema,
  bulkImportUploadCsvSchema,
  bulkImportGetPreviewSchema,
  bulkImportAutoDetectMappingsSchema,
  bulkImportConfigureMappingSchema,
  bulkImportValidateSchema,
  bulkImportGenerateErrorReportSchema,
  bulkImportExecuteSchema,
  bulkImportGetProgressSchema,
  bulkImportGetHistorySchema,
  bulkImportGetSessionSchema,
  bulkImportDetectDuplicatesSchema,
  bulkImportImportVCardSchema,
  exportToVCardSchema,
  exportToCsvSchema,
  exportGetFieldsSchema,
  networkGetStatusSchema,
  activityGetActiveSchema,
  activityGetRecentSchema,
  activityCancelSchema,
  activityRetrySchema,
  updateSchemas,
  companySchemas,
  privacySchemas,
  bulkImportSchemas,
  exportSchemas,
  networkSchemas,
  activitySchemas,
} from './featureSchemas';

import { entitySchemas } from './entitySchemas';
import { relationSchemas } from './relationSchemas';
import { searchSchemas } from './searchSchemas';
import { workflowSchemas } from './workflowSchemas';
import { systemSchemas, dataSourceSchemas } from './systemSchemas';
import { settingsSchemas } from './settingsSchemas';
import { userSchemas } from './userSchemas';
import { intelligenceSchemas, aiSchemas } from './intelligenceSchemas';
import {
  analyticsSchemas,
  linkedInSchemas,
  linkedInTabSchemas,
  gmailSchemas,
  macContactsSchemas,
  calendarSchemas,
} from './integrationSchemas';
import { suggestionSchemas } from './suggestionSchemas';
import {
  contactDetailSchemas,
  employmentSchemas,
} from './contactDetailSchemas';
import { interactionSchemas } from './interactionSchemas';
import { navigationSchemas, bookmarkSchemas } from './navigationSchemas';
import { extensionSchemas } from './extensionSchemas';
import {
  updateSchemas,
  companySchemas,
  privacySchemas,
  bulkImportSchemas,
  exportSchemas,
  networkSchemas,
  activitySchemas,
} from './featureSchemas';
import { chatSchemas } from './chatSchemas';

/**
 * Validate input against a Zod schema, throwing on failure.
 * Defined locally; not imported by any handler directly.
 */
export function validateInput<T>(schema: z.ZodSchema<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const errors = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join(', ');
    throw new Error(`Validation failed: ${errors}`);
  }
  return result.data;
}

// Export all schemas for use in handlers
export const schemas = {
  entity: entitySchemas,
  relation: relationSchemas,
  search: searchSchemas,
  workflow: workflowSchemas,
  settings: settingsSchemas,
  user: userSchemas,
  intelligence: intelligenceSchemas,
  analytics: analyticsSchemas,
  linkedIn: linkedInSchemas,
  linkedInTab: linkedInTabSchemas,
  gmail: gmailSchemas,
  macContacts: macContactsSchemas,
  calendar: calendarSchemas,
  ai: aiSchemas,
  suggestion: suggestionSchemas,
  system: systemSchemas,
  update: updateSchemas,
  company: companySchemas,
  contactDetail: contactDetailSchemas,
  employment: employmentSchemas,
  interaction: interactionSchemas,
  navigation: navigationSchemas,
  bookmark: bookmarkSchemas,
  dataSource: dataSourceSchemas,
  privacy: privacySchemas,
  bulkImport: bulkImportSchemas,
  export: exportSchemas,
  network: networkSchemas,
  activity: activitySchemas,
  chat: chatSchemas,
  extension: extensionSchemas,
};
