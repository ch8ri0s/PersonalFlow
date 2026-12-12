// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Contacts Page
 *
 * One CSV file runs the CSV wizard; vCard files run `VCardImportFlow`. The
 * flow itself is `ContactImportFlow` (Story 93.5), shared with the
 * onboarding import dialog; the page keeps its header and history view.
 * Feature: 001-csv-bulk-import (T033-T036)
 * Story: 10.1 - Import Contacts from CSV; 90.1 - Import vCard files;
 * 90.2 - export steps at the top until a file is chosen (expanded off macOS)
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '../hooks';
import { ArrowLeft, History } from 'lucide-react';
import { PageHeader } from '../components/molecules/PageHeader';
import { Button } from '../ui';
import { ContactImportFlow } from '../components/BulkImport/ContactImportFlow';
import { ImportHistory } from '../components/BulkImport/ImportHistory';

const ImportContacts: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [showHistory, setShowHistory] = useState(false);

  if (showHistory) {
    return <ImportHistory onClose={() => setShowHistory(false)} />;
  }

  return (
    <div
      className="container mx-auto px-4 pb-8"
      data-testid="page-import-contacts"
    >
      <PageHeader
        title={t('bulkImport.pageTitle')}
        description={t('bulkImport.pageDescription')}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/contacts')}
              data-testid="page-import-contacts-back-button"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              {t('bulkImport.backToContacts')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowHistory(true)}
              data-testid="page-import-contacts-history-button"
            >
              <History className="w-4 h-4 mr-2" />
              {t('bulkImport.viewHistory')}
            </Button>
          </div>
        }
        data-testid="page-import-contacts-header"
      />

      <div className="mt-6">
        <ContactImportFlow onViewContacts={() => navigate('/contacts')} />
      </div>
    </div>
  );
};

export default ImportContacts;
