// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Building2,
  Search,
  CheckCircle,
  XCircle,
  Loader2,
  RefreshCw,
  Merge,
  SkipForward,
  X,
  Globe,
  AlertTriangle,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Alert,
  AlertDescription,
} from '../../ui';
import { useTranslation } from '../../hooks';
import type { DuplicateScanProgress } from '../../hooks/domain/useDuplicateScanProgress';
import { LoadingSpinner } from '../LoadingSpinner';
import { CompanyDuplicateScanProgress } from './CompanyDuplicateScanProgress';
import type {
  DuplicateGroup,
  DuplicateGroupMember,
} from '../../../../contracts/dedup/duplicate-detection.contract';

// ============================================================================
// Types
// ============================================================================

interface CompanyDuplicatePanelProps {
  duplicates: DuplicateGroup[];
  isLoading: boolean;
  isScanning: boolean;
  error: string | null;
  /** PERF-02: determinate progress for the in-flight scan; null until the first tick. */
  scanProgress?: DuplicateScanProgress | null;
  onScan: () => Promise<void>;
  /** PERF-02: abort the in-flight scan; omitted where cancellation isn't wired. */
  onCancelScan?: () => Promise<void> | void;
  onMarkReviewed: (
    groupId: string,
    decision: 'merge' | 'skip' | 'not_duplicate'
  ) => Promise<void>;
  onDismiss: (groupId: string) => Promise<void>;
}

type TranslationFn = (key: string, params?: Record<string, unknown>) => string;

// ============================================================================
// Utility Functions
// ============================================================================

const getConfidenceColor = (confidence: number): string => {
  if (confidence >= 0.9)
    return 'bg-error-100 text-error-700 dark:bg-error-950/30 dark:text-error-300';
  if (confidence >= 0.8)
    return 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400';
  if (confidence >= 0.7)
    return 'bg-warning-100 text-warning-600 dark:bg-warning-800/30 dark:text-warning-400';
  return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400';
};

const getCompanyName = (member: DuplicateGroupMember): string => {
  const entity = member.entity as Record<string, unknown> | undefined;
  if (!entity) return 'Unknown Company';
  return (entity.name as string) || 'Unnamed Company';
};

const getCompanyDomain = (member: DuplicateGroupMember): string | null => {
  const entity = member.entity as Record<string, unknown> | undefined;
  if (!entity) return null;
  const properties = entity.properties as Record<string, unknown> | undefined;
  return (
    (properties?.domain as string) || (properties?.website as string) || null
  );
};

// ============================================================================
// Content State Components
// ============================================================================

const PanelError: React.FC<{ error: string }> = ({ error }) => (
  <Alert className="mb-4" data-testid="company-duplicate-error">
    <XCircle className="h-4 w-4" />
    <AlertDescription>{error}</AlertDescription>
  </Alert>
);

const PanelLoading: React.FC<{
  t: TranslationFn;
  scanProgress: DuplicateScanProgress | null;
}> = ({ t, scanProgress }) => (
  <div className="py-8" data-testid="company-duplicate-loading">
    <div className="flex items-center justify-center">
      <LoadingSpinner size="sm" centered={false} />
      <span className="text-muted-foreground ml-2">
        {t('loadingDuplicates')}
      </span>
    </div>
    {scanProgress && (
      <CompanyDuplicateScanProgress t={t} progress={scanProgress} />
    )}
  </div>
);

const PanelScanning: React.FC<{ t: TranslationFn }> = ({ t }) => (
  <div
    className="flex items-center justify-center py-8"
    data-testid="company-duplicate-scanning"
  >
    <div className="text-center">
      <Search
        className="h-8 w-8 animate-pulse mx-auto mb-2"
        aria-hidden="true"
      />
      <p className="text-sm text-muted-foreground">
        {t('scanningDescription')}
      </p>
    </div>
  </div>
);

const PanelEmpty: React.FC<{ t: TranslationFn }> = ({ t }) => (
  <div className="text-center py-8" data-testid="company-duplicate-empty">
    <CheckCircle
      className="h-8 w-8 text-success-600 mx-auto mb-2"
      aria-hidden="true"
    />
    <p className="text-sm text-muted-foreground">{t('noDuplicatesFound')}</p>
  </div>
);

