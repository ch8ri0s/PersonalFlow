// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Building2, ShieldAlert, ListChecks } from 'lucide-react';
import { useTranslation } from '../hooks';
import { analyticsService } from '../services/AnalyticsService';
import { useRecentEntities } from '../hooks/domain/useRecentEntities';
import { useStaleContactsCount } from '../hooks/domain/useStaleContactsCount';
import { useGapReviewCount } from '../hooks/domain/useGapReviewCount';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { RecentEntitiesList } from '../components/Recent/RecentEntitiesList';
import { PageHeader } from '../components/molecules/PageHeader';
import StatCard from '../components/molecules/StatCard';
import { DueTasksCard } from '../components/tasks/DueTasksCard';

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

  // Use recent entities hook — also provides total counts, eliminating separate count queries
  const {
    entities: recentEntities,
    loading,
    error,
    totalContacts,
    totalCompanies,
  } = useRecentEntities(10);

  // Story 55.3: live count of contacts unverified 6+ months (incl. never).
  // On error, `count` falls back to 0 — which would read as a misleading
  // "no stale contacts". Surface the error so the tile shows a neutral "—".
  const { count: staleContactsCount, error: staleContactsError } =
    useStaleContactsCount();

  // Story 49.5: contacts with open profile gaps, a different signal from
  // verification staleness; the tile opens the Re-check Queue's What to Fix tab.
  const { count: gapContactsCount, error: gapContactsError } =
    useGapReviewCount();

  const metrics: DashboardMetrics = {
    totalContacts,
    totalCompanies,
  };

  // A count close to the total says little on its own ("2337" of 2338
  // contacts); the share makes the tile readable at a glance.
  const shareOfContacts = (count: number | null): string | undefined =>
    count === null || totalContacts <= 0
      ? undefined
      : tDashboard('shareOfContacts', {
          percent: Math.min(100, Math.round((count / totalContacts) * 100)),
        });

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="container mx-auto px-4 pb-8">
      <PageHeader
        title={tDashboard('title')}
        description={tDashboard('description')}
      />

      <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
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
        <StatCard
          icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
          value={
            staleContactsError ? (
              <span
                role="img"
                aria-label={tDashboard('unverifiedContactsUnavailable')}
              >
                —
              </span>
            ) : (
              staleContactsCount
            )
          }
          label={tDashboard('unverifiedContacts')}
          hint={shareOfContacts(staleContactsError ? null : staleContactsCount)}
          onClick={() => navigate('/contacts?stale=1')}
          data-testid="stat-unverified-contacts"
        />
        <StatCard
          icon={<ListChecks className="h-6 w-6" aria-hidden="true" />}
          value={
            gapContactsCount ?? (
              <span
                role="img"
                aria-label={tDashboard(
                  gapContactsError ? 'profileGapsUnavailable' : 'loadingData'
                )}
              >
                —
              </span>
            )
          }
          label={tDashboard('profileGaps')}
          hint={shareOfContacts(gapContactsCount)}
          onClick={() => navigate('/recheck-queue?tab=what-to-fix')}
          data-testid="stat-profile-gaps"
        />
      </div>

      <div className="mb-8">
        <DueTasksCard />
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
                className="text-xs text-primary hover:text-primary/80 transition-colors underline"
              >
                {tDashboard('viewAllContacts')}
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
