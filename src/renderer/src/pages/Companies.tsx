// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback } from 'react';
import { VirtualizedCompaniesTable } from '../components/CompaniesTable';
import { Button } from '../ui';
import { Plus } from 'lucide-react';
import { useTranslation } from '../hooks';
import { logger } from '../utils/logger';
import { PageHeader } from '../components/molecules/PageHeader';
import { TableCard } from '../components/organisms/TableCard';
import { useCompaniesLogic } from './companies/useCompaniesLogic';
import { CompanyModal } from '../components/CompanyModal';

const Companies: React.FC = () => {
  const { tCompanies, tCommon } = useTranslation();

  // Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Use unified companies logic hook (aligned with useContactsLogic pattern)
  const companiesLogic = useCompaniesLogic();
  const {
    companies,
    loading,
    error,
    refetch,
    totalCompanies,
    pagination,
    setPagination,
  } = companiesLogic;

  // Track page view on mount
  useEffect(() => {
    try {
      window.kg?.invoke('analytics:page', {
        page: '/companies',
        properties: { source: 'companies_overview' },
      });
    } catch {
      /* analytics must not crash the app */
    }
    logger.debug('Companies page viewed');
  }, []);

  // Handle company creation success
  const handleCreateSuccess = useCallback(() => {
    logger.debug('Company created successfully, refreshing list');
    refetch();
  }, [refetch]);

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto" data-testid="page-companies">
      <PageHeader
        title={`${tCompanies('tableTitle')} · ${totalCompanies}`}
        actions={
          <div className="flex gap-2">
            <Button
              onClick={() => setIsCreateModalOpen(true)}
              className="h-9 px-4 btn-action"
              data-testid="page-companies-create-button"
            >
              <Plus className="h-4 w-4 mr-2" />
              {tCommon('create')}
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
          totalCompanies={totalCompanies}
          serverPagination={pagination}
          onServerPaginationChange={setPagination}
          data-testid="page-companies-table"
        />
      </TableCard>
    </div>
  );
};

export default Companies;
