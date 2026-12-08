// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import { CompanyDeleteDialog } from '../CompanyDetail/CompanyDeleteDialog';
import { useCompanyDeleteImpact } from '../CompanyDetail/useCompanyDeleteImpact';
import type { useCompaniesDeleteFlow } from './hooks/useCompaniesDeleteFlow';

interface CompaniesDeleteDialogsProps {
  del: ReturnType<typeof useCompaniesDeleteFlow>;
}

/** Confirmation dialogs for the table's row delete and bulk delete. */
export const CompaniesDeleteDialogs: React.FC<CompaniesDeleteDialogsProps> = ({
  del,
}) => {
  const singleImpact = useCompanyDeleteImpact(
    del.singleCompanies.map((c) => c.id),
    del.isSingleOpen
  );
  const bulkImpact = useCompanyDeleteImpact(
    del.bulkCompanies.map((c) => c.id),
    del.isBulkOpen
  );
  return (
    <>
      <CompanyDeleteDialog
        open={del.isSingleOpen}
        onOpenChange={(open) => {
          if (!open) del.closeSingle();
        }}
        companies={del.singleCompanies}
        impact={singleImpact}
        onConfirm={del.confirmSingle}
        isDeleting={del.isDeleting}
      />
      <CompanyDeleteDialog
        open={del.isBulkOpen}
        onOpenChange={(open) => {
          if (!open) del.closeBulk();
        }}
        companies={del.bulkCompanies}
        impact={bulkImpact}
        onConfirm={del.confirmBulk}
        isDeleting={del.isDeleting}
      />
    </>
  );
};
