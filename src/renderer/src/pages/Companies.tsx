import React, { useEffect } from 'react';
import { VirtualizedCompaniesTable } from '../components/CompaniesTable';
import { Button } from '../ui';
import { Brain, Loader2 } from 'lucide-react';
import { useTranslation, usePostHogAnalytics } from '../hooks';
import { logger } from '../utils/logger';
import { PageHeader } from '../components/molecules/PageHeader';
import { TableCard } from '../components/organisms/TableCard';
import { useCompaniesLogic } from './companies/useCompaniesLogic';

const Companies: React.FC = () => {
  const { tCompanies } = useTranslation();
  const { trackPageView } = usePostHogAnalytics();

  // Use unified companies logic hook (aligned with useContactsLogic pattern)
  const {
    companies,
    loading,
    error,
    isProcessingAI,
    handleAIRefresh,
    refetch,
  } = useCompaniesLogic();

  // Track page view on mount
  useEffect(() => {
    trackPageView('/companies', {
      source: 'companies_overview',
    });
    logger.debug('Companies page viewed');
  }, [trackPageView]);

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto" data-testid="page-companies">
      <PageHeader
        title={tCompanies('title')}
        description={tCompanies('description')}
        actions={
          <Button
            onClick={handleAIRefresh}
            disabled={isProcessingAI}
            className="h-9 px-4 bg-blue-primary hover:bg-blue-primary/90 text-blue-primary-foreground"
            data-testid="page-companies-ai-process-button"
          >
            {isProcessingAI ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Brain className="h-4 w-4 mr-2" />
            )}
            {isProcessingAI
              ? tCompanies('processing')
              : tCompanies('processContacts')}
          </Button>
        }
        data-testid="page-companies-header"
      />

      <TableCard
        title=""
        elevation="sm"
        aria-label="Companies table"
        contentId="companies-table"
        data-testid="page-companies-table-card"
      >
        <VirtualizedCompaniesTable
          companies={companies}
          isLoading={loading}
          error={error}
          onRetry={refetch}
          data-testid="page-companies-table"
        />
      </TableCard>
    </div>
  );
};

export default Companies;
