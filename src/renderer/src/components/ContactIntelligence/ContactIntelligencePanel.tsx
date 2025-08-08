import React, { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Alert, AlertDescription } from '../ui/alert';
import { Contact } from '../../types/contacts';
import { usePostHogAnalytics } from '../../hooks/usePostHogAnalytics';
import { logger } from '../../utils/logger';
import { withComponentErrorHandling } from '../../../../utils/errorHandling';
import DuplicateMergeModal from './DuplicateMergeModal';
import GmailContactModal from './GmailContactModal';
import UnifiedAddContactModal from '../UnifiedAddContactModal';
import { 
  sanitizeContactForLog, 
  sanitizeContactName, 
  sanitizeSearchQueryForLog 
} from '../../../../utils/piiSanitizer';

// Import decomposed components
import { DuplicateContactsPanel } from './DuplicateContactsPanel';
import { GmailSuggestionsPanel } from './GmailSuggestionsPanel';
import { ContactEnhancementPanel } from './ContactEnhancementPanel';
import { ProfileDataPanel } from './ProfileDataPanel';
import type { DuplicateContact, ContactIntelligenceState, PublicProfileData } from './types';

// Import shared ContactSuggestion interface
import type { ContactSuggestion as GmailContactSuggestion } from '../../../../types/shared/ContactSuggestion';

interface ContactIntelligencePanelProps {
  selectedContactId?: string;
}

