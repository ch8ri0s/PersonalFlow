/**
 * SuggestionsInbox Component
 *
 * Main inbox for reviewing and acting on AI suggestions.
 * Implements human-in-the-loop pattern for AI actions.
 */

import * as React from 'react';
import { useState, useMemo, useCallback } from 'react';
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
import {
  useSuggestions,
  type SuggestionStatus,
  type SuggestionType,
  type SuggestionQueryOptions,
} from '../../hooks/ai/useSuggestions';
import { BulkApproveConfirmDialog } from '../ai/BulkApproveConfirmDialog';
import { ExtractionProgress } from '../ai/ExtractionProgress';
import { cn } from '../../lib/utils';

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
  const messages: Record<
    SuggestionStatus,
    { title: string; description: string }
  > = {
    pending: {
      title: 'No pending suggestions',
      description:
        'AI suggestions will appear here when you import data or extract entities.',
    },
    deferred: {
      title: 'No deferred suggestions',
      description: 'Suggestions you defer for later review will appear here.',
    },
    approved: {
      title: 'No approved suggestions',
      description: 'Your approval history will appear here.',
    },
    dismissed: {
      title: 'No dismissed suggestions',
      description: 'Your dismissal history will appear here.',
    },
  };
  const { title, description } = messages[status];

  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <InboxIcon />
      <h3 className="font-medium text-lg">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-sm">{description}</p>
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
}: FilterBarProps) => (
  <div className="flex flex-wrap gap-2 mb-4">
    <Select
      value={statusFilter}
      onValueChange={(v) => setStatusFilter(v as SuggestionStatus)}
    >
      <SelectTrigger className="w-[140px]">
        <SelectValue placeholder="Status" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="pending">Pending</SelectItem>
        <SelectItem value="deferred">Deferred</SelectItem>
        <SelectItem value="approved">Approved</SelectItem>
        <SelectItem value="dismissed">Dismissed</SelectItem>
      </SelectContent>
    </Select>
    <Select
      value={typeFilter}
      onValueChange={(v) => setTypeFilter(v as SuggestionType | 'all')}
    >
      <SelectTrigger className="w-[140px]">
        <SelectValue placeholder="Type" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Types</SelectItem>
        <SelectItem value="contact">Contacts</SelectItem>
        <SelectItem value="company">Companies</SelectItem>
        <SelectItem value="email">Emails</SelectItem>
        <SelectItem value="phone">Phones</SelectItem>
      </SelectContent>
    </Select>
    <Select
      value={confidenceFilter}
      onValueChange={(v) => setConfidenceFilter(v as 'all' | 'high' | 'low')}
    >
      <SelectTrigger className="w-[160px]">
        <SelectValue placeholder="Confidence" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Confidence</SelectItem>
        <SelectItem value="high">High (80%+)</SelectItem>
        <SelectItem value="low">Low (below 60%)</SelectItem>
      </SelectContent>
    </Select>
    <Select
      value={sortOrder}
      onValueChange={(v) => setSortOrder(v as 'confidence' | 'created_at')}
    >
      <SelectTrigger className="w-[140px]">
        <SelectValue placeholder="Sort by" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="confidence">Confidence</SelectItem>
        <SelectItem value="created_at">Date</SelectItem>
      </SelectContent>
    </Select>
  </div>
);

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
}: BulkActionsBarProps) => (
  <div className="flex items-center gap-2 pb-4 border-b">
    <Button
      variant="outline"
      size="sm"
      onClick={selectedCount === totalCount ? onClearSelection : onSelectAll}
    >
      {selectedCount === totalCount ? 'Deselect All' : 'Select All'}
    </Button>
    {selectedCount > 0 && (
      <>
        <span className="text-sm text-muted-foreground">
          {selectedCount} selected
        </span>
        <Button
          variant="default"
          size="sm"
          onClick={onBulkApprove}
          disabled={isProcessing}
        >
          Approve Selected
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onBulkDismiss}
          disabled={isProcessing}
        >
          Dismiss Selected
        </Button>
      </>
    )}
  </div>
);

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
}) => (
  <div className="bg-destructive/10 text-destructive rounded-md p-4 mb-4">
    <p className="text-sm">{error}</p>
    <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
      Try again
    </Button>
  </div>
);

