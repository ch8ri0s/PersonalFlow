// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { useLinkedInSearch } from './useLinkedInSearch';
import { useEnhancementSteps } from './useEnhancementSteps';
import { useLinkedInEventListeners } from './useLinkedInEventListeners';
import { useFieldSelection } from './useFieldSelection';
import { useAcceptAllHandler } from './useAcceptAllHandler';
import type { Contact } from '../../../types/contacts';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface UseEnhancementSidebarStateOptions {
  open: boolean;
  contact: Contact;
  enrichedContact: Contact | undefined;
  enhancementResults: EnhancementResult[];
  onAccept: (contact: Contact) => void;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
}

export function useEnhancementSidebarState(
  options: UseEnhancementSidebarStateOptions
) {
  const {
    open,
    contact,
    enrichedContact,
    enhancementResults,
    onAccept,
    onFieldAccept,
    onFieldReject,
  } = options;

  const [activeTab, setActiveTab] = useState<
    'search' | 'browser' | 'suggested' | 'relationships' | 'raw'
  >('search');

  const [confirmationStep, setConfirmationStep] = useState<
    'search' | 'confirm' | 'scraping' | 'complete'
  >('search');

  const linkedInSearch = useLinkedInSearch();
  const steps = useEnhancementSteps(confirmationStep);
  const fieldSelection = useFieldSelection(onFieldAccept, onFieldReject);

  const handleAcceptAll = useAcceptAllHandler({
    contact,
    enrichedContact,
    enhancementResults,
    acceptedFields: fieldSelection.acceptedFields,
    rejectedFields: fieldSelection.rejectedFields,
    setAcceptedFields: fieldSelection.setAcceptedFields,
    onAccept,
  });

  useEffect(() => {
    if (contact && open) {
      const query =
        `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
      linkedInSearch.setSearchQuery(query);
    }
  }, [contact, open, linkedInSearch]);

  useLinkedInEventListeners({
    open,
    enhancementInProgress: linkedInSearch.enhancementInProgress,
    onProgress: linkedInSearch.addProgress,
    onDebugInfo: linkedInSearch.updateDebugInfo,
    onProfileCandidates: (candidates) => {
      linkedInSearch.setProfileCandidates(candidates);
      setConfirmationStep('confirm');
      setActiveTab('search');
    },
  });

  return {
    activeTab,
    setActiveTab,
    confirmationStep,
    setConfirmationStep,
    linkedInSearch,
    steps,
    fieldSelection,
    handleAcceptAll,
  };
}