const ContactIntelligencePanel: React.FC<ContactIntelligencePanelProps> = ({
  selectedContactId
}) => {
  const { trackEvent, isReady: isAnalyticsReady } = usePostHogAnalytics();
  
  // Safe analytics tracking function
  const safeTrackEvent = (eventName: string, properties?: Record<string, any>) => {
    if (isAnalyticsReady) {
      try {
        trackEvent(eventName, properties);
      } catch (error) {
        logger.debug('Analytics tracking failed (non-critical):', error as Error);
      }
    } else {
      logger.debug('Analytics not ready, event would be:', { eventName, properties });
    }
  };

  // Consolidated state using the types interface
  const [state, setState] = useState<ContactIntelligenceState>({
    // Duplicate detection state
    duplicates: [],
    isLoadingDuplicates: true,
    isScanning: false,
    mergeInProgress: null,
    scannedContactsCount: null,
    
    // Gmail suggestions state
    gmailSuggestions: [],
    isLoadingGmail: true,
    blacklistedGmailIds: new Set(),
    recentlyRejectedGmail: null,
    gmailOffset: 0,
    gmailHasMore: true,
    loadingMoreGmail: false,
    gmailSuccessMessage: null,
    selectedGmailSuggestion: null,
    
    // Contact enhancement state
    contact: null,
    profileData: null,
    loadingProfile: false,
    profileError: null,
    lastEnhanced: null,
    debugInfo: [],
    
    // Modal states
    mergeModalOpen: false,
    selectedMergeData: null,
    gmailModalOpen: false,
    contactModalOpen: false,
    
    // General state
    error: null,
    activeTab: 'duplicates'
  });

  // Modal states (keeping separate for backward compatibility)
  const [standardModalOpen, setStandardModalOpen] = useState(false);
  const [standardModalContact, setStandardModalContact] = useState<any>(null);
  const [enrichmentData, setEnrichmentData] = useState<any>(null);

  useEffect(() => {
    if (selectedContactId) {
      // Load contact data for enhancement
      loadContact();
    } else {
      // Load duplicates and Gmail suggestions for general contact intelligence
      loadDuplicates();
      loadGmailSuggestions();
    }
  }, [selectedContactId]);

  // Helper function to update state
  const updateState = (updates: Partial<ContactIntelligenceState>) => {
    setState(prev => ({ ...prev, ...updates }));
  };

  const loadContact = async () => {
    if (!selectedContactId) return;

    try {
      const result = await window.api.getContactById(selectedContactId);
      if (result.success) {
        updateState({ contact: result.data });
      }
    } catch (err) {
      logger.error('Failed to load contact:', err as Error);
    }
  };

  const enhanceContact = async () => {
    if (!state.contact) return;

    // Track enhancement initiation
    safeTrackEvent('contact_enhancement_started', {
      contact_id: state.contact.id,
      contact_name: sanitizeContactName(state.contact.first_name, state.contact.last_name),
      has_linkedin: !!state.contact.linkedin,
      has_company: !!state.contact.company,
      source: 'contact_intelligence_panel'
    });

    updateState({ loadingProfile: true, profileError: null, debugInfo: [] });

    const addDebugInfo = (message: string) => {
      setState(prev => ({ 
        ...prev, 
        debugInfo: [...prev.debugInfo, `${new Date().toLocaleTimeString()}: ${message}`] 
      }));
    };

    try {
      const contactName = `${state.contact.first_name || ''} ${state.contact.last_name || ''}`.trim();
      const sanitizedContactName = sanitizeContactName(state.contact.first_name, state.contact.last_name);
      const sanitizedContact = sanitizeContactForLog(state.contact);
      
      addDebugInfo(`Starting enhancement for "${sanitizedContactName}"`);
      addDebugInfo(`Contact data: ${JSON.stringify(sanitizedContact, null, 2)}`);
      
      if (state.contact.company) {
        addDebugInfo(`Company: provided`);
      }
      if (state.contact.email) {
        addDebugInfo(`Email: ${sanitizedContact?.emailDomain ? `@${sanitizedContact.emailDomain}` : 'provided'}`);
      }
      
      addDebugInfo('Calling publicLinkedIn.enhanceContact...');
      const result = await window.api.publicLinkedIn.enhanceContact(state.contact);
      
      if (result.success) {
        addDebugInfo('✓ Enhancement completed successfully');
        if (result.data.linkedin) {
          addDebugInfo('✓ LinkedIn profile found');
        }
        if (result.data.wikipedia) {
          addDebugInfo('✓ Wikipedia information found');
        }
        addDebugInfo(`Confidence: ${Math.round(result.data.confidence * 100)}%`);
        addDebugInfo(`Sources: ${result.data.sources.join(', ')}`);
        
        updateState({ 
          profileData: result.data, 
          lastEnhanced: new Date() 
        });
        
        // Track successful enhancement completion
        safeTrackEvent('contact_enhancement_completed', {
          contact_id: state.contact.id,
          contact_name: sanitizeContactName(state.contact.first_name, state.contact.last_name),
          confidence_score: result.data.confidence,
          sources_found: result.data.sources,
          has_linkedin_data: !!result.data.linkedin,
          has_wikipedia_data: !!result.data.wikipedia,
          source: 'contact_intelligence_panel'
        });
      } else {
        addDebugInfo('✗ Enhancement failed');
        updateState({ profileError: result.message || 'Failed to enhance contact' });
        
        // Track enhancement failure
        safeTrackEvent('contact_enhancement_failed', {
          contact_id: state.contact.id,
          contact_name: sanitizeContactName(state.contact.first_name, state.contact.last_name),
          error_message: result.message || 'Unknown error',
          source: 'contact_intelligence_panel'
        });
      }
    } catch (err) {
      addDebugInfo('✗ Error occurred during enhancement');
      updateState({ profileError: err instanceof Error ? err.message : 'Failed to enhance contact' });
      
      // Track enhancement error
      safeTrackEvent('contact_enhancement_error', {
        contact_id: state.contact.id,
        contact_name: sanitizeContactName(state.contact.first_name, state.contact.last_name),
        error_message: err instanceof Error ? err.message : 'Unknown error',
        source: 'contact_intelligence_panel'
      });
    } finally {
      updateState({ loadingProfile: false });
    }
  };

  const loadDuplicates = async () => {
    try {
      updateState({ isLoadingDuplicates: true });
      const api = window.api as any;
      const response = await api.invoke('contact:findDuplicates', selectedContactId);
      
      if (response.success) {
        updateState({ duplicates: response.data || [] });
      }
    } catch (error) {
      logger.error('Error loading duplicates:', error as Error);
    } finally {
      updateState({ isLoadingDuplicates: false });
    }
  };

  const loadGmailSuggestions = async (isRefresh = false) => {
    logger.debug('Loading Gmail suggestions', { isRefresh });
    
    if (isRefresh) {
      // Track refresh action
      safeTrackEvent('gmail_suggestions_refreshed', {
        current_suggestions_count: state.gmailSuggestions.length,
        blacklisted_count: state.blacklistedGmailIds.size
      });
    }
    
    try {
      if (isRefresh) {
        updateState({ isLoadingGmail: true, gmailOffset: 0 });
      } else {
        updateState({ isLoadingGmail: true });
      }
      
      const api = window.api as any;
      const limit = 10;
      const offset = isRefresh ? 0 : state.gmailOffset;
      logger.debug('Calling Gmail API', { limit, offset });
      const response = await api['gmail:getContactSuggestions'](limit, offset);
      logger.debug('Gmail API response received', { success: response.success, dataLength: response.data?.length || 0 });
      
      if (response.success) {
        // Get rejected suggestions from database
        let rejectedEmails = new Set<string>();
        let rejectedSuggestionIds = new Set<string>();
        
        try {
          const rejectedResponse = await api['gmail:listRejectedSuggestions']();
          if (rejectedResponse.success) {
            rejectedResponse.data.forEach((rejected: any) => {
              rejectedEmails.add(rejected.email.toLowerCase());
              rejectedSuggestionIds.add(rejected.suggestion_id);
            });
            logger.debug('Filtered out rejected suggestions', {
              rejectedEmails: rejectedEmails.size,
              rejectedSuggestionIds: rejectedSuggestionIds.size
            });
          }
        } catch (error) {
          logger.warn('Could not fetch rejected suggestions:', { error });
        }
        
        // Filter out blacklisted suggestions (both local state and database)
        const filteredSuggestions = (response.data || []).filter(
          (suggestion: GmailContactSuggestion) => 
            !state.blacklistedGmailIds.has(suggestion.id) && 
            !rejectedEmails.has(suggestion.email.toLowerCase()) &&
            !rejectedSuggestionIds.has(suggestion.id)
        );
        
        logger.debug('Suggestion filtering results', {
          originalCount: (response.data || []).length,
          afterBlacklistFilter: filteredSuggestions.length,
          localBlacklisted: state.blacklistedGmailIds.size,
          dbRejected: rejectedEmails.size
        });
        
        // Filter out existing contacts
        const nonExistingContacts = await filterExistingContacts(filteredSuggestions);
        
        // Sort by relevance score (descending) - AI-enhanced suggestions first
        const sortedSuggestions = nonExistingContacts.sort((a: GmailContactSuggestion, b: GmailContactSuggestion) => {
          // If both have relevance scores, sort by score
          if (a.relevanceScore !== undefined && b.relevanceScore !== undefined) {
            return b.relevanceScore - a.relevanceScore;
          }
          // If only one has relevance score, it goes first
          if (a.relevanceScore !== undefined) return -1;
          if (b.relevanceScore !== undefined) return 1;
          // If neither has relevance score, sort by frequency
          return b.frequency - a.frequency;
        });
        
        updateState({ 
          gmailSuggestions: sortedSuggestions,
          gmailOffset: sortedSuggestions.length,
          gmailHasMore: response.data.length === limit
        });
      }
    } catch (error) {
      logger.error('Error loading Gmail suggestions:', error as Error);
      updateState({ error: 'Failed to load Gmail suggestions' });
    } finally {
      updateState({ isLoadingGmail: false });
    }
  };

  const loadMoreGmailSuggestions = async () => {
    logger.debug('Loading more Gmail suggestions', { hasMore: state.gmailHasMore, loading: state.loadingMoreGmail });
    if (state.loadingMoreGmail || !state.gmailHasMore) return;
    
    // Track load more action
    safeTrackEvent('gmail_suggestions_load_more', {
      current_suggestions_count: state.gmailSuggestions.length,
      current_offset: state.gmailOffset,
      blacklisted_count: state.blacklistedGmailIds.size,
      source: 'contact_intelligence_panel'
    });
    
    updateState({ loadingMoreGmail: true });
    
    try {
      const api = window.api as any;
      const limit = 10;
      const response = await api['gmail:getContactSuggestions'](limit, state.gmailOffset);
      
      if (response.success) {
        // Filter out blacklisted suggestions
        const filteredSuggestions = (response.data || []).filter(
          (suggestion: GmailContactSuggestion) => !state.blacklistedGmailIds.has(suggestion.id)
        );
        
        // Filter out existing contacts
        const nonExistingContacts = await filterExistingContacts(filteredSuggestions);
        
        // Sort new suggestions by relevance score
        const sortedNewSuggestions = nonExistingContacts.sort((a: GmailContactSuggestion, b: GmailContactSuggestion) => {
          if (a.relevanceScore !== undefined && b.relevanceScore !== undefined) {
            return b.relevanceScore - a.relevanceScore;
          }
          if (a.relevanceScore !== undefined) return -1;
          if (b.relevanceScore !== undefined) return 1;
          return b.frequency - a.frequency;
        });
        
        // Append new suggestions to existing list
        updateState({ 
          gmailSuggestions: [...state.gmailSuggestions, ...sortedNewSuggestions],
          gmailOffset: state.gmailOffset + sortedNewSuggestions.length,
          gmailHasMore: response.data.length === limit
        });
      }
    } catch (error) {
      logger.error('Error loading more Gmail suggestions:', error as Error);
    } finally {
      updateState({ loadingMoreGmail: false });
    }
  };

  const scanForDuplicates = async () => {
    const startTime = Date.now();
    logger.debug('[UI] Starting duplicate scan process', { 
      timestamp: new Date().toISOString(),
      selectedContactId 
    });
    
    // Track duplicate scan initiation
    safeTrackEvent('duplicate_scan_started', {
      contact_id: selectedContactId,
      source: 'contact_intelligence_panel',
      total_contacts: state.contact ? 1 : 0
    });
    
    try {
      updateState({ isScanning: true });
      const api = window.api as any;
      
      logger.debug('[UI] Getting total contact count');
      // Get total contact count first
      const contactsResponse = await api.invoke('contact:getAll');
      const totalContacts = contactsResponse.success ? (contactsResponse.data || []).length : 0;
      
      logger.debug('[UI] Contact count retrieved', { 
        success: contactsResponse.success,
        totalContacts,
        hasError: !contactsResponse.success ? contactsResponse.error : null
      });
      
      logger.debug('[UI] Invoking duplicate scan backend service');
      // Then scan for duplicates
      const response = await api.invoke('contact:scanDuplicates');
      
      const endTime = Date.now();
      const executionTime = endTime - startTime;
      
      logger.debug('[UI] Duplicate scan response received', {
        success: response.success,
        duplicatesFound: response.success ? (response.data || []).length : 0,
        executionTimeMs: executionTime,
        executionTimeSec: (executionTime / 1000).toFixed(2),
        error: !response.success ? response.error : null
      });
      
      if (response.success) {
        const duplicatesData = response.data || [];
        updateState({ duplicates: duplicatesData, scannedContactsCount: totalContacts });
        
        logger.debug('[UI] Duplicate detection completed successfully', {
          duplicatesFound: duplicatesData.length,
          scannedContacts: totalContacts,
          duplicatesList: duplicatesData.map((d: DuplicateContact) => ({
            id: d.id,
            name: d.name,
            confidence: d.confidence,
            conflicts: d.conflictFields
          }))
        });
      } else {
        logger.error('[UI] Duplicate scan failed', { 
          error: response.error,
          code: response.code 
        });
        
        // Reset state on failure
        updateState({ duplicates: [], scannedContactsCount: null });
      }
    } catch (error) {
      const endTime = Date.now();
      const executionTime = endTime - startTime;
      
      logger.error('[UI] Error during duplicate scan process', { 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        executionTimeMs: executionTime
      });
      
      // Reset state on error
      updateState({ duplicates: [], scannedContactsCount: null });
    } finally {
      updateState({ isScanning: false });
      logger.debug('[UI] Duplicate scan process finished');
    }
  };

  const mergeDuplicate = async (duplicateId: string) => {
    try {
      // Track merge action
      safeTrackEvent('duplicate_merge_started', {
        primary_contact_id: selectedContactId,
        duplicate_contact_id: duplicateId,
        source: 'contact_intelligence_panel'
      });
      
      updateState({ mergeInProgress: duplicateId });
      const api = window.api as any;
      const response = await api.invoke('contact:mergeDuplicate', duplicateId);
      
      if (response.success) {
        // Remove merged duplicate from list
        updateState({ duplicates: state.duplicates.filter(d => d.id !== duplicateId) });
        
        // Track successful merge completion
        safeTrackEvent('duplicate_merge_completed', {
          primary_contact_id: selectedContactId,
          duplicate_contact_id: duplicateId,
          source: 'contact_intelligence_panel'
        });
      } else {
        // Track merge failure
        safeTrackEvent('duplicate_merge_failed', {
          primary_contact_id: selectedContactId,
          duplicate_contact_id: duplicateId,
          error_message: response.error || 'Unknown error',
          source: 'contact_intelligence_panel'
        });
      }
    } catch (error) {
      logger.error('Error merging duplicate:', error as Error);
      
      // Track merge error
      safeTrackEvent('duplicate_merge_error', {
        primary_contact_id: selectedContactId,
        duplicate_contact_id: duplicateId,
        error_message: error instanceof Error ? error.message : 'Unknown error',
        source: 'contact_intelligence_panel'
      });
    } finally {
      updateState({ mergeInProgress: null });
    }
  };

  const addGmailContact = async (contactData: any) => {
    logger.debug('Adding Gmail contact via modal', { contactData: sanitizeContactForLog(contactData) });
    try {
      const api = window.api as any;
      const response = await api.createContact(contactData);
      
      if (response.success) {
        // Remove from suggestions
        updateState({ gmailSuggestions: state.gmailSuggestions.filter(s => s.id !== state.selectedGmailSuggestion?.id) });
        updateState({ gmailModalOpen: false });
        updateState({ selectedGmailSuggestion: null });
      }
    } catch (error) {
      logger.error('Error adding Gmail contact:', error as Error);
    }
  };

  const showMergePreview = async (duplicateId: string) => {
    try {
      // Track preview action
      safeTrackEvent('duplicate_merge_preview_opened', {
        primary_contact_id: selectedContactId,
        duplicate_contact_id: duplicateId,
        source: 'contact_intelligence_panel'
      });
      
      const api = window.api as any;
      const response = await api.invoke('contact:getMergePreview', duplicateId);
      
      if (response.success) {
        updateState({ 
          selectedMergeData: response.data,
          mergeModalOpen: true
        });
      }
    } catch (error) {
      logger.error('Error loading merge preview:', error as Error);
    }
  };

  const showGmailContactDetail = (suggestion: GmailContactSuggestion) => {
    updateState({ 
      selectedGmailSuggestion: suggestion,
      gmailModalOpen: true
    });
  };

  const handleConfirmMerge = async (mergeData: any, customMerge?: any) => {
    try {
      // Track merge confirmation from preview modal
      safeTrackEvent('duplicate_merge_confirmed', {
        primary_contact_id: selectedContactId,
        duplicate_contact_id: mergeData.id,
        has_custom_merge: !!customMerge,
        source: 'merge_preview_modal'
      });
      
      updateState({ mergeInProgress: mergeData.id });
      const api = window.api as any;
      const response = await api.invoke('contact:mergeDuplicate', {
        duplicateId: mergeData.id,
        customMerge
      });
      
      if (response.success) {
        // Remove merged duplicate from list
        updateState({ 
          duplicates: state.duplicates.filter(d => d.id !== mergeData.id),
          mergeModalOpen: false,
          selectedMergeData: null
        });
        
        // Track successful merge completion from preview modal
        safeTrackEvent('duplicate_merge_completed', {
          primary_contact_id: selectedContactId,
          duplicate_contact_id: mergeData.id,
          has_custom_merge: !!customMerge,
          source: 'merge_preview_modal'
        });
      } else {
        // Track merge failure from preview modal
        safeTrackEvent('duplicate_merge_failed', {
          primary_contact_id: selectedContactId,
          duplicate_contact_id: mergeData.id,
          has_custom_merge: !!customMerge,
          error_message: response.error || 'Unknown error',
          source: 'merge_preview_modal'
        });
      }
    } catch (error) {
      logger.error('Error merging duplicate:', error as Error);
      
      // Track merge error from preview modal
      safeTrackEvent('duplicate_merge_error', {
        primary_contact_id: selectedContactId,
        duplicate_contact_id: mergeData.id,
        has_custom_merge: !!customMerge,
        error_message: error instanceof Error ? error.message : 'Unknown error',
        source: 'merge_preview_modal'
      });
    } finally {
      updateState({ mergeInProgress: null });
    }
  };


  // Enhanced reject suggestion function with undo
  const rejectGmailSuggestion = async (suggestion: GmailContactSuggestion) => {
    logger.debug('Rejecting Gmail suggestion', { 
      name: sanitizeContactName(suggestion.name), 
      id: suggestion.id, 
      email: suggestion.email?.split('@')[0] + '@***' 
    });
    logger.debug('Full suggestion object', { suggestion: sanitizeContactForLog(suggestion) });
    
    if (!suggestion.id) {
      logger.error('Cannot reject suggestion: missing ID');
      return;
    }
    
    try {
      const api = window.api as any;
      const result = await api['gmail:rejectSuggestion'](suggestion.id, suggestion.email);
      logger.debug('Reject API result', { success: result.success, error: result.error });
      
      if (result && result.success) {
        // Track rejection event
        safeTrackEvent('gmail_suggestion_rejected', {
          suggestion_id: suggestion.id,
          contact_email: suggestion.email,
          contact_name: suggestion.name,
          relevance_score: suggestion.relevanceScore,
          relationship_type: suggestion.relationshipType,
          has_llm_analysis: !!suggestion.relevanceScore,
          frequency: suggestion.frequency,
          source: suggestion.source
        });

        // Remove from suggestions immediately
        const newGmailSuggestions = state.gmailSuggestions.filter(s => s.id !== suggestion.id);
        const newBlacklistedIds = new Set(state.blacklistedGmailIds).add(suggestion.id);
        
        // Clear any existing undo timeout
        if (state.recentlyRejectedGmail) {
          clearTimeout(state.recentlyRejectedGmail.timeout);
        }
        
        // Set up undo option for 5 seconds
        const timeout = setTimeout(() => {
          updateState({ recentlyRejectedGmail: null });
        }, 5000);
        
        updateState({ 
          gmailSuggestions: newGmailSuggestions,
          blacklistedGmailIds: newBlacklistedIds,
          recentlyRejectedGmail: { suggestion, timeout }
        });
      } else {
        logger.warn('⚠️ Reject API failed, but removing from UI anyway');
        // Still remove from UI even if API call failed
        updateState({ 
          gmailSuggestions: state.gmailSuggestions.filter(s => s.id !== suggestion.id),
          blacklistedGmailIds: new Set(state.blacklistedGmailIds).add(suggestion.id)
        });
      }
    } catch (error) {
      logger.error('Error rejecting Gmail suggestion:', error as Error);
      // Still remove from UI even if there's an error
      logger.debug('Removing from UI despite error');
      updateState({ 
        gmailSuggestions: state.gmailSuggestions.filter(s => s.id !== suggestion.id),
        blacklistedGmailIds: new Set(state.blacklistedGmailIds).add(suggestion.id)
      });
    }
  };

  const undoGmailRejection = () => {
    if (state.recentlyRejectedGmail) {
      // Track undo action
      safeTrackEvent('gmail_suggestion_rejection_undone', {
        suggestion_id: state.recentlyRejectedGmail.suggestion.id,
        contact_email: state.recentlyRejectedGmail.suggestion.email,
        contact_name: state.recentlyRejectedGmail.suggestion.name,
        relevance_score: state.recentlyRejectedGmail.suggestion.relevanceScore,
        source: 'contact_intelligence_panel'
      });
      
      clearTimeout(state.recentlyRejectedGmail.timeout);
      
      // Remove from blacklist
      const newBlacklistedIds = new Set(state.blacklistedGmailIds);
      newBlacklistedIds.delete(state.recentlyRejectedGmail.suggestion.id);
      
      // Add back to suggestions
      updateState({
        blacklistedGmailIds: newBlacklistedIds,
        gmailSuggestions: [...state.gmailSuggestions, state.recentlyRejectedGmail.suggestion],
        recentlyRejectedGmail: null
      });
    }
  };

  // Check if contact already exists and filter out existing contacts
  const filterExistingContacts = async (suggestions: GmailContactSuggestion[]) => {
    try {
      const api = window.api as any;
      const existingContacts = await api.getAllContacts();
      
      if (existingContacts.success) {
        const existingEmails = new Set(
          existingContacts.data.map((contact: any) => contact.email?.toLowerCase())
        );
        
        return suggestions.filter(suggestion => 
          !existingEmails.has(suggestion.email.toLowerCase())
        );
      }
      
      return suggestions;
    } catch (error) {
      logger.error('Error checking existing contacts:', error as Error);
      return suggestions;
    }
  };

  const openStandardContactModal = (suggestion: GmailContactSuggestion) => {
    logger.debug('Opening standard contact modal for Gmail suggestion', { email: suggestion.email?.split('@')[0] + '@***' });
    
    // Enhanced intelligent name parsing
    let firstName = '';
    let lastName = '';
    
    // First, try to use LLM suggestions if available and valid
    if (suggestion.additionalData?.suggestedFirstName && 
        !suggestion.additionalData.suggestedFirstName.includes('🎧') && // Filter out emoji names
        suggestion.additionalData.suggestedFirstName.length > 0) {
      firstName = suggestion.additionalData.suggestedFirstName;
    }
    
    if (suggestion.additionalData?.suggestedLastName && 
        !suggestion.additionalData.suggestedLastName.includes('🎧') && // Filter out emoji names
        suggestion.additionalData.suggestedLastName.length > 0) {
      lastName = suggestion.additionalData.suggestedLastName;
    }
    
    // If LLM suggestions aren't available or are invalid, parse the name manually
    if (!firstName || !lastName) {
      const nameParts = suggestion.name.trim().split(/\s+/).filter(part => 
        part.length > 0 && 
        !part.includes('🎧') && // Filter out emoji
        !/^[^\w\s]/.test(part) // Filter out parts starting with special chars
      );
      
      if (nameParts.length === 1) {
        // Single name - check if it looks like a company name
        const singleName = nameParts[0];
        if (singleName.includes('Inc') || singleName.includes('LLC') || singleName.includes('Corp') ||
            singleName.includes('Ltd') || singleName.includes('Co') || suggestion.additionalData?.company) {
          // Looks like a company name, leave first/last name empty or use company as first name
          firstName = firstName || singleName;
        } else {
          firstName = firstName || singleName;
        }
      } else if (nameParts.length === 2) {
        // Standard first and last name
        firstName = firstName || nameParts[0];
        lastName = lastName || nameParts[1];
      } else if (nameParts.length >= 3) {
        // Multiple parts - handle common patterns
        const titles = ['Mr', 'Mrs', 'Ms', 'Dr', 'Prof', 'Sir', 'Miss'];
        const suffixes = ['Jr', 'Sr', 'III', 'IV', 'PhD', 'MD', 'Esq', 'DDS', 'CPA'];
        
        let startIndex = 0;
        let endIndex = nameParts.length;
        
        // Skip titles at the beginning
        if (titles.includes(nameParts[0].replace(/[.,]/g, ''))) {
          startIndex = 1;
        }
        
        // Skip suffixes at the end
        if (suffixes.includes(nameParts[nameParts.length - 1].replace(/[.,]/g, ''))) {
          endIndex = nameParts.length - 1;
        }
        
        const effectiveParts = nameParts.slice(startIndex, endIndex);
        
        if (effectiveParts.length >= 2) {
          firstName = firstName || effectiveParts[0];
          lastName = lastName || effectiveParts.slice(1).join(' ');
        } else if (effectiveParts.length === 1) {
          firstName = firstName || effectiveParts[0];
        }
      }
    }
    
    // If we still don't have good names, try to extract from email
    if (!firstName && !lastName && suggestion.email) {
      const emailParts = suggestion.email.split('@')[0];
      // Common email patterns: first.last, firstlast, first_last, flast
      if (emailParts.includes('.')) {
        const parts = emailParts.split('.');
        if (parts.length >= 2) {
          firstName = firstName || parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
          lastName = lastName || parts[1].charAt(0).toUpperCase() + parts[1].slice(1);
        }
      } else if (emailParts.includes('_')) {
        const parts = emailParts.split('_');
        if (parts.length >= 2) {
          firstName = firstName || parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
          lastName = lastName || parts[1].charAt(0).toUpperCase() + parts[1].slice(1);
        }
      } else if (emailParts.length > 3) {
        // Try to guess if it's like "johnsmith" -> "John" + "Smith"
        // This is a basic heuristic - could be enhanced with a name database
        firstName = firstName || emailParts.charAt(0).toUpperCase() + emailParts.slice(1, 4);
      }
    }
    
    // Final cleanup - ensure names don't contain weird characters and numbers
    firstName = firstName.replace(/[^\w\s\-']/g, '').replace(/\d+/g, '').trim();
    lastName = lastName.replace(/[^\w\s\-']/g, '').replace(/\d+/g, '').trim();
    
    logger.debug('Parsed contact names', {
      original: suggestion.name,
      email: suggestion.email,
      firstName: firstName,
      lastName: lastName,
      company: suggestion.additionalData?.company,
      hasLLMSuggestions: !!(suggestion.additionalData?.suggestedFirstName || suggestion.additionalData?.suggestedLastName)
    });
    
    // Convert suggestion to UnifiedContactFormData format
    const contactData = {
      firstName: firstName,
      lastName: lastName,
      displayName: suggestion.name,
      emails: [{ id: 'email-0', value: suggestion.email, isPrimary: true }],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: suggestion.additionalData?.company || '',
      jobTitle: '',
      linkedinUrl: '',
      notes: `Gmail contact suggestion - ${suggestion.frequency} interactions, last contact: ${new Date(suggestion.lastContact).toLocaleDateString()}`
    };
    
    // Set enrichment data from Gmail
    const enrichment = {
      source: 'gmail' as const,
      fields: contactData,
      confidence: 90,
      metadata: {
        frequency: suggestion.frequency,
        lastContact: suggestion.lastContact,
        suggestedAction: suggestion.suggestedAction
      }
    };
    
    setStandardModalContact(contactData);
    setEnrichmentData(enrichment);
    setStandardModalOpen(true);
    
    // Track modal opening event
    safeTrackEvent('gmail_suggestion_standard_modal_opened', {
      suggestion_id: suggestion.id,
      contact_email: suggestion.email,
      contact_name: suggestion.name,
      relevance_score: suggestion.relevanceScore,
      has_llm_analysis: !!suggestion.relevanceScore
    });
  };

  const showEnhancedGmailContactDetail = (suggestion: GmailContactSuggestion) => {
    logger.debug('Opening enhanced Gmail contact detail', { name: sanitizeContactName(suggestion.name) });
    
    // Track modal opening event
    safeTrackEvent('gmail_suggestion_modal_opened', {
      suggestion_id: suggestion.id,
      contact_email: suggestion.email,
      contact_name: suggestion.name,
      relevance_score: suggestion.relevanceScore,
      relationship_type: suggestion.relationshipType,
      has_llm_analysis: !!suggestion.relevanceScore,
      frequency: suggestion.frequency,
      source: suggestion.source,
      trigger: 'contact_name_click'
    });

    // Set the suggestion for enhanced modal
    updateState({ 
      selectedGmailSuggestion: suggestion,
      gmailModalOpen: true
    });
  };

  const handleGmailContactAdded = (suggestion: GmailContactSuggestion) => {
    // Track contact addition event
    safeTrackEvent('gmail_suggestion_contact_added', {
      suggestion_id: suggestion.id,
      contact_email: suggestion.email,
      contact_name: suggestion.name,
      relevance_score: suggestion.relevanceScore,
      relationship_type: suggestion.relationshipType,
      has_llm_analysis: !!suggestion.relevanceScore,
      frequency: suggestion.frequency,
      source: suggestion.source,
      method: 'modal_form'
    });

    // Remove from suggestions list
    updateState({
      gmailSuggestions: state.gmailSuggestions.filter(s => s.id !== suggestion.id),
      gmailModalOpen: false,
      selectedGmailSuggestion: null
    });
  };

  const handleStandardModalSubmit = async (formData: any) => {
    try {
      const api = window.api as any;
      
      // Convert UnifiedContactFormData to Contact format
      const contactData = {
        first_name: formData.firstName?.trim() || '',
        last_name: formData.lastName?.trim() || '',
        display_name: formData.displayName?.trim() || undefined,
        email: formData.emails?.find((e: any) => e.isPrimary)?.value || formData.emails?.[0]?.value || undefined,
        phone: formData.phones?.find((p: any) => p.isPrimary)?.value || formData.phones?.[0]?.value || undefined,
        company: formData.company || undefined,
        job_title: formData.jobTitle || undefined,
        linkedin: formData.linkedinUrl || undefined,
        notes: formData.notes || undefined,
      };
      
      const result = await api.createContact(contactData);
      
      if (result.success && result.data) {
        const contactId = result.data.id;
        logger.debug('Contact created successfully', { contactId: result.data?.id });
        
        // Add contact methods
        try {
          // Add all emails
          if (formData.emails && formData.emails.length > 0) {
            for (const emailEntry of formData.emails) {
              if (emailEntry.value) {
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'email',
                  subtype: 'work',
                  value: emailEntry.value,
                  is_primary: emailEntry.isPrimary
                });
              }
            }
          }
          
          // Add all phones
          if (formData.phones && formData.phones.length > 0) {
            for (const phoneEntry of formData.phones) {
              if (phoneEntry.value) {
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'phone',
                  subtype: 'work',
                  value: phoneEntry.value,
                  is_primary: phoneEntry.isPrimary
                });
              }
            }
          }
          
          // Add meeting IDs
          if (formData.meetingIds && formData.meetingIds.length > 0) {
            for (const meeting of formData.meetingIds) {
              if (meeting.meetingId) {
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'meeting',
                  subtype: meeting.platform,
                  value: meeting.meetingId,
                  is_primary: meeting.isPrimary
                });
              }
            }
          }
        } catch (methodError) {
          logger.error('Error adding contact methods:', methodError as Error);
        }
        
        // Remove the suggestion from the list if it matches
        const primaryEmail = formData.emails?.[0]?.value;
        if (primaryEmail) {
          updateState({
            gmailSuggestions: state.gmailSuggestions.filter(s => 
              s.email.toLowerCase() !== primaryEmail.toLowerCase()
            )
          });
        }
        
        // Close modal and reset state
        setStandardModalOpen(false);
        setStandardModalContact(null);
        setEnrichmentData(null);
        
        // Track success
        safeTrackEvent('gmail_suggestion_contact_created', {
          email: primaryEmail,
          source: 'unified_modal'
        });
      } else {
        logger.error('Failed to create contact:', { error: result.error });
        throw new Error(result.error || 'Failed to create contact');
      }
    } catch (error) {
      logger.error('Error creating contact:', error as Error);
      throw error; // Re-throw to let modal handle error display
    }
  };

  const resetGmailBlacklist = () => {
    logger.debug('Resetting Gmail blacklist');
    if (window.confirm('Are you sure you want to reset the blacklist? This will clear all previously dismissed suggestions.')) {
      // Track blacklist reset
      safeTrackEvent('gmail_blacklist_reset', {
        blacklisted_count: state.blacklistedGmailIds.size
      });

      updateState({ 
        blacklistedGmailIds: new Set(),
        gmailSuccessMessage: 'Blacklist cleared. You may see previously dismissed suggestions.'
      });
      setTimeout(() => updateState({ gmailSuccessMessage: null }), 3000);
    }
  };

  // Add direct contact creation without modal
  const addGmailContactDirect = async (suggestion: GmailContactSuggestion) => {
    logger.debug('Adding Gmail contact directly', { name: sanitizeContactName(suggestion.name) });
    try {
      const api = window.api as any;
      
      // Create contact data from suggestion
      const contactData = {
        first_name: suggestion.additionalData?.suggestedFirstName || suggestion.name.split(' ')[0],
        last_name: suggestion.additionalData?.suggestedLastName || suggestion.name.split(' ').slice(1).join(' '),
        email: suggestion.email,
        company: suggestion.additionalData?.company,
        notes: `Added from Gmail suggestions. ${suggestion.frequency} interactions, last contact: ${new Date(suggestion.lastContact).toLocaleDateString()}`
      };
      
      const response = await api.createContact(contactData);
      
      if (response.success) {
        // Remove from suggestions list
        updateState({
          gmailSuggestions: state.gmailSuggestions.filter(s => s.id !== suggestion.id)
        });
        // Show success feedback could be added here
      }
    } catch (error) {
      logger.error('Error adding Gmail contact:', error as Error);
    }
  };

  // Show contact enhancement for specific contact
  if (selectedContactId) {
    return (
      <div className="h-full flex flex-col space-y-4 p-4">
        {/* Contact Enhancement Panel */}
        <ContactEnhancementPanel
          contact={state.contact}
          loadingProfile={state.loadingProfile}
          lastEnhanced={state.lastEnhanced}
          debugInfo={state.debugInfo}
          error={state.profileError}
          onLoadContact={loadContact}
          onEnhanceContact={enhanceContact}
          selectedContactId={selectedContactId}
        />
        
        {/* Profile Data Panel */}
        <ProfileDataPanel
          profileData={state.profileData}
          loadingProfile={state.loadingProfile}
          profileError={state.profileError}
          contact={state.contact}
          onLoadProfile={enhanceContact}
        />

      </div>
    );
  }

  // Show duplicates and Gmail suggestions for general contact intelligence
  return (
    <div className="h-full flex flex-col">
      <Tabs defaultValue="duplicates" className="w-full flex flex-col h-full">
        <TabsList className="grid w-full grid-cols-2 m-4 mb-0">
          <TabsTrigger value="duplicates" className="flex items-center gap-2">
            Duplicates ({state.duplicates.length})
          </TabsTrigger>
          <TabsTrigger value="gmail" className="flex items-center gap-2">
            Gmail Suggestions ({state.gmailSuggestions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="duplicates" className="flex-1 flex flex-col p-4">
          <DuplicateContactsPanel
            duplicates={state.duplicates}
            isLoading={state.isLoadingDuplicates}
            isScanning={state.isScanning}
            mergeInProgress={state.mergeInProgress}
            scannedContactsCount={state.scannedContactsCount}
            error={state.error}
            onLoadDuplicates={scanForDuplicates}
            onPreviewMerge={(duplicate) => showMergePreview(duplicate.id)}
            onStartMerge={(duplicate) => mergeDuplicate(duplicate.id)}
          />
        </TabsContent>

        <TabsContent value="gmail" className="flex-1 flex flex-col p-4">
          <GmailSuggestionsPanel
            suggestions={state.gmailSuggestions}
            isLoading={state.isLoadingGmail}
            loadingMore={state.loadingMoreGmail}
            hasMore={state.gmailHasMore}
            offset={state.gmailOffset}
            blacklistedIds={state.blacklistedGmailIds}
            recentlyRejected={state.recentlyRejectedGmail}
            successMessage={state.gmailSuccessMessage}
            error={state.error}
            onLoadSuggestions={loadGmailSuggestions}
            onLoadMore={loadMoreGmailSuggestions}
            onContactClick={showEnhancedGmailContactDetail}
            onAddContact={openStandardContactModal}
            onRejectSuggestion={rejectGmailSuggestion}
            onUndoRejection={undoGmailRejection}
            onResetBlacklist={resetGmailBlacklist}
          />
        </TabsContent>
      </Tabs>

      {(state.duplicates.length > 0 || state.gmailSuggestions.length > 0) && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {state.duplicates.length > 0 && (
              <span>Found {state.duplicates.length} potential duplicate{state.duplicates.length !== 1 ? 's' : ''}. </span>
            )}
            {state.gmailSuggestions.length > 0 && (
              <span>
                Found {state.gmailSuggestions.length} new contact suggestion{state.gmailSuggestions.length !== 1 ? 's' : ''} from Gmail
                {state.gmailSuggestions.some(s => s.relevanceScore !== undefined) && 
                  <span className="text-green-600 dark:text-green-400"> (AI-enhanced)</span>
                }.
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Modals */}
      <DuplicateMergeModal
        open={state.mergeModalOpen}
        onOpenChange={(open) => updateState({ mergeModalOpen: open })}
        mergeData={state.selectedMergeData}
        onConfirmMerge={handleConfirmMerge}
        loading={state.mergeInProgress !== null}
      />

      <GmailContactModal
        open={state.gmailModalOpen}
        onOpenChange={(open) => updateState({ gmailModalOpen: open })}
        contactId={state.selectedGmailSuggestion?.id || undefined}
        suggestion={state.selectedGmailSuggestion as any || undefined}
        onAddContact={addGmailContact}
        onContactAdded={handleGmailContactAdded}
        onSuggestionRejected={rejectGmailSuggestion}
        loading={false}
      />

      <UnifiedAddContactModal
        open={standardModalOpen}
        onOpenChange={setStandardModalOpen}
        onSubmit={handleStandardModalSubmit}
        mode="create"
        source="external"
        initialData={standardModalContact}
        enrichmentData={enrichmentData}
        loading={false}
      />
    </div>
  );
};

export default ContactIntelligencePanel;