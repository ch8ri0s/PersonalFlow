// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyTab Component
 * Extracted from ContactDetail.tsx for ESLint max-lines compliance
 *
 * Displays company information, employment history, and connection network
 */

import React, { useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { Building2, UserPlus } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { EmploymentHistoryCard, CoworkersCard } from '../Employment';
import { ContactConnectionsSection } from '../Connections';
import { LinkCompanyDialog } from './LinkCompanyDialog';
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
  const [isLinkDialogOpen, setIsLinkDialogOpen] = useState(false);
  const location = useLocation();
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );
  const switchToGraph = useUIStore((state) => state.switchToGraph);

  const handleOpenLinkDialog = useCallback(() => {
    setIsLinkDialogOpen(true);
  }, []);

  // "Select a contact, quickly see their company + coworkers" — jumps to
  // graph mode focused on this contact (2-hop: contact -> company -> coworkers).
  const handleViewInGraph = useCallback(() => {
    setGraphCenterEntity(contactId);
    switchToGraph(location.pathname);
  }, [contactId, location.pathname, setGraphCenterEntity, switchToGraph]);

  return (
    <div className="space-y-6">
      {company ? (
        <CompanyDetailsCard
          contact={contact}
          company={company}
          employment={employment}
          onChangeCompany={handleOpenLinkDialog}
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