// ============================================================================
// Panel Header
// ============================================================================

interface PanelHeaderProps {
  t: TranslationFn;
  duplicateCount: number;
  isDisabled: boolean;
  isScanning: boolean;
  /** True while the find-all scan (not the AI analysis) is in flight. */
  isDuplicateScanRunning: boolean;
  onScan: () => Promise<void>;
  onCancelScan?: () => Promise<void> | void;
}

const PanelHeader: React.FC<PanelHeaderProps> = ({
  t,
  duplicateCount,
  isDisabled,
  isScanning,
  isDuplicateScanRunning,
  onScan,
  onCancelScan,
}) => (
  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
    <CardTitle className="text-sm font-medium flex items-center">
      <Building2 className="h-4 w-4 mr-2" aria-hidden="true" />
      {t('panelTitle')}
      {duplicateCount > 0 && (
        <Badge
          variant="outline"
          className="ml-2"
          data-testid="company-duplicate-count"
        >
          {t('foundGroups', { count: duplicateCount })}
        </Badge>
      )}
    </CardTitle>
    <div className="flex items-center gap-2">
      <Button
        onClick={onScan}
        disabled={isDisabled}
        size="sm"
        variant="outline"
        data-testid="company-duplicate-scan-button"
        aria-label={t('aria.scanButton')}
      >
        {isDisabled ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        )}
        {isScanning ? t('scanning') : t('scanForDuplicates')}
      </Button>
      {isDuplicateScanRunning && onCancelScan && (
        <Button
          onClick={onCancelScan}
          size="sm"
          variant="ghost"
          data-testid="company-duplicate-cancel-button"
          aria-label={t('aria.cancelScanButton')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
          {t('cancelScan')}
        </Button>
      )}
    </div>
  </CardHeader>
);

// ============================================================================
// Member Row
// ============================================================================

