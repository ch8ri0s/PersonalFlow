import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CompanyDetailView } from '../components/CompanyDetail/CompanyDetailView';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { useCompanyDetail } from '../hooks/useCompanyDetail';
import { logger } from '../utils/logger';

const CompanyDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();

  // Use custom hook for all data fetching and state management
  const {
    company,
    contacts,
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
      <ErrorState
        title={t('companies.errorLoadingDetails')}
        message={t('companies.errorOccurred')}
        error={error}
        onRetry={refetch}
        onBack={() => navigate('/companies')}
        showDetails={process.env.NODE_ENV === 'development'}
      />
    );
  }

  return (
    <ErrorBoundary
      onError={(error, errorInfo) => {
        logger.error('CompanyDetail ErrorBoundary caught error', {
          error: error.message,
          componentStack: errorInfo.componentStack
        });
      }}
    >
      <CompanyDetailView
        company={company}
        contacts={contacts}
        notes={notes}
        isLoading={isLoading}
        isLoadingNotes={isLoadingNotes}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onAddContact={handleAddContact}
        onNotesRefresh={refetchNotes}
      />
    </ErrorBoundary>
  );
};

export default CompanyDetail;
