// SPDX-License-Identifier: EUPL-1.2
/**
 * N-Way Merge View Component
 *
 * Main view for merging N duplicate contacts with granular field selection.
 * Features:
 * - Single-selection for identity fields (first_name, last_name, company)
 * - Multi-selection for relation fields (emails, phones)
 * - Real-time preview of merged contact
 * - Validation before merge execution
 */
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../ui/shadcn/card';
import { Button } from '../../ui/shadcn/button';
import { Alert, AlertDescription, AlertTitle } from '../../ui/shadcn/alert';
import { Separator } from '../../ui/shadcn/separator';
import { Badge } from '../../ui/shadcn/badge';
import { ArrowLeft, AlertCircle, Loader2, Users, Merge } from 'lucide-react';
import { mergeDirectClient } from '../../ipc/clients';
import { useMergeFieldSelection } from './hooks/useMergeFieldSelection';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  FieldSelectionPanel,
  EmailPhoneSelector,
  MeetingSelector,
} from './components';
import { NWayMergePreview } from './NWayMergePreview';
import { useMergeNotifications } from '../../hooks/mergeOperations';

interface NWayMergeViewProps {
  duplicateGroupId: string;
  onBack?: () => void;
  onMergeComplete?: (mergedEntityId: string) => void | Promise<void>;
}