const MemberRow: React.FC<{
  member: DuplicateGroupMember;
  t: TranslationFn;
}> = ({ member, t }) => {
  const name = getCompanyName(member);
  const domain = getCompanyDomain(member);

  return (
    <div
      className="flex items-center gap-2 text-sm"
      data-testid={`company-duplicate-member-${member.id}`}
    >
      <Building2
        className="h-3.5 w-3.5 text-muted-foreground shrink-0"
        aria-hidden="true"
      />
      <span className="font-medium truncate">{name}</span>
      {domain ? (
        <span className="flex items-center gap-1 text-xs text-muted-foreground shrink-0">
          <Globe className="h-3 w-3" aria-hidden="true" />
          {domain}
        </span>
      ) : (
        <span className="text-xs text-muted-foreground italic">
          {t('noDomain')}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// Group Card
// ============================================================================

interface GroupCardProps {
  group: DuplicateGroup;
  onMarkReviewed: (
    groupId: string,
    decision: 'merge' | 'skip' | 'not_duplicate'
  ) => Promise<void>;
  onDismiss: (groupId: string) => Promise<void>;
}

const CompanyDuplicateGroupCard: React.FC<GroupCardProps> = ({
  group,
  onMarkReviewed,
  onDismiss,
}) => {
  const { tCompanyDuplicates: t } = useTranslation();
  const confidencePercent = Math.round(group.confidence_score * 100);
  const members = group.members || [];

  return (
    <div
      role="listitem"
      className="border border-border rounded-lg p-4 hover:bg-muted/30 transition-colors"
      data-testid={`company-duplicate-group-${group.id}`}
      aria-label={t('aria.groupCard', {
        count: members.length,
        confidence: confidencePercent,
      })}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Badge
            className={`text-xs ${getConfidenceColor(group.confidence_score)}`}
            data-testid={`company-duplicate-group-${group.id}-confidence`}
          >
            {group.confidence_score >= 0.8 && (
              <AlertTriangle className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            )}
            {t('confidence', { percentage: confidencePercent })}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {t('members', { count: members.length })}
          </span>
        </div>
      </div>

      <div className="space-y-2 mb-3">
        {members.map((member) => (
          <MemberRow key={member.id} member={member} t={t} />
        ))}
      </div>

      <div className="flex items-center gap-2 pt-2 border-t border-border">
        <Button
          size="sm"
          variant="default"
          onClick={() => onMarkReviewed(group.id, 'merge')}
          data-testid={`company-duplicate-group-${group.id}-merge`}
          aria-label={t('aria.mergeButton')}
        >
          <Merge className="h-3 w-3 mr-1" aria-hidden="true" />
          {t('actions.merge')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onMarkReviewed(group.id, 'skip')}
          data-testid={`company-duplicate-group-${group.id}-skip`}
          aria-label={t('aria.skipButton')}
        >
          <SkipForward className="h-3 w-3 mr-1" aria-hidden="true" />
          {t('actions.skip')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onDismiss(group.id)}
          data-testid={`company-duplicate-group-${group.id}-dismiss`}
          aria-label={t('aria.dismissButton')}
        >
          <X className="h-3 w-3 mr-1" aria-hidden="true" />
          {t('actions.dismiss')}
        </Button>
      </div>
    </div>
  );
};

// ============================================================================
// Panel Content
// ============================================================================

interface PanelContentProps {
  t: TranslationFn;
  duplicates: DuplicateGroup[];
  isLoading: boolean;
  isScanning: boolean;
  error: string | null;
  scanProgress: DuplicateScanProgress | null;
  onMarkReviewed: CompanyDuplicatePanelProps['onMarkReviewed'];
  onDismiss: CompanyDuplicatePanelProps['onDismiss'];
}

const PanelContent: React.FC<PanelContentProps> = ({
  t,
  duplicates,
  isLoading,
  isScanning,
  error,
  scanProgress,
  onMarkReviewed,
  onDismiss,
}) => {
  const showEmpty =
    !isLoading && !isScanning && duplicates.length === 0 && !error;
  const showList = !isLoading && !isScanning && duplicates.length > 0;

  return (
    <CardContent data-testid="company-duplicate-panel-content">
      {error && <PanelError error={error} />}
      {isLoading && !isScanning && (
        <PanelLoading t={t} scanProgress={scanProgress} />
      )}
      {isScanning && <PanelScanning t={t} />}
      {showEmpty && <PanelEmpty t={t} />}
      {showList && (
        <div
          className="space-y-4"
          role="list"
          aria-label={t('panelTitle')}
          data-testid="company-duplicate-list"
        >
          {duplicates.map((group) => (
            <CompanyDuplicateGroupCard
              key={group.id}
              group={group}
              onMarkReviewed={onMarkReviewed}
              onDismiss={onDismiss}
            />
          ))}
        </div>
      )}
    </CardContent>
  );
};

// ============================================================================
// Main Panel
// ============================================================================

const CompanyDuplicatePanel: React.FC<CompanyDuplicatePanelProps> = ({
  duplicates,
  isLoading,
  isScanning,
  error,
  scanProgress = null,
  onScan,
  onCancelScan,
  onMarkReviewed,
  onDismiss,
}) => {
  const { tCompanyDuplicates: t } = useTranslation();

  if (!isLoading && !isScanning && !error && duplicates.length === 0) {
    return null;
  }

  return (
    <Card
      data-testid="company-duplicate-panel"
      aria-label={t('aria.duplicatePanel')}
    >
      <PanelHeader
        t={t}
        duplicateCount={duplicates.length}
        isDisabled={isLoading || isScanning}
        isScanning={isScanning}
        isDuplicateScanRunning={isLoading}
        onScan={onScan}
        onCancelScan={onCancelScan}
      />
      <PanelContent
        t={t}
        duplicates={duplicates}
        isLoading={isLoading}
        isScanning={isScanning}
        error={error}
        scanProgress={scanProgress}
        onMarkReviewed={onMarkReviewed}
        onDismiss={onDismiss}
      />
    </Card>
  );
};

export default CompanyDuplicatePanel;
