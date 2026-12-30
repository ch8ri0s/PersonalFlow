// SPDX-License-Identifier: EUPL-1.2
/**
 * SuggestionsInbox Component
 *
 * Main inbox for reviewing and acting on AI suggestions.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { Button } from '../../ui/shadcn/button';
import { Badge } from '../../ui/shadcn/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/shadcn/select';
import { ChevronDown, ArrowUpDown, Tags } from 'lucide-react';
import { SuggestionCard } from './SuggestionCard';
import type {
  SuggestionStatus,
  SuggestionType,
} from '../../hooks/ai/useSuggestions';
import { BulkApproveConfirmDialog } from '../ai/BulkApproveConfirmDialog';
import { ExtractionProgress } from '../ai/ExtractionProgress';
import { cn } from '../../lib/utils';
import { useTranslation } from 'react-i18next';
import { useCallback, useRef, type RefObject } from 'react';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  useSuggestionsInbox,
  type SuggestionSourceFilter,
} from './useSuggestionsInbox';
import { SourceFilterSelect } from './SourceFilterSelect';
import { BulkActionsBar } from './BulkActionsBar';
import { useTagScan } from './useTagScan';
import { ScanConsentBanner } from './ScanConsentBanner';
import { useHiddenSources } from '../../hooks/app/useHiddenSources';
import { EMAIL_TAG_WORKFLOW_SOURCES } from '../../../../shared/hiddenSources';

export interface SuggestionsInboxProps {
  className?: string;
}

const RefreshIcon = ({ isLoading }: { isLoading: boolean }) => (
  <svg
    className={cn('h-4 w-4', isLoading && 'animate-spin')}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
    />
  </svg>
);

const InboxIcon = () => (
  <svg
    className="h-12 w-12 text-muted-foreground mb-4"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
    />
  </svg>
);

const EmptyState = ({
  status,
  sourceFilter,
  assistantPending,
}: {
  status: SuggestionStatus;
  sourceFilter: SuggestionSourceFilter;
  /** Story 89.3: Gmail is hidden, so pending proposals come from assistants. */
  assistantPending: boolean;
}) => {
  const { t } = useTranslation();

  const titleKeys: Record<SuggestionStatus, string> = {
    pending: assistantPending
      ? 'suggestions.emptyPendingAssistantTitle'
      : 'suggestions.emptyPendingTitle',
    deferred: 'suggestions.emptyDeferredTitle',
    approved: 'suggestions.emptyApprovedTitle',
    dismissed: 'suggestions.emptyDismissedTitle',
  };

  const descriptionKeys: Record<SuggestionStatus, string> = {
    pending: assistantPending
      ? 'suggestions.emptyPendingAssistantDescription'
      : 'suggestions.emptyPendingDescription',
    deferred: 'suggestions.emptyDeferredDescription',
    approved: 'suggestions.emptyApprovedDescription',
    dismissed: 'suggestions.emptyDismissedDescription',
  };

  // Story 77.1: with From assistants on, other sources may still have some.
  const fromAgents = sourceFilter === 'agents';
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <InboxIcon />
      <h3 className="font-medium text-lg">
        {fromAgents
          ? t('suggestions.agentSource.emptyTitle')
          : t(titleKeys[status])}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm">
        {fromAgents
          ? t('suggestions.agentSource.emptyDescription')
          : t(descriptionKeys[status])}
      </p>
    </div>
  );
};

interface FilterBarProps {
  sourceFilter: SuggestionSourceFilter;
  setSourceFilter: (v: SuggestionSourceFilter) => void;
  statusFilter: SuggestionStatus;
  setStatusFilter: (v: SuggestionStatus) => void;
  typeFilter: SuggestionType | 'all';
  setTypeFilter: (v: SuggestionType | 'all') => void;
  confidenceFilter: 'all' | 'high' | 'low';
  setConfidenceFilter: (v: 'all' | 'high' | 'low') => void;
  sortOrder: 'confidence' | 'created_at' | 'relevance';
  setSortOrder: (v: 'confidence' | 'created_at' | 'relevance') => void;
  pendingCount: number;
  isLoading: boolean;
  onRefresh: () => void;
  /** DW-312 — focus target after a banner grant unmounts the focused control. */
  refreshButtonRef?: RefObject<HTMLButtonElement | null>;
  /** "Scan for tags"; omitted while the tag workflow's sources are all hidden (Story 89.3). */
  onScan?: () => void;
  isScanning: boolean;
}

