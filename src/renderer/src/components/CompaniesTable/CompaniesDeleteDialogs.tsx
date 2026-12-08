// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

import { CompanyDeleteDialog } from '../CompanyDetail/CompanyDeleteDialog';
import type { useCompaniesDeleteFlow } from './hooks/useCompaniesDeleteFlow';

interface CompaniesDeleteDialogsProps {
  del: ReturnType<typeof useCompaniesDeleteFlow>;
}

/** Confirmation dialogs for the table's row delete and bulk delete. */
export const CompaniesDeleteDialogs: React.FC<CompaniesDeleteDialogsProps> = ({
  del,
}) => (
  <>
    <CompanyDeleteDialog
      open={del.isSingleOpen}
      onOpenChange={(open) => {
        if (!open) del.closeSingle();
      }}
      companies={del.singleCompanies}
      linkedContactCount={del.singleContactCount}
      onConfirm={del.confirmSingle}
      isDeleting={del.isDeleting}
    />
    <CompanyDeleteDialog
      open={del.isBulkOpen}
      onOpenChange={(open) => {
        if (!open) del.closeBulk();
      }}
      companies={del.bulkCompanies}
      linkedContactCount={del.bulkContactCount}
      onConfirm={del.confirmBulk}
      isDeleting={del.isDeleting}
    />
  </>
);
