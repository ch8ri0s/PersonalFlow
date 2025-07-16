import React, { useCallback, useEffect } from 'react'
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics'
import { Contact } from '../../../types/database'

interface ContactModalAnalyticsProps {
  isEditMode: boolean
  contactId?: string
  initialContact?: Contact
}

export const useContactModalAnalytics = ({
  isEditMode,
  contactId,
  initialContact
}: ContactModalAnalyticsProps) => {
  const { trackEvent } = usePostHogAnalytics()

  // Track modal open
  useEffect(() => {
    trackEvent('contact_modal_opened', {
      mode: isEditMode ? 'edit' : 'create',
      contactId: contactId || undefined,
      hasInitialData: !!initialContact,
      source: 'contact_modal'
    })
  }, [trackEvent, isEditMode, contactId, initialContact])

  // Track contact creation
  const trackContactCreated = useCallback(
    (contactData: Partial<Contact>, processingTime: number) => {
      trackEvent('contact_created', {
        fieldsProvided: Object.keys(contactData).length,
        hasEmail: !!contactData.email,
        hasPhone: !!contactData.phone,
        hasCompany: !!contactData.company,
        hasJobTitle: !!contactData.job_title,
        hasNotes: !!contactData.notes,
        processingTime,
        source: 'contact_modal'
      })
    },
    [trackEvent]
  )

  // Track contact update
  const trackContactUpdated = useCallback(
    (contactData: Partial<Contact>, changedFields: string[], processingTime: number) => {
      trackEvent('contact_updated', {
        contactId: contactId!,
        changedFields,
        fieldCount: changedFields.length,
        processingTime,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId]
  )

  // Track form field interactions
  const trackFieldInteraction = useCallback(
    (fieldName: string, action: 'focus' | 'blur' | 'change', value?: string) => {
      trackEvent('contact_form_field_interaction', {
        contactId: contactId || undefined,
        fieldName,
        action,
        hasValue: !!value,
        valueLength: value?.length || 0,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track form validation errors
  const trackValidationError = useCallback(
    (fieldName: string, errorType: string, errorMessage: string) => {
      trackEvent('contact_form_validation_error', {
        contactId: contactId || undefined,
        fieldName,
        errorType,
        errorMessage,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track form submission attempt
  const trackSubmissionAttempt = useCallback(
    (formData: Record<string, any>) => {
      trackEvent('contact_form_submission_attempt', {
        contactId: contactId || undefined,
        fieldCount: Object.keys(formData).length,
        hasRequiredFields: !!(formData.firstName && formData.lastName),
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track form submission success
  const trackSubmissionSuccess = useCallback(
    (processingTime: number) => {
      trackEvent('contact_form_submission_success', {
        contactId: contactId || undefined,
        processingTime,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track form submission failure
  const trackSubmissionFailure = useCallback(
    (error: string, processingTime: number) => {
      trackEvent('contact_form_submission_failure', {
        contactId: contactId || undefined,
        error,
        processingTime,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track modal close
  const trackModalClose = useCallback(
    (reason: 'save' | 'cancel' | 'escape' | 'backdrop', timeSpent: number) => {
      trackEvent('contact_modal_closed', {
        contactId: contactId || undefined,
        reason,
        timeSpent,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track dynamic field actions
  const trackDynamicFieldAction = useCallback(
    (fieldType: 'email' | 'phone' | 'meeting_id', action: 'add' | 'remove', index: number) => {
      trackEvent('contact_dynamic_field_action', {
        contactId: contactId || undefined,
        fieldType,
        action,
        index,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  // Track auto-complete or suggestions
  const trackAutoComplete = useCallback(
    (fieldName: string, selectedValue: string, suggestionCount: number) => {
      trackEvent('contact_autocomplete_selected', {
        contactId: contactId || undefined,
        fieldName,
        selectedValue,
        suggestionCount,
        isEditMode,
        source: 'contact_modal'
      })
    },
    [trackEvent, contactId, isEditMode]
  )

  return {
    trackContactCreated,
    trackContactUpdated,
    trackFieldInteraction,
    trackValidationError,
    trackSubmissionAttempt,
    trackSubmissionSuccess,
    trackSubmissionFailure,
    trackModalClose,
    trackDynamicFieldAction,
    trackAutoComplete
  }
}

// Example usage in ContactModal component:
/*
const ContactModal: React.FC<ContactModalProps> = ({ 
  contact, 
  isOpen, 
  onClose, 
  onSubmit 
}) => {
  const [formData, setFormData] = useState(contact || {})
  const [modalOpenTime] = useState(Date.now())
  
  const analytics = useContactModalAnalytics({
    isEditMode: !!contact,
    contactId: contact?.id,
    initialContact: contact
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const startTime = Date.now()
    
    analytics.trackSubmissionAttempt(formData)
    
    try {
      if (contact) {
        // Track changed fields
        const changedFields = Object.keys(formData).filter(
          key => formData[key] !== contact[key]
        )
        
        await onSubmit(formData)
        
        analytics.trackContactUpdated(formData, changedFields, Date.now() - startTime)
        analytics.trackSubmissionSuccess(Date.now() - startTime)
      } else {
        await onSubmit(formData)
        
        analytics.trackContactCreated(formData, Date.now() - startTime)
        analytics.trackSubmissionSuccess(Date.now() - startTime)
      }
      
      onClose()
    } catch (error) {
      analytics.trackSubmissionFailure(error.message, Date.now() - startTime)
    }
  }

  const handleFieldChange = (fieldName: string, value: string) => {
    analytics.trackFieldInteraction(fieldName, 'change', value)
    setFormData(prev => ({ ...prev, [fieldName]: value }))
  }

  const handleClose = (reason: 'save' | 'cancel' | 'escape' | 'backdrop') => {
    analytics.trackModalClose(reason, Date.now() - modalOpenTime)
    onClose()
  }

  const handleAddEmail = () => {
    analytics.trackDynamicFieldAction('email', 'add', formData.emails?.length || 0)
    // Add email field...
  }

  // ... rest of component
}
*/