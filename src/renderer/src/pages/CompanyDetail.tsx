// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyDetailView } from '../components/CompanyDetail/CompanyDetailView';
import { ContactModals } from './contacts/ContactModals';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { useCompanyDetail } from '../hooks';
import { logger } from '../utils/logger';
import type { Contact } from '../types';

const CompanyDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const goToCompanies = useCallback(() => navigate('/companies'), [navigate]);

  // Use custom hook for all data fetching and state management
  const {
    company,
    setCompany,
    contacts,
    currentContacts,
    formerContacts,
    totalCurrent,
    totalFormer,
    notes,
    isLoading,
    isLoadingNotes,
    error,
    refetch,
    refetchNotes,
    handleDelete,
    handleAddContact,
    showAddContactModal,
    setShowAddContactModal,
  } = useCompanyDetail(id, { onDeleted: goToCompanies });

  const handleCloseAddContactModal = useCallback(() => {
    setShowAddContactModal(false);
  }, [setShowAddContactModal]);

  // Stub handlers required by ContactModals (actual creation handled inside)
  const handleCreateContact = useCallback(
    async (_data: Partial<Contact>) => {},
    []
  );
  const handleUpdateContact = useCallback(
    async (_id: string, _data: Partial<Contact>) => {},
    []
  );

  // Show error state if there's an error
  if (error && !isLoading) {
    return (
      <div data-testid="page-company-detail-error">
        <ErrorState
          title={t('companies.errorLoadingDetails')}
          message={t('companies.errorOccurred')}
          error={error}
          onRetry={refetch}
          onBack={() => navigate('/companies')}
          showDetails={process.env.NODE_ENV === 'development'}
        />
      </div>
    );
  }

  return (
    <ErrorBoundary
      onError={(error, errorInfo) => {
        logger.error('CompanyDetail ErrorBoundary caught error', {
          error: error.message,
          componentStack: errorInfo.componentStack,
        });
      }}
    >
      <div data-testid="page-company-detail">
        <CompanyDetailView
          company={company}
          setCompany={setCompany}
          contacts={contacts}
          currentContacts={currentContacts}
          formerContacts={formerContacts}
          totalCurrent={totalCurrent}
          totalFormer={totalFormer}
          notes={notes}
          isLoading={isLoading}
          isLoadingNotes={isLoadingNotes}
          onDelete={handleDelete}
          onAddContact={handleAddContact}
          onNotesRefresh={refetchNotes}
        />
        <ContactModals
          showAddModal={showAddContactModal}
          showEditModal={false}
          editingContact={null}
          submitting={false}
          onCloseModals={handleCloseAddContactModal}
          onCreateContact={handleCreateContact}
          onUpdateContact={handleUpdateContact}
          refetch={refetch}
          initialContactData={company ? { company: company.name } : undefined}
        />
      </div>
    </ErrorBoundary>
  );
};

export default CompanyDetail;
