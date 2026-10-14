// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle,
  Users,
  Building2,
  Link2,
  ArrowRight,
  Mail,
  UserPlus,
  Globe,
} from 'lucide-react';
import { LinkedInIcon } from '../../components/icons/LinkedInIcon';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { useUIStore } from '../../stores/uiStore';

/**
 * Connection revelation data — companies with multiple contacts
 */
export interface ConnectionRevelation {
  company: string;
  count: number;
}

/**
 * Props for the internal stats display sections
 */
interface GmailStatsProps {
  contacts: number;
  companies: number;
  relationships: number;
  t: (key: string, params?: Record<string, unknown>) => string;
}

interface ManualStatsProps {
  contacts: number;
  t: (key: string, params?: Record<string, unknown>) => string;
}

interface ConnectionRevelationCardProps {
  connections: ConnectionRevelation[];
  t: (key: string, params?: Record<string, unknown>) => string;
}

interface NextStepsCardProps {
  t: (key: string, params?: Record<string, unknown>) => string;
}

/**
 * Gmail stats display — shows import statistics
 */
const GmailStats: React.FC<GmailStatsProps> = ({
  contacts,
  companies,
  relationships,
  t,
}) => (
  <div className="w-full max-w-md" data-testid="gmail-stats">
    <h2 className="text-xl font-semibold text-foreground mb-4 text-center">
      {t('onboarding.complete.gmailStats.title')}
    </h2>
    <div className="grid grid-cols-3 gap-4">
      <div
        className="flex flex-col items-center p-4 rounded-lg border border-border backdrop-blur-sm"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Users className="w-6 h-6 text-foreground mb-2" aria-hidden="true" />
        <span className="text-2xl font-bold text-foreground">{contacts}</span>
        <span className="text-xs text-muted-foreground text-center">
          {t('onboarding.complete.gmailStats.contacts', { count: contacts })}
        </span>
      </div>
      <div
        className="flex flex-col items-center p-4 rounded-lg border border-border backdrop-blur-sm"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Building2
          className="w-6 h-6 text-foreground mb-2"
          aria-hidden="true"
        />
        <span className="text-2xl font-bold text-foreground">{companies}</span>
        <span className="text-xs text-muted-foreground text-center">
          {t('onboarding.complete.gmailStats.companies', { count: companies })}
        </span>
      </div>
      <div
        className="flex flex-col items-center p-4 rounded-lg border border-border backdrop-blur-sm"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Link2 className="w-6 h-6 text-foreground mb-2" aria-hidden="true" />
        <span className="text-2xl font-bold text-foreground">
          {relationships}
        </span>
        <span className="text-xs text-muted-foreground text-center">
          {t('onboarding.complete.gmailStats.relationships', {
            count: relationships,
          })}
        </span>
      </div>
    </div>
  </div>
);

/**
 * Manual stats display — shows created contacts count
 */
const ManualStats: React.FC<ManualStatsProps> = ({ contacts, t }) => (
  <div className="w-full max-w-md" data-testid="manual-stats">
    <h2 className="text-xl font-semibold text-foreground mb-4 text-center">
      {t('onboarding.complete.manualStats.title')}
    </h2>
    <div
      className="flex items-center justify-center gap-3 p-6 rounded-lg border border-border backdrop-blur-sm"
      style={{ background: 'rgba(255, 255, 255, 0.65)' }}
    >
      <Users className="w-8 h-8 text-foreground" aria-hidden="true" />
      <span className="text-lg text-foreground">
        {contacts === 1
          ? t('onboarding.complete.manualStats.contacts', { count: contacts })
          : t('onboarding.complete.manualStats.contactsPlural', {
              count: contacts,
            })}
      </span>
    </div>
  </div>
);

/**
 * LinkedIn stats display — shows captured contacts
 */
interface LinkedInStatsProps {
  contacts: number;
  companies: number;
  t: (key: string, params?: Record<string, unknown>) => string;
}

