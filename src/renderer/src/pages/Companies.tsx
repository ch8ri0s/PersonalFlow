// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import { VirtualizedCompaniesTable } from '../components/CompaniesTable';
import { Button } from '../ui';
import { Brain, Loader2, Plus } from 'lucide-react';
import { useTranslation, usePostHogAnalytics } from '../hooks';
import { logger } from '../utils/logger';
import { PageHeader } from '../components/molecules/PageHeader';
import { TableCard } from '../components/organisms/TableCard';
import { useCompaniesLogic } from './companies/useCompaniesLogic';
import { CompanyModal } from '../components/CompanyModal';

const Companies: React.FC = () => {
  const { tCompanies, tCommon } = useTranslation();
  const { trackPageView } = usePostHogAnalytics();

  // Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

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

  // Handle company creation success
  const handleCreateSuccess = useCallback(() => {
    logger.debug('Company created successfully, refreshing list');
    refetch();
  }, [refetch]);

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto" data-testid="page-companies">
      <PageHeader
        title={tCompanies('title')}
        description={tCompanies('description')}
        actions={
          <div className="flex gap-2">
            <Button
              onClick={() => setIsCreateModalOpen(true)}
              className="h-9 px-4"
              data-testid="page-companies-create-button"
            >
              <Plus className="h-4 w-4 mr-2" />
              {tCommon('create')}
            </Button>
            <Button
              onClick={handleAIRefresh}
              disabled={isProcessingAI}
              variant="outline"
              className="h-9 px-4"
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
          </div>
        }
        data-testid="page-companies-header"
      />

      <CompanyModal
        open={isCreateModalOpen}
        onOpenChange={setIsCreateModalOpen}
        onSuccess={handleCreateSuccess}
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
