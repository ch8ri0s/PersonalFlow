// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui';
import type { CompanyDeleteImpact } from './useCompanyDeleteImpact';

/** Impact line: relations (contacts incl. former, other links) that go with the company. */
const ImpactMessage: React.FC<{
  impact: CompanyDeleteImpact;
  isBulk: boolean;
}> = ({ impact, isBulk }) => {
  const { t } = useTranslation();
  if (impact.status === 'loading') {
    return (
      <p
        className="flex items-center gap-2 text-muted-foreground"
        data-testid="company-delete-impact-loading"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {t('companies.deleteImpactLoading')}
      </p>
    );
  }
  if (impact.status === 'unavailable') {
    return (
      <p
        className="text-muted-foreground"
        data-testid="company-delete-impact-unavailable"
      >
        {t('companies.deleteImpactUnavailable')}
      </p>
    );
  }
  if (impact.relationCount === 0) {
    return (
      <p
        className="text-muted-foreground"
        data-testid="company-delete-no-linked-contacts"
      >
        {t('companies.deleteNoLinks')}
      </p>
    );
  }
  return (
    <div
      className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3"
      data-testid="company-delete-linked-contacts"
    >
      <AlertTriangle
        className="h-4 w-4 mt-0.5 flex-shrink-0 text-destructive"
        aria-hidden="true"
      />
      <span>
        {t(isBulk ? 'companies.deleteLinksBulk' : 'companies.deleteLinks', {
          count: impact.relationCount,
        })}
      </span>
    </div>
  );
};

interface CompanyDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Companies about to be deleted (one for a single delete). */
  companies: Array<{ id: string; name: string }>;
  /** What the delete removes (see `useCompanyDeleteImpact`). */
  impact: CompanyDeleteImpact;
  /** Runs the delete; the dialog stays open until it settles. */
  onConfirm: () => void | Promise<void>;
  isDeleting?: boolean;
}

/**
 * Confirmation for deleting one or several companies. Shared by the company
 * detail page and the companies table (row action + bulk action). Shows the
 * impact — contacts linked to the company lose that link but are kept.
 */
export const CompanyDeleteDialog: React.FC<CompanyDeleteDialogProps> = ({
  open,
  onOpenChange,
  companies,
  impact,
  onConfirm,
  isDeleting = false,
}) => {
  const { t } = useTranslation();
  const isBulk = companies.length > 1;

  // preventDefault: Radix closes an AlertDialog on action click; keep it open
  // until the delete settles so a failure is visible and a double-click inert.
  const handleConfirm = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isDeleting) return;
    void onConfirm();
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="company-delete-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isBulk
              ? t('companies.deleteCompaniesTitle', { count: companies.length })
              : t('companies.deleteCompany')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isBulk
              ? t('companies.deleteBulkConfirmation', {
                  count: companies.length,
                })
              : t('companies.deleteConfirmation', {
                  name: companies[0]?.name ?? '',
                })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {isBulk && (
          <ul
            className="max-h-32 overflow-y-auto text-sm text-muted-foreground list-disc pl-5"
            data-testid="company-delete-names"
          >
            {companies.map((company) => (
              <li key={company.id}>{company.name}</li>
            ))}
          </ul>
        )}
        <div
          role="status"
          className="text-sm"
          data-testid="company-delete-impact"
          data-impact-status={impact.status}
        >
          <ImpactMessage impact={impact} isBulk={isBulk} />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={isDeleting}
            data-testid="company-delete-cancel"
          >
            {t('common.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="company-delete-confirm"
          >
            {isDeleting ? t('common.deleting') : t('common.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
