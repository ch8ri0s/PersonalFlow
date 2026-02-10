/**
 * SuggestionsInbox Component
 *
 * Main inbox for reviewing and acting on AI suggestions.
 * Implements human-in-the-loop pattern for AI actions.
 */

import * as React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/shadcn/card';
import { Button } from '../../ui/shadcn/button';
import { Badge } from '../../ui/shadcn/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/shadcn/select';
import { SuggestionCard } from './SuggestionCard';
import type {
  SuggestionStatus,
  SuggestionType,
} from '../../hooks/ai/useSuggestions';
import { BulkApproveConfirmDialog } from '../ai/BulkApproveConfirmDialog';
import { ExtractionProgress } from '../ai/ExtractionProgress';
import { cn } from '../../lib/utils';
import { useTranslation } from 'react-i18next';
import { useSuggestionsInbox } from './useSuggestionsInbox';

export interface SuggestionsInboxProps {
  className?: string;
}

const RefreshIcon = ({ isLoading }: { isLoading: boolean }) => (
  <svg
    className={cn('h-4 w-4 mr-1', isLoading && 'animate-spin')}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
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
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
    />
  </svg>
);

const EmptyState = ({ status }: { status: SuggestionStatus }) => {
  const { t } = useTranslation();

  const titleKeys: Record<SuggestionStatus, string> = {
    pending: 'suggestions.emptyPendingTitle',
    deferred: 'suggestions.emptyDeferredTitle',
    approved: 'suggestions.emptyApprovedTitle',
    dismissed: 'suggestions.emptyDismissedTitle',
  };

  const descriptionKeys: Record<SuggestionStatus, string> = {
    pending: 'suggestions.emptyPendingDescription',
    deferred: 'suggestions.emptyDeferredDescription',
    approved: 'suggestions.emptyApprovedDescription',
    dismissed: 'suggestions.emptyDismissedDescription',
  };

  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <InboxIcon />
      <h3 className="font-medium text-lg">{t(titleKeys[status])}</h3>
      <p className="text-sm text-muted-foreground max-w-sm">{t(descriptionKeys[status])}</p>
    </div>
  );
};

interface FilterBarProps {
  statusFilter: SuggestionStatus;
  setStatusFilter: (v: SuggestionStatus) => void;
  typeFilter: SuggestionType | 'all';
  setTypeFilter: (v: SuggestionType | 'all') => void;
  confidenceFilter: 'all' | 'high' | 'low';
  setConfidenceFilter: (v: 'all' | 'high' | 'low') => void;
  sortOrder: 'confidence' | 'created_at';
  setSortOrder: (v: 'confidence' | 'created_at') => void;
}

