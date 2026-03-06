// SPDX-License-Identifier: EUPL-1.2
/**
 * AuditLogFilterBar - Filter controls and export buttons for the audit log
 * Story 6-6: View Audit Log
 */
import React from 'react';
import { Download, X } from 'lucide-react';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Input,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import type {
  AuditEventType,
  AuditLogFilters,
} from '../../../hooks/privacy/useAuditLog';

const EVENT_TYPES: AuditEventType[] = [
  'import',
  'export',
  'sync',
  'ai_processing',
  'consent_change',
  'data_access',
];

interface AuditLogFilterBarProps {
  filters: AuditLogFilters;
  onFiltersChange: (filters: AuditLogFilters) => void;
  onExport: (format: 'csv' | 'json') => void;
  isExporting: boolean;
  totalEntries: number;
}

const AuditLogFilterBar: React.FC<AuditLogFilterBarProps> = ({
  filters,
  onFiltersChange,
  onExport,
  isExporting,
  totalEntries,
}) => {
  const { tSettings } = useTranslation();

  const hasFilters =
    filters.eventType ||
    filters.integration ||
    filters.dateFrom ||
    filters.dateTo;

  return (
    <div
      className="flex flex-wrap gap-3 items-end"
      data-testid="audit-log-filters"
    >
      <div className="w-40">
        <Select
          value={filters.eventType || '_all'}
          onValueChange={(value) =>
            onFiltersChange({
              ...filters,
              eventType:
                value === '_all' ? undefined : (value as AuditEventType),
            })
          }
        >
          <SelectTrigger data-testid="audit-log-filter-type">
            <SelectValue placeholder={tSettings('auditLog.filterByType')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="_all">
              {tSettings('auditLog.allTypes')}
            </SelectItem>
            {EVENT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {tSettings(`auditLog.eventType.${type}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="w-40">
        <Input
          type="date"
          placeholder={tSettings('auditLog.dateFrom')}
          aria-label={tSettings('auditLog.dateFrom')}
          value={filters.dateFrom?.split('T')[0] || ''}
          onChange={(e) =>
            onFiltersChange({
              ...filters,
              dateFrom: e.target.value
                ? `${e.target.value}T00:00:00.000Z`
                : undefined,
            })
          }
          data-testid="audit-log-filter-date-from"
        />
      </div>

      <div className="w-40">
        <Input
          type="date"
          placeholder={tSettings('auditLog.dateTo')}
          aria-label={tSettings('auditLog.dateTo')}
          value={filters.dateTo?.split('T')[0] || ''}
          onChange={(e) =>
            onFiltersChange({
              ...filters,
              dateTo: e.target.value
                ? `${e.target.value}T23:59:59.999Z`
                : undefined,
            })
          }
          data-testid="audit-log-filter-date-to"
        />
      </div>

      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onFiltersChange({})}
          data-testid="audit-log-clear-filters"
        >
          <X className="h-4 w-4 mr-1" />
          {tSettings('auditLog.clearFilters')}
        </Button>
      )}

      <div className="ml-auto flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onExport('csv')}
          disabled={isExporting || totalEntries === 0}
          data-testid="audit-log-export-csv"
        >
          <Download className="h-4 w-4 mr-1" />
          CSV
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onExport('json')}
          disabled={isExporting || totalEntries === 0}
          data-testid="audit-log-export-json"
        >
          <Download className="h-4 w-4 mr-1" />
          JSON
        </Button>
      </div>
    </div>
  );
};

export default AuditLogFilterBar;
