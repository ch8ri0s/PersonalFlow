// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useMemo } from 'react';
import type { Contact } from '../../types/contacts';
import { Relationship } from './RelationshipDiscovery';
import { useEnhancementSidebarState } from './hooks/useEnhancementSidebarState';
import { EnhancementSidebarLayout } from './components/EnhancementSidebarLayout';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface EnhancedEnhancementSidebarProps {
  open: boolean;
  onClose: () => void;
  contact: Contact;
  enrichedContact?: Contact;
  enhancementResults?: EnhancementResult[];
  relationships?: Relationship[];
  rawAIOutput?: string;
  loading?: boolean;
  currentStep?: string;
  progress?: number;
  onAccept: (enriched: Contact) => void;
  onReject: () => void;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  autoEnhance?: boolean;
  'data-testid'?: string;
}

const getContactDisplayName = (contact: Contact): string =>
  `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'Contact';

export const EnhancedEnhancementSidebar: React.FC<
  EnhancedEnhancementSidebarProps
> = (props) => {
  const {
    open,
    onClose,
    contact,
    enrichedContact,
    enhancementResults = [],
    relationships = [],
    rawAIOutput,
    loading = false,
    onAccept,
    onReject,
    onFieldAccept,
    onFieldReject,
    onViewGraph,
    onSaveRelationship,
    onIgnoreRelationship,
    'data-testid': dataTestId,
  } = props;

  const state = useEnhancementSidebarState({
    open,
    contact,
    enrichedContact,
    enhancementResults,
    onAccept,
    onFieldAccept,
    onFieldReject,
  });

  const handleSearch = useCallback(() => {
    state.setConfirmationStep('search');
    state.linkedInSearch.performLinkedInSearch();
  }, [state]);

  const handleSelectProfile = useCallback(
    (profile: any) => {
      state.setConfirmationStep('scraping');
      state.linkedInSearch.confirmProfileSelection(profile);
    },
    [state]
  );

  const contactName = useMemo(() => getContactDisplayName(contact), [contact]);

  if (!open) return null;

  return (
    <EnhancementSidebarLayout
      open={open}
      onClose={onClose}
      title={`Enhance ${contactName}`}
      activeTab={state.activeTab}
      onTabChange={state.setActiveTab}
      profileCandidatesCount={state.linkedInSearch.profileCandidates.length}
      enhancementResultsCount={enhancementResults.length}
      relationshipsCount={relationships.length}
      confirmationStep={state.confirmationStep}
      steps={state.steps}
      searchInProgress={state.linkedInSearch.searchInProgress}
      enhancementInProgress={state.linkedInSearch.enhancementInProgress}
      scrapingProgress={state.linkedInSearch.scrapingProgress}
      searchQuery={state.linkedInSearch.searchQuery}
      onSearchQueryChange={state.linkedInSearch.setSearchQuery}
      onSearch={handleSearch}
      profileCandidates={state.linkedInSearch.profileCandidates}
      onSelectProfile={handleSelectProfile}
      selectedProfile={state.linkedInSearch.selectedProfile}
      onManualReset={state.linkedInSearch.handleManualReset}
      debugInfo={state.linkedInSearch.debugInfo}
      contactId={contact.id}
      loading={loading}
      enhancementResults={enhancementResults}
      acceptedFields={state.fieldSelection.acceptedFields}
      rejectedFields={state.fieldSelection.rejectedFields}
      onFieldAccept={state.fieldSelection.handleFieldAccept}
      onFieldReject={state.fieldSelection.handleFieldReject}
      relationships={relationships}
      rawAIOutput={rawAIOutput}
      onViewGraph={onViewGraph}
      onSaveRelationship={onSaveRelationship}
      onIgnoreRelationship={onIgnoreRelationship}
      onAcceptAll={state.handleAcceptAll}
      onReject={onReject}
      dataTestId={dataTestId}
    />
  );
};

export default EnhancedEnhancementSidebar;
