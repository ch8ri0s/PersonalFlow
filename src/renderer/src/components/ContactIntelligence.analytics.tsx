import React, { useCallback } from 'react'
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics'
import { Contact, EnhancementResult } from '../../../types/database'

interface ContactIntelligenceAnalyticsProps {
  contactId: string
  hasExistingEnhancement: boolean
}

export const useContactIntelligenceAnalytics = ({
  contactId,
  hasExistingEnhancement
}: ContactIntelligenceAnalyticsProps) => {
  const { trackEvent } = usePostHogAnalytics()

  // Track AI enhancement initiation
  const trackEnhancementStarted = useCallback(
    (enhancementType: 'profile' | 'duplicate' | 'gmail' | 'relationship') => {
      trackEvent('contact_enhancement_started', {
        contactId,
        enhancementType,
        hasExistingEnhancement,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId, hasExistingEnhancement]
  )

  // Track enhancement completion
  const trackEnhancementCompleted = useCallback(
    (enhancementResult: EnhancementResult, processingTime: number) => {
      trackEvent('contact_enhancement_completed', {
        contactId,
        confidence: enhancementResult.confidence,
        fieldsEnhanced: enhancementResult.enhancedFields?.length || 0,
        relationshipsFound: enhancementResult.relationships?.length || 0,
        processingTime,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track enhancement failure
  const trackEnhancementFailed = useCallback(
    (error: string, attemptNumber: number = 1) => {
      trackEvent('contact_enhancement_failed', {
        contactId,
        error,
        attemptNumber,
        hasExistingEnhancement,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId, hasExistingEnhancement]
  )

  // Track duplicate detection
  const trackDuplicateDetection = useCallback(
    (duplicatesFound: number, confidence: number) => {
      trackEvent('duplicate_scan_started', {
        contactId,
        duplicatesFound,
        confidence,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track duplicate merge actions
  const trackDuplicateMerge = useCallback(
    (duplicateId: string, action: 'accepted' | 'rejected', confidence: number) => {
      trackEvent('duplicate_merge_action', {
        contactId,
        duplicateId,
        action,
        confidence,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track individual field enhancement decisions
  const trackFieldEnhancement = useCallback(
    (fieldName: string, action: 'accepted' | 'rejected', confidence: number, value: string) => {
      trackEvent('enhancement_field_decision', {
        contactId,
        fieldName,
        action,
        confidence,
        valueLength: value.length,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track Gmail suggestions
  const trackGmailSuggestion = useCallback(
    (suggestionType: 'contact' | 'meeting' | 'email', action: 'added' | 'dismissed') => {
      trackEvent('gmail_suggestion_action', {
        contactId,
        suggestionType,
        action,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track relationship discovery
  const trackRelationshipDiscovery = useCallback(
    (relationshipType: string, relatedContactId: string, confidence: number) => {
      trackEvent('relationship_discovered', {
        contactId,
        relationshipType,
        relatedContactId,
        confidence,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track external profile links
  const trackExternalProfile = useCallback(
    (platform: 'linkedin' | 'wikipedia' | 'company' | 'other', url: string) => {
      trackEvent('profile_link_clicked', {
        contactId,
        platform,
        url: url.substring(0, 100), // Truncate for privacy
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  // Track retry attempts
  const trackRetryAttempt = useCallback(
    (attemptNumber: number, previousError: string) => {
      trackEvent('enhancement_retry_attempted', {
        contactId,
        attemptNumber,
        previousError,
        source: 'intelligence_panel'
      })
    },
    [trackEvent, contactId]
  )

  return {
    trackEnhancementStarted,
    trackEnhancementCompleted,
    trackEnhancementFailed,
    trackDuplicateDetection,
    trackDuplicateMerge,
    trackFieldEnhancement,
    trackGmailSuggestion,
    trackRelationshipDiscovery,
    trackExternalProfile,
    trackRetryAttempt
  }
}

// Example usage in ContactIntelligencePanel component:
/*
const ContactIntelligencePanel: React.FC<ContactIntelligencePanelProps> = ({ 
  contact, 
  enhancementResult 
}) => {
  const analytics = useContactIntelligenceAnalytics({
    contactId: contact.id,
    hasExistingEnhancement: !!enhancementResult
  })

  const handleEnhanceContact = async () => {
    const startTime = Date.now()
    analytics.trackEnhancementStarted('profile')
    
    try {
      const result = await window.api.publicLinkedIn.enhanceContact(contact)
      
      if (result.success) {
        analytics.trackEnhancementCompleted(
          result.data, 
          Date.now() - startTime
        )
      } else {
        analytics.trackEnhancementFailed(result.error || 'Unknown error')
      }
    } catch (error) {
      analytics.trackEnhancementFailed(error.message)
    }
  }

  const handleFieldAccept = (fieldName: string, value: string, confidence: number) => {
    analytics.trackFieldEnhancement(fieldName, 'accepted', confidence, value)
    // Apply enhancement...
  }

  const handleFieldReject = (fieldName: string, value: string, confidence: number) => {
    analytics.trackFieldEnhancement(fieldName, 'rejected', confidence, value)
    // Reject enhancement...
  }

  const handleLinkedInClick = (url: string) => {
    analytics.trackExternalProfile('linkedin', url)
    // Open link...
  }

  // ... rest of component
}
*/