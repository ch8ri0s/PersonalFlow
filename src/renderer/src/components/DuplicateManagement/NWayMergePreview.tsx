// SPDX-License-Identifier: EUPL-1.2
/**
 * N-Way Merge Preview Component
 *
 * Displays a real-time preview of the merged contact based on user's field selections.
 * Shows validation errors and the resulting contact data.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../ui/shadcn/card';
import { Badge } from '../../ui/shadcn/badge';
import { Alert, AlertDescription } from '../../ui/shadcn/alert';
import { Separator } from '../../ui/shadcn/separator';
import { Skeleton } from '../../ui/shadcn/skeleton';
import {
  User,
  Building2,
  Mail,
  Phone,
  Video,
  AlertCircle,
  Eye,
  Star,
} from 'lucide-react';
import type {
  MergePreview,
  ValidationError,
} from '../../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

interface NWayMergePreviewProps {
  preview: MergePreview | null;
  isLoading: boolean;
  validationErrors: ValidationError[];
}

export const NWayMergePreview: React.FC<NWayMergePreviewProps> = ({
  preview,
  isLoading,
  validationErrors,
}) => {
  const { t } = useTranslation();
  const hasErrors = validationErrors.length > 0;

  return (
    <Card data-testid="nway-merge-preview">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-base">
              {t('duplicates.fieldSelection.previewTitle', 'Merge Preview')}
            </CardTitle>
          </div>
          {hasErrors && (
            <Badge variant="destructive" className="text-xs">
              <AlertCircle className="h-3 w-3 mr-1" />
              {validationErrors.length}{' '}
              {t('duplicates.fieldSelection.issues', 'issues')}
            </Badge>
          )}
        </div>
        <CardDescription>
          {t(
            'duplicates.fieldSelection.previewDescription',
            'Preview of the resulting merged contact'
          )}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Validation Errors */}
        {hasErrors && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              <ul className="list-disc list-inside space-y-1">
                {validationErrors.map((error) => (
                  <li key={error.message}>{error.message}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="space-y-4" data-testid="preview-loading">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-6 w-48" />
            </div>
            <Separator />
            <div className="space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-6 w-36" />
            </div>
            <Separator />
            <div className="space-y-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-36" />
            </div>
          </div>
        )}

        {/* Preview Content */}
        {!isLoading && preview && (
          <div className="space-y-4" data-testid="preview-content">
            {/* Name Section */}
            <PreviewSection
              icon={<User className="h-4 w-4" />}
              label={t('duplicates.fieldSelection.name', 'Name')}
            >
              <p className="font-medium text-lg">{preview.full_name}</p>
              <p className="text-sm text-muted-foreground">
                {preview.first_name} {preview.last_name}
              </p>
            </PreviewSection>

            <Separator />

            {/* Company Section */}
            <PreviewSection
              icon={<Building2 className="h-4 w-4" />}
              label={t('duplicates.fieldSelection.company', 'Company')}
            >
              {preview.company_name ? (
                <p className="font-medium">{preview.company_name}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  {t('duplicates.fieldSelection.noCompany', 'No company')}
                </p>
              )}
            </PreviewSection>

            <Separator />

            {/* Emails Section */}
            <PreviewSection
              icon={<Mail className="h-4 w-4" />}
              label={t('duplicates.fieldSelection.emails', 'Emails')}
              count={preview.emails.length}
            >
              {preview.emails.length > 0 ? (
                <ul className="space-y-1">
                  {preview.emails.map((email) => (
                    <li
                      key={email.address}
                      className="flex items-center gap-2 text-sm"
                    >
                      <span className="font-medium">{email.address}</span>
                      {email.is_primary && (
                        <Star
                          className="h-3 w-3 text-warning-600 fill-warning-600"
                          aria-label={t(
                            'duplicates.fieldSelection.primary',
                            'Primary'
                          )}
                        />
                      )}
                      {email.type && (
                        <Badge variant="outline" className="text-xs capitalize">
                          {email.type}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  {t(
                    'duplicates.fieldSelection.noEmails',
                    'No emails selected'
                  )}
                </p>
              )}
            </PreviewSection>

            <Separator />

            {/* Phones Section */}
            <PreviewSection
              icon={<Phone className="h-4 w-4" />}
              label={t('duplicates.fieldSelection.phones', 'Phones')}
              count={preview.phones.length}
            >
              {preview.phones.length > 0 ? (
                <ul className="space-y-1">
                  {preview.phones.map((phone) => (
                    <li
                      key={phone.number}
                      className="flex items-center gap-2 text-sm"
                    >
                      <span className="font-medium">{phone.number}</span>
                      {phone.is_primary && (
                        <Star
                          className="h-3 w-3 text-warning-600 fill-warning-600"
                          aria-label={t(
                            'duplicates.fieldSelection.primary',
                            'Primary'
                          )}
                        />
                      )}
                      {phone.type && (
                        <Badge variant="outline" className="text-xs capitalize">
                          {phone.type}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  {t(
                    'duplicates.fieldSelection.noPhones',
                    'No phones selected'
                  )}
                </p>
              )}
            </PreviewSection>

            <Separator />

            {/* Meeting IDs Section */}
            <PreviewSection
              icon={<Video className="h-4 w-4" />}
              label={t('duplicates.fieldSelection.meetingIds', 'Meeting IDs')}
              count={preview.meeting_ids?.length || 0}
            >
              {preview.meeting_ids && preview.meeting_ids.length > 0 ? (
                <ul className="space-y-1">
                  {preview.meeting_ids.map((meeting) => (
                    <li
                      key={meeting.meeting_id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <span className="font-medium font-mono text-xs">
                        {meeting.meeting_id}
                      </span>
                      {meeting.is_primary && (
                        <Star
                          className="h-3 w-3 text-warning-600 fill-warning-600"
                          aria-label={t(
                            'duplicates.fieldSelection.primary',
                            'Primary'
                          )}
                        />
                      )}
                      {meeting.platform && (
                        <Badge variant="outline" className="text-xs capitalize">
                          {meeting.platform === 'google_meet'
                            ? 'Google Meet'
                            : meeting.platform === 'teams'
                              ? 'Teams'
                              : meeting.platform === 'zoom'
                                ? 'Zoom'
                                : meeting.platform}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  {t(
                    'duplicates.fieldSelection.noMeetingIds',
                    'No meeting IDs selected'
                  )}
                </p>
              )}
            </PreviewSection>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !preview && !hasErrors && (
          <div
            className="rounded-lg border border-dashed p-6 text-center text-muted-foreground"
            data-testid="preview-empty"
          >
            <Eye className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm">
              {t(
                'duplicates.fieldSelection.selectFields',
                'Select fields to see preview'
              )}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

interface PreviewSectionProps {
  icon: React.ReactNode;
  label: string;
  count?: number;
  children: React.ReactNode;
}

const PreviewSection: React.FC<PreviewSectionProps> = ({
  icon,
  label,
  count,
  children,
}) => (
  <div className="space-y-2">
    <div className="flex items-center gap-2 text-muted-foreground">
      {icon}
      <span className="text-sm font-medium">{label}</span>
      {count !== undefined && (
        <Badge variant="secondary" className="text-xs">
          {count}
        </Badge>
      )}
    </div>
    <div className="pl-6">{children}</div>
  </div>
);

export default NWayMergePreview;