const LinkedInStats: React.FC<LinkedInStatsProps> = ({
  contacts,
  companies,
  t,
}) => (
  <div className="w-full max-w-md" data-testid="linkedin-stats">
    <h2 className="text-xl font-semibold text-foreground mb-4 text-center">
      {t('onboarding.complete.linkedinStats.title')}
    </h2>
    <div className="grid grid-cols-2 gap-4">
      <div
        className="flex flex-col items-center p-4 rounded-lg border border-border backdrop-blur-sm"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Users className="w-6 h-6 text-foreground mb-2" aria-hidden="true" />
        <span className="text-2xl font-bold text-foreground">{contacts}</span>
        <span className="text-xs text-muted-foreground text-center">
          {t('onboarding.complete.linkedinStats.contacts', {
            count: contacts,
          })}
        </span>
      </div>
      <div
        className="flex flex-col items-center p-4 rounded-lg border border-border backdrop-blur-sm"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Building2
          className="w-6 h-6 text-foreground mb-2"
          aria-hidden="true"
        />
        <span className="text-2xl font-bold text-foreground">{companies}</span>
        <span className="text-xs text-muted-foreground text-center">
          {t('onboarding.complete.linkedinStats.companies', {
            count: companies,
          })}
        </span>
      </div>
    </div>
  </div>
);

/**
 * LinkedIn next steps card
 */
const LinkedInNextStepsCard: React.FC<NextStepsCardProps> = ({ t }) => (
  <div className="w-full max-w-md mt-6" data-testid="linkedin-next-steps">
    <h3 className="text-lg font-semibold text-foreground mb-3 text-center">
      {t('onboarding.complete.nextSteps.title')}
    </h3>
    <div className="space-y-2">
      <div
        className="flex items-center gap-3 p-3 rounded-lg border border-border"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <LinkedInIcon
          className="w-5 h-5 text-foreground flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-sm text-foreground">
          {t('onboarding.complete.linkedinNextSteps.keepBrowsing')}
        </span>
      </div>
      <div
        className="flex items-center gap-3 p-3 rounded-lg border border-border"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Mail
          className="w-5 h-5 text-foreground flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-sm text-foreground">
          {t('onboarding.complete.linkedinNextSteps.tryGmail')}
        </span>
      </div>
      <div
        className="flex items-center gap-3 p-3 rounded-lg border border-border"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Globe
          className="w-5 h-5 text-foreground flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-sm text-foreground">
          {t('onboarding.complete.nextSteps.exploreNetwork')}
        </span>
      </div>
    </div>
  </div>
);

/**
 * Connection revelation card — shows discovered company relationships
 */
