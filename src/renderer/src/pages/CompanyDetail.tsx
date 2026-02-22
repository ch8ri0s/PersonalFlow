import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyDetailView } from '../components/CompanyDetail/CompanyDetailView';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { useCompanyDetail } from '../hooks';
import { logger } from '../utils/logger';

const CompanyDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();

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
    handleEdit,
    handleDelete,
    handleAddContact,
  } = useCompanyDetail(id);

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
          onEdit={handleEdit}
          onDelete={handleDelete}
          onAddContact={handleAddContact}
          onNotesRefresh={refetchNotes}
        />
      </div>
    </ErrorBoundary>
  );
};

export default CompanyDetail;
