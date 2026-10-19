// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyTab Component
 * Extracted from ContactDetail.tsx for ESLint max-lines compliance
 *
 * Displays company information, employment history, and connection network
 */

import React, { useCallback } from 'react';
import { Building2, UserPlus } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { EmploymentHistoryCard, CoworkersCard } from '../Employment';
import { ContactConnectionsSection } from '../Connections';
import { CompanyDetailsCard } from './CompanyDetailsCard';
import { useUIStore } from '../../stores/uiStore';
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
  /** Opens the page-level LinkCompanyDialog (Story 49.3 lifted its state to the page). */
  onLinkCompany: () => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export const CompanyTab: React.FC<CompanyTabProps> = ({
  contactId,
  contact,
  company,
  employment,
  employmentHistory,
  onRefresh,
  onLinkCompany,
  t,
}) => {
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );
  const switchToGraph = useUIStore((state) => state.switchToGraph);

  // "Select a contact, quickly see their company + coworkers" — jumps to
  // graph mode focused on this contact (2-hop: contact -> company -> coworkers).
  const handleViewInGraph = useCallback(() => {
    setGraphCenterEntity(contactId);
    switchToGraph();
  }, [contactId, setGraphCenterEntity, switchToGraph]);

  return (
    <div className="space-y-6">
      {company ? (
        <CompanyDetailsCard
          contact={contact}
          company={company}
          employment={employment}
          onChangeCompany={onLinkCompany}
          onViewInGraph={handleViewInGraph}
          t={t}
        />
      ) : (
        <EmptyState
          icon={Building2}
          title={t('contacts.noCompanyAssociated')}
          description={t('contacts.noCompanyDescription')}
          action={{
            label: t('contacts.linkToCompany'),
            onClick: onLinkCompany,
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

      {/* Coworkers — quickly see who else currently works at this contact's company */}
      {company && (
        <CoworkersCard
          contactId={contactId}
          companyId={company.id}
          companyName={company.name}
          t={t}
        />
      )}

      {/* Connection Network - Story 3.6: Explore 2nd and 3rd Degree Connections */}
      <ContactConnectionsSection contactId={contactId} t={t} />
    </div>
  );
};

export default CompanyTab;
