// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Building2 } from 'lucide-react';
import { useTranslation } from '../hooks';
import { analyticsService } from '../services/AnalyticsService';
import { useUnifiedData } from '../hooks/domain/useUnifiedData';
import { useRecentEntities } from '../hooks/domain/useRecentEntities';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { RecentEntitiesList } from '../components/Recent/RecentEntitiesList';
import { PageHeader } from '../components/molecules/PageHeader';
import StatCard from '../components/molecules/StatCard';

interface DashboardMetrics {
  totalContacts: number;
  totalCompanies: number;
}

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { tDashboard, tNavigation } = useTranslation();

  // Track dashboard page view on mount
  useEffect(() => {
    analyticsService.trackPageView('dashboard');
  }, []);

  // Use recent entities hook for top 10 most recently modified contacts and companies
  const { entities: recentEntities, loading, error } = useRecentEntities(10);

  // Use unified data interface for contacts count (limit: 1 to avoid loading all entities)
  const { data: contactsData, meta: contactsMeta } = useUnifiedData({
    entityType: 'contact',
    operation: 'get',
    limit: 1,
    offset: 0,
  });

  // Use unified data interface for companies count
  const { data: companiesData, meta: companiesMeta } = useUnifiedData({
    entityType: 'company',
    operation: 'get',
    limit: 1,
    offset: 0,
  });

  // Calculate metrics from pagination metadata (total count from backend)
  // Use nullish coalescing (??) so total:0 is preserved; fall back to data.length if meta is missing
  const metrics: DashboardMetrics = {
    totalContacts: contactsMeta?.total ?? contactsData?.length ?? 0,
    totalCompanies: companiesMeta?.total ?? companiesData?.length ?? 0,
  };

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="container mx-auto px-4 pb-8">
      <PageHeader
        title={tDashboard('title')}
        description={tDashboard('description')}
      />

      <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <StatCard
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          value={metrics.totalContacts}
          label={tDashboard('totalContacts')}
          onClick={() => navigate('/contacts')}
          data-testid="stat-contacts"
        />
        <StatCard
          icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
          value={metrics.totalCompanies}
          label={tNavigation('companies')}
          onClick={() => navigate('/companies')}
          data-testid="stat-companies"
        />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <div>
          <div className="rounded-[var(--radius-md)] bg-background">
            <div className="flex items-center justify-between p-4">
              <h3 className="text-[15px] font-medium text-foreground">
                {tDashboard('recentActivity')}
              </h3>
              <Link
                to="/contacts"
                className="text-xs text-action-primary hover:text-action-primary/80 transition-colors"
              >
                {tNavigation('contacts')}
              </Link>
            </div>

            <RecentEntitiesList
              entities={recentEntities}
              data-testid="dashboard-recent-entities"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