const ConnectionRevelationCard: React.FC<ConnectionRevelationCardProps> = ({
  connections,
  t,
}) => {
  if (connections.length === 0) return null;

  return (
    <div className="w-full max-w-md mt-6" data-testid="connection-revelation">
      <h3 className="text-lg font-semibold text-foreground mb-3 text-center">
        {t('onboarding.complete.revelation.title')}
      </h3>
      <div className="space-y-2">
        {connections.map((connection) => (
          <div
            key={connection.company}
            className="flex items-center gap-3 p-3 rounded-lg border border-border"
            style={{ background: 'rgba(255, 255, 255, 0.65)' }}
          >
            <Building2
              className="w-5 h-5 text-foreground flex-shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm text-foreground">
              {t('onboarding.complete.revelation.sharedCompany', {
                count: connection.count,
                company: connection.company,
              })}
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground text-center mt-2">
        {t('onboarding.complete.revelation.exploreNetwork')}
      </p>
    </div>
  );
};

/**
 * Next steps card — shows suggestions for what to do next (manual path)
 */
const NextStepsCard: React.FC<NextStepsCardProps> = ({ t }) => (
  <div className="w-full max-w-md mt-6" data-testid="next-steps">
    <h3 className="text-lg font-semibold text-foreground mb-3 text-center">
      {t('onboarding.complete.nextSteps.title')}
    </h3>
    <div className="space-y-2">
      <div
        className="flex items-center gap-3 p-3 rounded-lg border border-border"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <UserPlus
          className="w-5 h-5 text-foreground flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-sm text-foreground">
          {t('onboarding.complete.nextSteps.addMore')}
        </span>
      </div>
      <div
        className="flex items-center gap-3 p-3 rounded-lg border border-border"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Mail
          className="w-5 h-5 text-foreground flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-sm text-foreground">
          {t('onboarding.complete.nextSteps.connectGmail')}
        </span>
      </div>
      <div
        className="flex items-center gap-3 p-3 rounded-lg border border-border"
        style={{ background: 'rgba(255, 255, 255, 0.65)' }}
      >
        <Globe
          className="w-5 h-5 text-foreground flex-shrink-0"
          aria-hidden="true"
        />
        <span className="text-sm text-foreground">
          {t('onboarding.complete.nextSteps.exploreNetwork')}
        </span>
      </div>
    </div>
  </div>
);

/**
 * OnboardingComplete page — renders OUTSIDE the AppShell (no sidebar, no header).
 * Shows completion stats and connection revelations based on onboarding path.
 *
 * URL params:
 * - path: 'gmail' | 'manual' — which onboarding path was taken
 * - contacts: number — count of contacts created/imported
 * - companies: number — count of companies detected (gmail path)
 * - relationships: number — count of relationships discovered (gmail path)
 * - connections: JSON string — array of ConnectionRevelation objects (gmail path)
 */
export const OnboardingComplete: React.FC = () => {
  // Exits into shell routes leave a stored Graph mode (Story 86.7).
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const { completeOnboarding } = useOnboarding();

  const path = searchParams.get('path') || 'manual';
  const contactsCount = parseInt(searchParams.get('contacts') || '0', 10);
  const companiesCount = parseInt(searchParams.get('companies') || '0', 10);
  const relationshipsCount = parseInt(
    searchParams.get('relationships') || '0',
    10
  );

  const connections: ConnectionRevelation[] = useMemo(() => {
    const raw = searchParams.get('connections');
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item: unknown): item is ConnectionRevelation =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Record<string, unknown>).company === 'string' &&
          typeof (item as Record<string, unknown>).count === 'number'
      );
    } catch {
      return [];
    }
  }, [searchParams]);

  const handleGoToDashboard = useCallback(async () => {
    try {
      await completeOnboarding();
    } catch {
      // Best-effort — navigate even if backend fails
    }
    navigateClassic('/dashboard');
  }, [completeOnboarding, navigateClassic]);

  const isGmail = path === 'gmail';
  const isLinkedIn = path === 'linkedin';

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ background: 'var(--gradient-hero)' }}
    >
      {/* Celebration header */}
      <div className="mb-8 text-center" data-testid="celebration-header">
        <div
          className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce"
          style={{ background: 'rgba(30, 61, 89, 0.08)' }}
        >
          <CheckCircle
            className="w-10 h-10 text-foreground"
            aria-hidden="true"
          />
        </div>
        <p className="text-sm font-medium text-muted-foreground mb-2">
          {t('onboarding.complete.celebration')}
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-foreground mb-2">
          {t('onboarding.complete.title')}
        </h1>
        <p className="text-muted-foreground text-lg max-w-md">
          {t('onboarding.complete.subtitle')}
        </p>
      </div>

      {/* Path-specific stats */}
      {isGmail ? (
        <>
          <GmailStats
            contacts={contactsCount}
            companies={companiesCount}
            relationships={relationshipsCount}
            t={t}
          />
          <ConnectionRevelationCard connections={connections} t={t} />
        </>
      ) : isLinkedIn ? (
        <>
          <LinkedInStats
            contacts={contactsCount}
            companies={companiesCount}
            t={t}
          />
          <LinkedInNextStepsCard t={t} />
        </>
      ) : (
        <>
          <ManualStats contacts={contactsCount} t={t} />
          <NextStepsCard t={t} />
        </>
      )}

      {/* Go to Dashboard CTA */}
      <div className="mt-10">
        <button
          onClick={handleGoToDashboard}
          data-testid="go-to-dashboard"
          className="inline-flex items-center gap-2 px-8 py-3 rounded-lg font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 text-white hover:opacity-90"
          style={{ background: '#FA9819' }}
        >
          {isGmail
            ? t('onboarding.complete.startExploring')
            : t('onboarding.complete.goToDashboard')}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default OnboardingComplete;