const FilterBar = ({
  statusFilter,
  setStatusFilter,
  typeFilter,
  setTypeFilter,
  confidenceFilter,
  setConfidenceFilter,
  sortOrder,
  setSortOrder,
}: FilterBarProps) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap gap-2 mb-4">
      <Select
        value={statusFilter}
        onValueChange={(v) => setStatusFilter(v as SuggestionStatus)}
      >
        <SelectTrigger className="w-[140px]">
          <SelectValue placeholder={t('suggestions.status')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pending">{t('suggestions.pending')}</SelectItem>
          <SelectItem value="deferred">{t('suggestions.deferred')}</SelectItem>
          <SelectItem value="approved">{t('suggestions.approved')}</SelectItem>
          <SelectItem value="dismissed">{t('suggestions.dismissed')}</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={typeFilter}
        onValueChange={(v) => setTypeFilter(v as SuggestionType | 'all')}
      >
        <SelectTrigger className="w-[140px]">
          <SelectValue placeholder={t('suggestions.type')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('suggestions.allTypes')}</SelectItem>
          <SelectItem value="contact">{t('suggestions.contact')}</SelectItem>
          <SelectItem value="company">{t('suggestions.company')}</SelectItem>
          <SelectItem value="email">{t('suggestions.email')}</SelectItem>
          <SelectItem value="phone">{t('suggestions.phone')}</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={confidenceFilter}
        onValueChange={(v) => setConfidenceFilter(v as 'all' | 'high' | 'low')}
      >
        <SelectTrigger className="w-[160px]">
          <SelectValue placeholder={t('suggestions.filterByConfidence')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('suggestions.allConfidence')}</SelectItem>
          <SelectItem value="high">{t('suggestions.highConfidence')}</SelectItem>
          <SelectItem value="low">{t('suggestions.lowConfidence')}</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={sortOrder}
        onValueChange={(v) => setSortOrder(v as 'confidence' | 'created_at')}
      >
        <SelectTrigger className="w-[140px]">
          <SelectValue placeholder={t('suggestions.sortBy')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="confidence">{t('suggestions.sortByConfidence')}</SelectItem>
          <SelectItem value="created_at">{t('suggestions.sortByDate')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
};

interface BulkActionsBarProps {
  selectedCount: number;
  totalCount: number;
  isProcessing: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onBulkApprove: () => void;
  onBulkDismiss: () => void;
}

const BulkActionsBar = ({
  selectedCount,
  totalCount,
  isProcessing,
  onSelectAll,
  onClearSelection,
  onBulkApprove,
  onBulkDismiss,
}: BulkActionsBarProps) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-2 pb-4 border-b">
      <Button
        variant="outline"
        size="sm"
        onClick={selectedCount === totalCount ? onClearSelection : onSelectAll}
      >
        {selectedCount === totalCount ? t('suggestions.deselectAll') : t('suggestions.selectAll')}
      </Button>
      {selectedCount > 0 && (
        <>
          <span className="text-sm text-muted-foreground">
            {t('suggestions.selected', { count: selectedCount })}
          </span>
          <Button
            variant="default"
            size="sm"
            onClick={onBulkApprove}
            disabled={isProcessing}
          >
            {t('suggestions.approveSelected')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onBulkDismiss}
            disabled={isProcessing}
          >
            {t('suggestions.dismissSelected')}
          </Button>
        </>
      )}
    </div>
  );
};

const LoadingSpinner = () => (
  <div className="flex items-center justify-center py-12">
    <svg
      className="h-8 w-8 animate-spin text-muted-foreground"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
      />
    </svg>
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
      <Button
        variant="outline"
        size="sm"
        className="mt-2"
        onClick={onRetry}
      >
        {t('suggestions.tryAgain')}
      </Button>
    </div>
  );
};

export const SuggestionsInbox = ({ className }: SuggestionsInboxProps) => {
  const { t } = useTranslation();
  const inbox = useSuggestionsInbox();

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

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              {t('suggestions.inbox')}
              {inbox.counts && inbox.counts.pending > 0 && (
                <Badge variant="secondary">
                  {inbox.counts.pending} {t('suggestions.pending').toLowerCase()}
                </Badge>
              )}
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={inbox.refresh}
              disabled={inbox.isLoading}
            >
              <RefreshIcon isLoading={inbox.isLoading} />
              {t('common.refresh')}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            statusFilter={inbox.statusFilter}
            setStatusFilter={inbox.setStatusFilter}
            typeFilter={inbox.typeFilter}
            setTypeFilter={inbox.setTypeFilter}
            confidenceFilter={inbox.confidenceFilter}
            setConfidenceFilter={inbox.setConfidenceFilter}
            sortOrder={inbox.sortOrder}
            setSortOrder={inbox.setSortOrder}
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
        </CardContent>
      </Card>

      {inbox.error && (
        <ErrorBanner error={inbox.error} onRetry={inbox.refresh} />
      )}
      {inbox.isLoading && inbox.suggestions.length === 0 && <LoadingSpinner />}
      {!inbox.isLoading && inbox.suggestions.length === 0 && (
        <EmptyState status={inbox.statusFilter} />
      )}
      {inbox.suggestions.length > 0 && (
        <div className="grid gap-4 overflow-auto flex-1">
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