export const SuggestionsInbox = ({ className }: SuggestionsInboxProps) => {
  const [statusFilter, setStatusFilter] = useState<SuggestionStatus>('pending');
  const [typeFilter, setTypeFilter] = useState<SuggestionType | 'all'>('all');
  const [confidenceFilter, setConfidenceFilter] = useState<
    'all' | 'high' | 'low'
  >('all');
  const [sortOrder, setSortOrder] = useState<'confidence' | 'created_at'>(
    'confidence'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'approve' | 'dismiss'>(
    'approve'
  );

  const queryOptions = useMemo<SuggestionQueryOptions>(() => {
    const options: SuggestionQueryOptions = {
      status: statusFilter,
      orderBy: sortOrder,
      orderDirection: 'DESC',
      limit: 50,
    };
    if (typeFilter !== 'all') options.type = typeFilter;
    if (confidenceFilter === 'high') options.minConfidence = 0.8;
    else if (confidenceFilter === 'low') options.maxConfidence = 0.6;
    return options;
  }, [statusFilter, typeFilter, confidenceFilter, sortOrder]);

  const {
    suggestions,
    counts,
    isLoading,
    error,
    fetchSuggestions,
    approveSuggestion,
    dismissSuggestion,
    deferSuggestion,
    bulkApprove,
    bulkDismiss,
    refresh,
  } = useSuggestions({
    initialQueryOptions: queryOptions,
    autoRefresh: true,
    refreshIntervalMs: 60000,
  });

  React.useEffect(() => {
    fetchSuggestions(queryOptions);
  }, [queryOptions, fetchSuggestions]);

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);
  const selectAll = useCallback(
    () => setSelectedIds(new Set(suggestions.map((s) => s.id))),
    [suggestions]
  );
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleAction = useCallback(
    async (action: (id: string) => Promise<unknown>, id: string) => {
      setIsProcessing(true);
      await action(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setIsProcessing(false);
    },
    []
  );

  const handleApprove = useCallback(
    (id: string) => handleAction(approveSuggestion, id),
    [handleAction, approveSuggestion]
  );
  const handleDismiss = useCallback(
    (id: string) => handleAction(dismissSuggestion, id),
    [handleAction, dismissSuggestion]
  );
  const handleDefer = useCallback(
    (id: string) => handleAction(deferSuggestion, id),
    [handleAction, deferSuggestion]
  );

  const handleBulkApproveClick = useCallback(() => {
    if (selectedIds.size > 0) {
      setBulkAction('approve');
      setBulkConfirmOpen(true);
    }
  }, [selectedIds.size]);
  const handleBulkDismissClick = useCallback(() => {
    if (selectedIds.size > 0) {
      setBulkAction('dismiss');
      setBulkConfirmOpen(true);
    }
  }, [selectedIds.size]);

  const executeBulkOperation = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setIsProcessing(true);
    await (bulkAction === 'approve' ? bulkApprove : bulkDismiss)(
      Array.from(selectedIds)
    );
    setSelectedIds(new Set());
    setIsProcessing(false);
    setBulkConfirmOpen(false);
  }, [selectedIds, bulkAction, bulkApprove, bulkDismiss]);

  return (
    <div className={cn('flex flex-col h-full', className)}>
      <ExtractionProgress className="mb-4" />
      <BulkApproveConfirmDialog
        open={bulkConfirmOpen}
        onOpenChange={setBulkConfirmOpen}
        itemCount={selectedIds.size}
        action={bulkAction}
        onConfirm={executeBulkOperation}
        isProcessing={isProcessing}
      />

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              Suggestions Inbox
              {counts && counts.pending > 0 && (
                <Badge variant="secondary">{counts.pending} pending</Badge>
              )}
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              disabled={isLoading}
            >
              <RefreshIcon isLoading={isLoading} />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            typeFilter={typeFilter}
            setTypeFilter={setTypeFilter}
            confidenceFilter={confidenceFilter}
            setConfidenceFilter={setConfidenceFilter}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
          />
          {statusFilter === 'pending' && suggestions.length > 0 && (
            <BulkActionsBar
              selectedCount={selectedIds.size}
              totalCount={suggestions.length}
              isProcessing={isProcessing}
              onSelectAll={selectAll}
              onClearSelection={clearSelection}
              onBulkApprove={handleBulkApproveClick}
              onBulkDismiss={handleBulkDismissClick}
            />
          )}
        </CardContent>
      </Card>

      {error && <ErrorBanner error={error} onRetry={refresh} />}
      {isLoading && suggestions.length === 0 && <LoadingSpinner />}
      {!isLoading && suggestions.length === 0 && (
        <EmptyState status={statusFilter} />
      )}
      {suggestions.length > 0 && (
        <div className="grid gap-4 overflow-auto flex-1">
          {suggestions.map((suggestion) => (
            <SuggestionCard
              key={suggestion.id}
              suggestion={suggestion}
              onApprove={handleApprove}
              onDismiss={handleDismiss}
              onDefer={handleDefer}
              isSelected={selectedIds.has(suggestion.id)}
              onSelect={
                statusFilter === 'pending' ? toggleSelection : undefined
              }
              isProcessing={isProcessing}
            />
          ))}
        </div>
      )}
    </div>
  );
};
