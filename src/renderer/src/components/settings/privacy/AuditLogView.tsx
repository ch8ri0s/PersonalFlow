/**
 * AuditLogView - Displays a chronological audit log of data flow events
 * Story 6-6: View Audit Log
 *
 * Shows imports, exports, syncs, AI processing, consent changes
 * with filtering, pagination, and export capabilities.
 */
import React, { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Button,
  Alert,
  AlertDescription,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useAuditLog } from '../../../hooks/privacy/useAuditLog';
import { toast } from 'react-hot-toast';
import { logger } from '../../../utils/logger';
import AuditLogRow from './AuditLogRow';
import AuditLogFilterBar from './AuditLogFilterBar';

export const AuditLogView: React.FC = () => {
  const { tSettings } = useTranslation();
  const {
    entries,
    total,
    page,
    totalPages,
    isLoading,
    error,
    filters,
    setFilters,
    setPage,
    exportLog,
  } = useAuditLog();

  const [isExporting, setIsExporting] = useState(false);

  const hasFilters =
    filters.eventType || filters.integration || filters.dateFrom || filters.dateTo;

  const handleExport = async (format: 'csv' | 'json') => {
    setIsExporting(true);
    try {
      const data = await exportLog(format);
      if (data) {
        try {
          const blob = new Blob([data], {
            type: format === 'csv' ? 'text/csv' : 'application/json',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `audit-log-${new Date().toISOString().split('T')[0]}.${format}`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);

          // Accessibility: Announce successful export
          toast.success(`Audit log exported as ${format.toUpperCase()}`);
        } catch (blobError) {
          toast.error('Failed to create export file. Please try again.');
          logger.error('Blob creation error:', blobError as Record<string, any>);
        }
      } else {
        toast.error('Failed to export audit log. Please try again.');
      }
    } catch (error) {
      toast.error('Failed to export audit log. Please try again.');
      logger.error('Export error:', error as Record<string, any>);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Card data-testid="audit-log-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5" />
          {tSettings('auditLog.title')}
        </CardTitle>
        <CardDescription>
          {tSettings('auditLog.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AuditLogFilterBar
          filters={filters}
          onFiltersChange={setFilters}
          onExport={handleExport}
          isExporting={isExporting}
          totalEntries={total}
        />

        <p className="text-xs text-muted-foreground">
          {tSettings('auditLog.retentionNotice')}
        </p>

        {isLoading && (
          <div
            className="py-8 text-center text-muted-foreground"
            data-testid="audit-log-loading"
          >
            {tSettings('auditLog.loading')}
          </div>
        )}

        {error && (
          <Alert variant="destructive" data-testid="audit-log-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!isLoading && !error && entries.length === 0 && (
          <div
            className="py-8 text-center text-muted-foreground"
            data-testid="audit-log-empty"
          >
            {hasFilters
              ? tSettings('auditLog.emptyFiltered')
              : tSettings('auditLog.empty')}
          </div>
        )}

        {!isLoading && !error && entries.length > 0 && (
          <>
            <div
              className="border rounded-md"
              data-testid="audit-log-entries"
            >
              {entries.map((entry) => (
                <AuditLogRow key={entry.id} entry={entry} />
              ))}
            </div>

            {totalPages > 1 && (
              <div
                className="flex items-center justify-between"
                data-testid="audit-log-pagination"
              >
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page - 1)}
                  disabled={page === 0}
                  data-testid="audit-log-prev"
                >
                  {tSettings('auditLog.previous')}
                </Button>
                <span className="text-sm text-muted-foreground">
                  {tSettings('auditLog.page', {
                    current: page + 1,
                    total: totalPages,
                  })}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page + 1)}
                  disabled={page >= totalPages - 1}
                  data-testid="audit-log-next"
                >
                  {tSettings('auditLog.next')}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default AuditLogView;
