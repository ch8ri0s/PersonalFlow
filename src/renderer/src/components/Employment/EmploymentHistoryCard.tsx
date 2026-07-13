// SPDX-License-Identifier: EUPL-1.2
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, Badge, Button } from '../../ui';
import { Briefcase, Calendar, ExternalLink, Pencil } from 'lucide-react';
import { cn } from '../../utils/cn';
import { EmploymentEditModal } from './EmploymentEditModal';
import { EmploymentAsOfLookup } from './EmploymentAsOfLookup';
import { findOverlappingEmployment } from './utils/overlapDetection';
import type { EmploymentData } from './employmentTypes';

// EmploymentData now lives in ./employmentTypes (to break an import cycle);
// re-exported here for backward compatibility (the Employment barrel and other
// consumers import it from this module).
export type { EmploymentData };

interface EmploymentHistoryCardProps {
  /** Contact ID for context */
  contactId: string;
  /** Employment history array */
  employment?: EmploymentData[];
  /** Translation function */
  t: (key: string) => string;
  /** Callback to refresh data after edit */
  onRefresh?: () => void;
}

/** Format date for display */
function formatDate(dateString?: string): string {
  if (!dateString) return '';
  try {
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
    });
  } catch {
    return dateString;
  }
}

/** Get date range display string */
function getDateRange(emp: EmploymentData, presentLabel: string): string {
  const start = formatDate(emp.startDate);
  if (emp.isCurrent) {
    return start ? `${start} - ${presentLabel}` : presentLabel;
  }
  const end = formatDate(emp.endDate);
  if (start && end) return `${start} - ${end}`;
  if (start) return start;
  if (end) return `Until ${end}`;
  return '';
}

/** Sort employment by start date descending (most recent first), current first */
function sortEmployment(employment: EmploymentData[]): EmploymentData[] {
  return [...employment].sort((a, b) => {
    if (a.isCurrent && !b.isCurrent) return -1;
    if (!a.isCurrent && b.isCurrent) return 1;
    const dateA = a.startDate ? new Date(a.startDate).getTime() : 0;
    const dateB = b.startDate ? new Date(b.startDate).getTime() : 0;
    return dateB - dateA;
  });
}

/** Individual employment record row with timeline styling */
const EmploymentRecord: React.FC<{
  emp: EmploymentData;
  index: number;
  t: (key: string) => string;
  onEdit: (emp: EmploymentData) => void;
  isOverlapping: boolean;
}> = ({ emp, index, t, onEdit, isOverlapping }) => (
  <div
    className="relative flex items-start gap-3"
    data-testid={`employment-record-${index}`}
    aria-current={emp.isCurrent ? 'step' : undefined}
  >
    {/* Timeline dot marker - Story 1.9 */}
    <div
      className={cn(
        'relative z-10 flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center bg-background mt-3',
        emp.isCurrent ? 'border-primary' : 'border-muted-foreground/30'
      )}
      aria-hidden="true"
      data-testid={`employment-timeline-dot-${index}`}
    >
      <div
        className={cn(
          'w-2.5 h-2.5 rounded-full',
          emp.isCurrent ? 'bg-primary' : 'bg-muted-foreground/50'
        )}
      />
    </div>

    {/* Employment content card */}
    <div className="flex-1 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors group">
      <div className="flex items-center gap-2 flex-wrap">
        {/* Concurrent badge - Story 1.9 AC #2 */}
        {isOverlapping && (
          <Badge
            variant="outline"
            className="text-xs"
            data-testid={`employment-concurrent-badge-${index}`}
          >
            {t('contacts.concurrent')}
          </Badge>
        )}
        <Link
          to={`/companies/${emp.companyId}`}
          className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1"
          data-testid={`employment-company-link-${index}`}
        >
          {emp.companyName}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
        {emp.isCurrent && (
          <Badge
            variant="default"
            className="text-xs"
            data-testid={`employment-current-badge-${index}`}
          >
            {t('contacts.current')}
          </Badge>
        )}
      </div>

      {emp.position && (
        <p
          className="text-sm text-muted-foreground mt-1"
          data-testid={`employment-position-${index}`}
        >
          {emp.position}
        </p>
      )}

      {(emp.startDate || emp.endDate || emp.isCurrent) && (
        <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
          <Calendar className="h-3 w-3" aria-hidden="true" />
          <span data-testid={`employment-dates-${index}`}>
            {getDateRange(emp, t('contacts.present'))}
          </span>
        </div>
      )}

      {/* Edit button */}
      <Button
        variant="ghost"
        size="sm"
        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity"
        onClick={() => onEdit(emp)}
        aria-label={t('common.edit')}
        data-testid={`employment-edit-${index}`}
      >
        <Pencil className="h-4 w-4" />
      </Button>
    </div>
  </div>
);

/**
 * EmploymentHistoryCard displays a contact's employment history
 * with company links, positions, dates, and current status indicators.
 * Records are displayed in reverse chronological order (most recent first).
 * Story 1.8: Added edit capability for employment records
 */
export const EmploymentHistoryCard: React.FC<EmploymentHistoryCardProps> = ({
  contactId,
  employment = [],
  t,
  onRefresh,
}) => {
  const [editingEmployment, setEditingEmployment] =
    useState<EmploymentData | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const handleEdit = (emp: EmploymentData) => {
    setEditingEmployment(emp);
    setIsEditModalOpen(true);
  };

  const handleEditModalClose = (open: boolean) => {
    setIsEditModalOpen(open);
    if (!open) setEditingEmployment(null);
  };

  const handleEditSuccess = () => {
    setIsEditModalOpen(false);
    setEditingEmployment(null);
    onRefresh?.();
  };

  const sortedEmployment = useMemo(
    () => sortEmployment(employment),
    [employment]
  );

  // Compute overlapping employment indices for concurrent badge display - Story 1.9
  const overlappingIndices = useMemo(
    () => findOverlappingEmployment(sortedEmployment),
    [sortedEmployment]
  );

  if (sortedEmployment.length === 0) {
    return (
      <Card data-testid="employment-history-card-empty">
        <CardHeader>
          <h2 className="text-lg font-semibold">
            {t('contacts.employmentHistory')}
          </h2>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Briefcase className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              {t('contacts.noEmploymentHistory')}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="employment-history-card">
      <CardHeader>
        <h2 className="text-lg font-semibold">
          {t('contacts.employmentHistory')}
        </h2>
      </CardHeader>
      <CardContent>
        {/* Timeline container - Story 1.9 */}
        <div className="relative space-y-4" data-testid="employment-timeline">
          {/* Vertical timeline line - only show if multiple entries */}
          {sortedEmployment.length > 1 && (
            <div
              className="absolute left-3 top-6 bottom-6 w-0.5 bg-border"
              aria-hidden="true"
              data-testid="employment-timeline-line"
            />
          )}

          {sortedEmployment.map((emp, index) => (
            <EmploymentRecord
              key={emp.relationId}
              emp={emp}
              index={index}
              t={t}
              onEdit={handleEdit}
              isOverlapping={overlappingIndices.has(index)}
            />
          ))}
        </div>

        {/* Story 56.2 (AC5) — point-in-time "as of <date>" employment read */}
        <EmploymentAsOfLookup contactId={contactId} t={t} />
      </CardContent>
      {editingEmployment && (
        <EmploymentEditModal
          open={isEditModalOpen}
          onOpenChange={handleEditModalClose}
          employment={editingEmployment}
          contactId={contactId}
          onSuccess={handleEditSuccess}
          t={t}
        />
      )}
    </Card>
  );
};
