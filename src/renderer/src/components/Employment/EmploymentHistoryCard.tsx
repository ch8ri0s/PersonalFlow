import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, Badge, Button } from '../../ui';
import {
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  Pencil,
} from 'lucide-react';
import { EmploymentEditModal } from './EmploymentEditModal';

/**
 * Employment data structure from contact:getDetail endpoint
 * Story 1.8: Added relationId for edit capability
 */
export interface EmploymentData {
  relationId: string;
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
}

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
  // State for edit modal
  const [editingEmployment, setEditingEmployment] =
    useState<EmploymentData | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Handle edit button click
  const handleEdit = (emp: EmploymentData) => {
    setEditingEmployment(emp);
    setIsEditModalOpen(true);
  };

  // Handle modal close
  const handleEditModalClose = (open: boolean) => {
    setIsEditModalOpen(open);
    if (!open) {
      setEditingEmployment(null);
    }
  };

  // Handle successful edit
  const handleEditSuccess = () => {
    setIsEditModalOpen(false);
    setEditingEmployment(null);
    onRefresh?.();
  };

  // Sort employment by start date descending (most recent first)
  // Current employment always comes first
  const sortedEmployment = useMemo(() => {
    return [...employment].sort((a, b) => {
      // Current employment always first
      if (a.isCurrent && !b.isCurrent) return -1;
      if (!a.isCurrent && b.isCurrent) return 1;

      // Then sort by start date descending
      const dateA = a.startDate ? new Date(a.startDate).getTime() : 0;
      const dateB = b.startDate ? new Date(b.startDate).getTime() : 0;
      return dateB - dateA;
    });
  }, [employment]);

  /**
   * Format date for display
   */
  const formatDate = (dateString?: string): string => {
    if (!dateString) return '';
    try {
      return new Date(dateString).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
      });
    } catch {
      return dateString;
    }
  };

  /**
   * Get date range display string
   */
  const getDateRange = (emp: EmploymentData): string => {
    const start = formatDate(emp.startDate);
    if (emp.isCurrent) {
      return start
        ? `${start} - ${t('contacts.present')}`
        : t('contacts.present');
    }
    const end = formatDate(emp.endDate);
    if (start && end) return `${start} - ${end}`;
    if (start) return start;
    if (end) return `Until ${end}`;
    return '';
  };

  // Empty state when no employment history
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
      <CardContent className="space-y-4">
        {sortedEmployment.map((emp, index) => (
          <div
            key={`${emp.companyId}-${index}`}
            className="flex items-start space-x-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors group"
            data-testid={`employment-record-${index}`}
          >
            <Building2
              className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0"
              aria-hidden="true"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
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
                    {getDateRange(emp)}
                  </span>
                </div>
              )}
            </div>

            {/* Edit button - Story 1.8 */}
            <Button
              variant="ghost"
              size="sm"
              className="opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={() => handleEdit(emp)}
              aria-label={t('common.edit')}
              data-testid={`employment-edit-${index}`}
            >
              <Pencil className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </CardContent>

      {/* Edit Employment Modal - Story 1.8 */}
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
