/**
 * CompanyTab Component
 * Extracted from ContactDetail.tsx for ESLint max-lines compliance
 *
 * Displays company information, employment history, and connection network
 */

import React, { useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Building2,
  Briefcase,
  UserPlus,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Badge,
} from '../../ui';
import { EmptyState } from '../ui/EmptyState';
import { EmploymentHistoryCard } from '../Employment';
import { ContactConnectionsSection } from '../Connections';
import { LinkCompanyDialog } from './LinkCompanyDialog';
import type { EmploymentData } from '../Employment';
import type { Company } from '../../types/entities';
import type { Contact } from '../../types/contacts';

interface CompanyTabProps {
  contactId: string;
  contact: Contact;
  company: Company | null;
  employment: (EmploymentData & { company?: Company }) | null;
  employmentHistory: EmploymentData[];
  onRefresh: () => Promise<void>;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export const CompanyTab: React.FC<CompanyTabProps> = ({
  contactId,
  contact,
  company,
  employment,
  employmentHistory,
  onRefresh,
  t,
}) => {
  const navigate = useNavigate();
  const [isLinkDialogOpen, setIsLinkDialogOpen] = useState(false);

  const handleOpenLinkDialog = useCallback(() => {
    setIsLinkDialogOpen(true);
  }, []);

  return (
    <div className="space-y-6">
      {company ? (
        <Card data-testid="contact-company-card">
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {t('contacts.companyDetails')}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/companies/${company.id}`)}
                data-testid="contact-company-view-profile-button"
                aria-label={t('contacts.viewFullProfile')}
              >
                {t('contacts.viewFullProfile')}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className="flex items-start space-x-3"
              data-testid="contact-company-name"
            >
              <Building2
                className="h-5 w-5 text-muted-foreground mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  {t('contacts.companyName')}
                </p>
                <Link
                  to={`/companies/${company.id}`}
                  className="text-lg font-semibold text-primary hover:underline"
                  data-testid="contact-company-link"
                >
                  {company.name}
                </Link>
              </div>
            </div>

            {(employment?.position || contact.jobTitle) && (
              <div
                className="flex items-start space-x-3"
                data-testid="contact-company-position"
              >
                <Briefcase
                  className="h-5 w-5 text-muted-foreground mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    {t('contacts.position')}
                  </p>
                  <p className="text-sm">
                    {employment?.position || contact.jobTitle}
                  </p>
                </div>
              </div>
            )}

            {company.industry && (
              <div data-testid="contact-company-industry">
                <p className="text-sm font-medium text-muted-foreground mb-2">
                  {t('companies.industry')}
                </p>
                <Badge variant="secondary">{company.industry}</Badge>
              </div>
            )}

            {company.description && (
              <div data-testid="contact-company-description">
                <p className="text-sm font-medium text-muted-foreground mb-2">
                  {t('contacts.about')}
                </p>
                <p className="text-sm text-muted-foreground">
                  {company.description}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon={Building2}
          title={t('contacts.noCompanyAssociated')}
          description={t('contacts.noCompanyDescription')}
          action={{
            label: t('contacts.linkToCompany'),
            onClick: handleOpenLinkDialog,
            icon: UserPlus,
          }}
          size="md"
          data-testid="contact-no-company-empty-state"
        />
      )}

      {/* Employment History Card - Story 1.8: Added onRefresh for edit capability */}
      <EmploymentHistoryCard
        contactId={contactId}
        employment={employmentHistory}
        t={t}
        onRefresh={onRefresh}
      />

      {/* Connection Network - Story 3.6: Explore 2nd and 3rd Degree Connections */}
      <ContactConnectionsSection
        contactId={contactId}
        t={t}
      />

      {/* Link to Company Dialog */}
      <LinkCompanyDialog
        open={isLinkDialogOpen}
        onOpenChange={setIsLinkDialogOpen}
        contactId={contactId}
        onLinked={onRefresh}
        t={t}
      />
    </div>
  );
};

export default CompanyTab;
