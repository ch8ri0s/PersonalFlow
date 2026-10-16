// SPDX-License-Identifier: EUPL-1.2
/**
 * AuditLogRow - Single expandable row in the audit log
 * Story 6-6: View Audit Log
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  FileDown,
  FileUp,
  RefreshCw,
  Bot,
  Shield,
  Database,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Button, Badge } from '../../../ui';
import { useTranslation } from '../../../hooks';
import type {
  AuditEventType,
  AuditLogEntryFrontend,
} from '../../../hooks/privacy/useAuditLog';

const EVENT_TYPE_ICONS: Record<AuditEventType, React.ReactNode> = {
  import: <FileDown className="h-4 w-4 text-info-600" aria-hidden="true" />,
  export: <FileUp className="h-4 w-4 text-success-600" aria-hidden="true" />,
  sync: <RefreshCw className="h-4 w-4 text-purple-500" aria-hidden="true" />,
  ai_processing: <Bot className="h-4 w-4 text-orange-500" aria-hidden="true" />,
  consent_change: (
    <Shield className="h-4 w-4 text-warning-600" aria-hidden="true" />
  ),
  data_access: (
    <Database className="h-4 w-4 text-gray-500" aria-hidden="true" />
  ),
};

const AuditLogRow: React.FC<{
  entry: AuditLogEntryFrontend;
  /** Deep-linked entry: marked `aria-current` and visually ringed. */
  highlighted?: boolean;
}> = ({ entry, highlighted = false }) => {
  const [expanded, setExpanded] = useState(false);
  const { tSettings } = useTranslation();
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [highlighted]);

  const formattedDate = new Date(entry.timestamp).toLocaleString();
  const eventTypeLabel =
    tSettings(`auditLog.eventType.${entry.eventType}`) || entry.eventType;

  return (
    <div
      ref={rowRef}
      className={`border-b last:border-b-0 py-3 px-4${
        highlighted ? ' bg-accent/50 ring-2 ring-inset ring-primary' : ''
      }`}
      aria-current={highlighted ? 'true' : undefined}
      data-testid={`audit-log-entry-${entry.id}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="flex-shrink-0">
            {EVENT_TYPE_ICONS[entry.eventType] || (
              <Database className="h-4 w-4 text-gray-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="outline" className="text-xs">
                {eventTypeLabel}
              </Badge>
              {entry.processedLocally && (
                <Badge
                  variant="secondary"
                  className="text-xs"
                  data-testid="processed-locally-badge"
                >
                  {tSettings('auditLog.processedLocally')}
                </Badge>
              )}
              {entry.integration && (
                <span className="text-xs text-muted-foreground">
                  {entry.integration}
                </span>
              )}
            </div>
            <p className="text-sm mt-1 truncate">{entry.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 ml-4">
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {formattedDate}
          </span>
          {(entry.integration || entry.metadataJson) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setExpanded(!expanded)}
              aria-label={
                expanded
                  ? tSettings('auditLog.hideDetails')
                  : tSettings('auditLog.showDetails')
              }
              data-testid={`audit-log-expand-${entry.id}`}
            >
              {expanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <div
          className="mt-2 ml-7 p-3 bg-muted/50 rounded-md text-sm space-y-1"
          data-testid={`audit-log-details-${entry.id}`}
        >
          {entry.integration && (
            <div>
              <span className="font-medium">
                {tSettings('auditLog.integration')}:
              </span>{' '}
              {entry.integration}
            </div>
          )}
          <div>
            <span className="font-medium">
              {tSettings('auditLog.timestamp')}:
            </span>{' '}
            {formattedDate}
          </div>
          {entry.metadataJson && (
            <pre className="mt-2 p-2 bg-background rounded text-xs overflow-auto max-h-40">
              {entry.metadataJson}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export default AuditLogRow;