const FilterBar = ({
  sourceFilter,
  setSourceFilter,
  statusFilter,
  setStatusFilter,
  typeFilter,
  setTypeFilter,
  confidenceFilter,
  setConfidenceFilter,
  sortOrder,
  setSortOrder,
  pendingCount,
  isLoading,
  onRefresh,
  refreshButtonRef,
  onScan,
  isScanning,
}: FilterBarProps) => {
  const { t } = useTranslation();

  return (
    <nav
      className="flex items-center gap-2 pb-4 border-b"
      aria-label={t('suggestions.filterToolbar')}
    >
      {/* Filter dropdowns: Select with ChevronDown to hint at filter options */}
      <Select
        value={statusFilter}
        onValueChange={(v) => setStatusFilter(v as SuggestionStatus)}
      >
        <SelectTrigger className="w-auto h-8 text-sm gap-1 border-dashed">
          <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pending">{t('suggestions.pending')}</SelectItem>
          <SelectItem value="deferred">{t('suggestions.snoozed')}</SelectItem>
          <SelectItem value="approved">{t('suggestions.approved')}</SelectItem>
          <SelectItem value="dismissed">
            {t('suggestions.dismissed')}
          </SelectItem>
        </SelectContent>
      </Select>

      <Select
        value={typeFilter}
        onValueChange={(v) => setTypeFilter(v as SuggestionType | 'all')}
      >
        <SelectTrigger className="w-auto h-8 text-sm gap-1 border-dashed">
          <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('suggestions.allTypes')}</SelectItem>
          <SelectItem value="contact">{t('suggestions.contact')}</SelectItem>
          <SelectItem value="company">{t('suggestions.company')}</SelectItem>
          <SelectItem value="email">{t('suggestions.email')}</SelectItem>
          <SelectItem value="phone">{t('suggestions.phone')}</SelectItem>
          <SelectItem value="new_relation">
            {t('suggestions.relation.type')}
          </SelectItem>
        </SelectContent>
      </Select>

      <Select
        value={confidenceFilter}
        onValueChange={(v) => setConfidenceFilter(v as 'all' | 'high' | 'low')}
      >
        <SelectTrigger className="w-auto h-8 text-sm gap-1 border-dashed">
          <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('suggestions.allConfidence')}</SelectItem>
          <SelectItem value="high">
            {t('suggestions.highConfidence')}
          </SelectItem>
          <SelectItem value="low">{t('suggestions.lowConfidence')}</SelectItem>
        </SelectContent>
      </Select>

      <SourceFilterSelect value={sourceFilter} onChange={setSourceFilter} />

      {/* Sort: visually distinct with ArrowUpDown icon and solid border */}
      <Select
        value={sortOrder}
        onValueChange={(v) =>
          setSortOrder(v as 'confidence' | 'created_at' | 'relevance')
        }
      >
        <SelectTrigger className="w-[130px] h-8 text-sm">
          <ArrowUpDown
            className="h-3.5 w-3.5 opacity-50 mr-1"
            aria-hidden="true"
          />
          <SelectValue placeholder={t('suggestions.sortBy')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="relevance">
            {t('suggestions.sortByRelevance')}
          </SelectItem>
          <SelectItem value="confidence">
            {t('suggestions.sortByConfidence')}
          </SelectItem>
          <SelectItem value="created_at">
            {t('suggestions.sortByDate')}
          </SelectItem>
        </SelectContent>
      </Select>

      {pendingCount > 0 && (
        <Badge variant="secondary" className="ml-1">
          {pendingCount} {t('suggestions.pending').toLowerCase()}
        </Badge>
      )}
      <div className="ml-auto flex items-center gap-2">
        {onScan && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            onClick={onScan}
            disabled={isScanning}
          >
            <Tags
              className={cn('h-3.5 w-3.5', isScanning && 'animate-pulse')}
              aria-hidden="true"
            />
            {isScanning
              ? t('suggestions.scanningForTags')
              : t('suggestions.scanForTags')}
          </Button>
        )}
        <Button
          ref={refreshButtonRef}
          variant="ghost"
          size="sm"
          className="h-8"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label={t('common.refresh')}
        >
          <RefreshIcon isLoading={isLoading} />
        </Button>
      </div>
    </nav>
  );
};

const SuggestionsLoadingSpinner = () => (
  <div className="flex items-center justify-center py-12">
    <LoadingSpinner size="md" centered={false} />
    <span className="sr-only">Loading suggestions...</span>
  </div>
);