export const NWayMergeView: React.FC<NWayMergeViewProps> = ({
  duplicateGroupId,
  onBack,
  onMergeComplete,
}) => {
  const { t } = useTranslation();
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const { showMergeSuccess, showMergeError } = useMergeNotifications();

  const {
    isLoading,
    error,
    candidates,
    representativeEntityId,
    firstNameOptions,
    lastNameOptions,
    companyOptions,
    emailOptions,
    phoneOptions,
    meetingOptions,
    selections,
    preview,
    isPreviewLoading,
    validationErrors,
    isValid,
    selectFirstName,
    selectLastName,
    selectCompany,
    toggleEmail,
    togglePhone,
    toggleMeeting,
    selectAllEmails,
    selectNoEmails,
    selectAllPhones,
    selectNoPhones,
    selectAllMeetings,
    selectNoMeetings,
  } = useMergeFieldSelection({ duplicateGroupId });

  const handleMerge = useCallback(async () => {
    if (!isValid || !representativeEntityId) return;

    setIsMerging(true);
    setMergeError(null);

    try {
      const duplicateEntityIds = candidates
        .filter((c) => c.entity_id !== representativeEntityId)
        .map((c) => c.entity_id);

      const response = await mergeDirectClient.executeWithSelections({
        duplicateGroupId,
        representativeEntityId,
        duplicateEntityIds,
        fieldSelections: selections,
      });

      // The handler answers with a ServiceResult envelope: the merge outcome
      // is under `data`, not at the top level.
      const merged = response.success ? response.data : undefined;
      if (merged?.merged_entity_id && merged.merge_history_id) {
        // Show success notification with undo button
        // Note: onNavigate is for undo restore navigation (different from merge complete)
        showMergeSuccess({
          mergeResult: {
            merge_history_id: merged.merge_history_id,
            deleted_entity_count: merged.deleted_entity_count,
          },
          onUndoNavigate: onBack,
        });

        // Navigate to merged contact
        await onMergeComplete?.(merged.merged_entity_id);
      } else {
        const errorMsg =
          response.error ||
          merged?.error ||
          t('duplicates.fieldSelection.error');
        setMergeError(errorMsg);
        showMergeError(errorMsg);
      }
    } catch (err) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : t('duplicates.fieldSelection.error');
      setMergeError(errorMsg);
      showMergeError(errorMsg);
    } finally {
      setIsMerging(false);
    }
  }, [
    isValid,
    representativeEntityId,
    candidates,
    duplicateGroupId,
    selections,
    onBack,
    onMergeComplete,
    t,
    showMergeSuccess,
    showMergeError,
  ]);

  // Loading state
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 space-y-4">
        <LoadingSpinner size="md" centered={false} />
        <p className="text-sm text-muted-foreground">
          {t('duplicates.fieldSelection.loading')}
        </p>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t('common.error')}</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  // Get validation errors for specific fields
  const firstNameError = validationErrors.find(
    (e) => e.field === 'first_name'
  )?.message;
  const lastNameError = validationErrors.find(
    (e) => e.field === 'last_name'
  )?.message;

  return (
    <div className="space-y-6" data-testid="nway-merge-view">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          {onBack && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              data-testid="merge-back-button"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              {t('duplicates.comparison.backToList')}
            </Button>
          )}
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <Merge className="h-5 w-5" />
              {t('duplicates.fieldSelection.title')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('duplicates.fieldSelection.description')}
            </p>
          </div>
        </div>
        <Badge variant="outline" className="flex items-center gap-1">
          <Users className="h-3 w-3" />
          {t('duplicates.fieldSelection.candidatesLabel', {
            count: candidates.length,
          })}
        </Badge>
      </div>

      {/* Merge error */}
      {mergeError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t('common.error')}</AlertTitle>
          <AlertDescription>{mergeError}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left column: Field selection */}
        <div className="space-y-6">
          {/* Identity Fields */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {t('duplicates.fieldSelection.identityFields')}
              </CardTitle>
              <CardDescription>
                {t('duplicates.fieldSelection.description')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <FieldSelectionPanel
                fieldName="first_name"
                label={t('duplicates.fieldSelection.firstName')}
                options={firstNameOptions}
                selectedValue={selections.first_name}
                onSelect={selectFirstName}
                required
                error={
                  !selections.first_name && firstNameError
                    ? firstNameError
                    : undefined
                }
                disabled={isMerging}
              />

              <Separator />

              <FieldSelectionPanel
                fieldName="last_name"
                label={t('duplicates.fieldSelection.lastName')}
                options={lastNameOptions}
                selectedValue={selections.last_name}
                onSelect={selectLastName}
                required
                error={
                  !selections.last_name && lastNameError
                    ? lastNameError
                    : undefined
                }
                disabled={isMerging}
              />

              <Separator />

              <FieldSelectionPanel
                fieldName="company"
                label={t('duplicates.fieldSelection.company')}
                options={companyOptions}
                selectedValue={selections.company_id}
                onSelect={selectCompany}
                disabled={isMerging}
              />
            </CardContent>
          </Card>

          {/* Contact Information */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {t('duplicates.fieldSelection.contactInfo')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <EmailPhoneSelector
                type="email"
                options={emailOptions}
                selectedIds={selections.selected_email_ids}
                onToggle={toggleEmail}
                onSelectAll={selectAllEmails}
                onSelectNone={selectNoEmails}
                disabled={isMerging}
              />

              <Separator />

              <EmailPhoneSelector
                type="phone"
                options={phoneOptions}
                selectedIds={selections.selected_phone_ids}
                onToggle={togglePhone}
                onSelectAll={selectAllPhones}
                onSelectNone={selectNoPhones}
                disabled={isMerging}
              />

              <Separator />

              <MeetingSelector
                options={meetingOptions}
                selectedIds={selections.selected_meeting_ids}
                onToggle={toggleMeeting}
                onSelectAll={selectAllMeetings}
                onSelectNone={selectNoMeetings}
                disabled={isMerging}
              />
            </CardContent>
          </Card>
        </div>

        {/* Right column: Preview */}
        <div className="lg:sticky lg:top-4 space-y-6">
          <NWayMergePreview
            preview={preview}
            isLoading={isPreviewLoading}
            validationErrors={validationErrors}
          />

          {/* Merge button */}
          <Button
            onClick={handleMerge}
            disabled={!isValid || isMerging}
            className="w-full"
            size="lg"
            data-testid="merge-execute-button"
          >
            {isMerging ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {t('duplicates.fieldSelection.merging')}
              </>
            ) : (
              <>
                <Merge className="h-4 w-4 mr-2" />
                {t('duplicates.fieldSelection.mergeButton')}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NWayMergeView;