const ErrorBanner = ({
  error,
  onRetry,
}: {
  error: string;
  onRetry: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="bg-destructive/10 text-destructive rounded-md p-4 mb-4">
      <p className="text-sm">{error}</p>
      <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
        {t('suggestions.tryAgain')}
      </Button>
    </div>
  );
};

export const SuggestionsInbox = ({ className }: SuggestionsInboxProps) => {
  const inbox = useSuggestionsInbox();
  // AD-31 (Story 89.3): the hooks always run; what reaches a hidden source
  // (tag scan, Gmail consent row) is simply not rendered.
  const { isScanning, scan: handleScan } = useTagScan(inbox.refresh);
  const { isHidden, areAllHidden } = useHiddenSources();
  const gmailHidden = isHidden('gmail');
  const tagScanVisible = !areAllHidden(EMAIL_TAG_WORKFLOW_SOURCES);
  const refreshButtonRef = useRef<HTMLButtonElement>(null);
  const { clearScanConsentCode } = inbox;
  // DW-312 — the grant unmounts the banner (and its focused Allow button):
  // move focus to Refresh, the user's next step, instead of dropping to body.
  const handleConsentGranted = useCallback(() => {
    clearScanConsentCode();
    refreshButtonRef.current?.focus();
  }, [clearScanConsentCode]);

  return (
    <div className={cn('flex flex-col h-full', className)}>
      <ExtractionProgress className="mb-4" />
      <BulkApproveConfirmDialog
        open={inbox.bulkConfirmOpen}
        onOpenChange={inbox.setBulkConfirmOpen}
        itemCount={inbox.selectedIds.size}
        action={inbox.bulkAction}
        onConfirm={inbox.executeBulkOperation}
        isProcessing={inbox.isProcessing}
      />

      <FilterBar
        sourceFilter={inbox.sourceFilter}
        setSourceFilter={inbox.setSourceFilter}
        statusFilter={inbox.statusFilter}
        setStatusFilter={inbox.setStatusFilter}
        typeFilter={inbox.typeFilter}
        setTypeFilter={inbox.setTypeFilter}
        confidenceFilter={inbox.confidenceFilter}
        setConfidenceFilter={inbox.setConfidenceFilter}
        sortOrder={inbox.sortOrder}
        setSortOrder={inbox.setSortOrder}
        pendingCount={inbox.counts?.pending ?? 0}
        isLoading={inbox.isLoading}
        onRefresh={inbox.refresh}
        refreshButtonRef={refreshButtonRef}
        onScan={tagScanVisible ? handleScan : undefined}
        isScanning={isScanning}
      />

      {inbox.statusFilter === 'pending' && inbox.suggestions.length > 0 && (
        <BulkActionsBar
          selectedCount={inbox.selectedIds.size}
          totalCount={inbox.suggestions.length}
          isProcessing={inbox.isProcessing}
          onSelectAll={inbox.selectAll}
          onClearSelection={inbox.clearSelection}
          onBulkApprove={inbox.handleBulkApproveClick}
          onBulkDismiss={inbox.handleBulkDismissClick}
        />
      )}

      {inbox.error && (
        <ErrorBanner error={inbox.error} onRetry={inbox.refresh} />
      )}
      {!gmailHidden && (
        <ScanConsentBanner
          code={inbox.scanConsentCode}
          onConsentGranted={handleConsentGranted}
        />
      )}
      {inbox.isLoading && inbox.suggestions.length === 0 && (
        <SuggestionsLoadingSpinner />
      )}
      {!inbox.isLoading && inbox.suggestions.length === 0 && (
        <EmptyState
          status={inbox.statusFilter}
          sourceFilter={inbox.sourceFilter}
          assistantPending={gmailHidden}
        />
      )}
      {inbox.suggestions.length > 0 && (
        <div className="grid gap-4 overflow-auto flex-1 mt-4">
          {inbox.suggestions.map((suggestion) => (
            <SuggestionCard
              key={suggestion.id}
              suggestion={suggestion}
              onApprove={inbox.handleApprove}
              onDismiss={inbox.handleDismiss}
              onDefer={inbox.handleDefer}
              isSelected={inbox.selectedIds.has(suggestion.id)}
              onSelect={
                inbox.statusFilter === 'pending'
                  ? inbox.toggleSelection
                  : undefined
              }
              isProcessing={inbox.isProcessing}
            />
          ))}
        </div>
      )}
    </div>
  );
};
