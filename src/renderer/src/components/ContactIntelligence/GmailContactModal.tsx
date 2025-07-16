import React, { useState, useEffect, useCallback } from 'react'

interface ContactSuggestion {
  id: string
  name: string
  email: string
  frequency: number
  lastContact: Date
  source: 'gmail' | 'calendar'
  additionalData: {
    company?: string
    suggestedFirstName?: string
    suggestedLastName?: string
  }
}

interface ContactDetail {
  id: string
  name: string
  email: string
  frequency: number
  lastContact: Date
  source: 'gmail' | 'calendar'
  interactions: {
    emails: Array<{
      id: string
      subject: string
      date: Date
      direction: 'sent' | 'received'
      snippet?: string
    }>
    meetings: Array<{
      id: string
      title: string
      date: Date
      attendees: string[]
    }>
  }
  suggestedFields?: {
    first_name?: string
    last_name?: string
    company?: string
    job_title?: string
    notes?: string
  }
}

interface GmailContactModalProps {
  open?: boolean
  isOpen?: boolean
  onOpenChange?: (open: boolean) => void
  onClose?: () => void
  contactId?: string
  suggestion?: ContactSuggestion
  onAddContact?: (contact: any) => void
  onContactAdded?: (suggestion: ContactSuggestion) => void
  onSuggestionRejected?: (suggestion: ContactSuggestion) => void
  loading?: boolean
}

const GmailContactModal: React.FC<GmailContactModalProps> = ({
  open,
  isOpen,
  onOpenChange,
  onClose,
  contactId,
  suggestion,
  onAddContact,
  onContactAdded,
  onSuggestionRejected,
  loading: propLoading
}) => {
  // Handle both prop patterns
  const modalOpen = open !== undefined ? open : (isOpen || false)
  const handleClose = () => {
    if (onOpenChange) {
      onOpenChange(false)
    }
    if (onClose) {
      onClose()
    }
  }
  
  // Early return if modal should not be displayed
  if (!modalOpen) return null
  
  // If neither suggestion nor contactId is provided, show an error state
  if (!suggestion && !contactId) {
    return (
      <div className="modal-backdrop" onClick={handleClose} data-testid="modal-backdrop">
        <div className="modal-content" role="dialog" aria-modal="true">
          <div className="modal-header">
            <h2>Error</h2>
            <button className="modal-close" onClick={handleClose} aria-label="Close modal">
              ×
            </button>
          </div>
          <div className="modal-body">
            <div className="error">No contact information provided</div>
          </div>
        </div>
      </div>
    )
  }
  const [contactDetail, setContactDetail] = useState<ContactDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    company: '',
    job_title: '',
    notes: ''
  })
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [showUndo, setShowUndo] = useState(false)
  const [undoTimeout, setUndoTimeout] = useState<NodeJS.Timeout | null>(null)

  const loadContactDetail = useCallback(async () => {
    // Handle both contactId and suggestion.id
    const id = contactId || suggestion?.id
    if (!id) return

    setLoading(true)
    setError(null)

    try {
      const result = await window.api['gmail:getContactDetail'](id)
      if (result.success) {
        setContactDetail(result.data)
        // Prefill form with suggested data
        if (result.data.suggestedFields) {
          setFormData({
            first_name: result.data.suggestedFields.first_name || '',
            last_name: result.data.suggestedFields.last_name || '',
            email: result.data.email || '',
            company: result.data.suggestedFields.company || '',
            job_title: result.data.suggestedFields.job_title || '',
            notes: result.data.suggestedFields.notes || ''
          })
        }
      } else {
        setError('Error loading contact details')
      }
    } catch (error) {
      setError('Error loading contact details')
      console.error('Failed to load contact details:', error)
    } finally {
      setLoading(false)
    }
  }, [contactId, suggestion?.id])

  useEffect(() => {
    if (modalOpen) {
      loadContactDetail()
    }
  }, [modalOpen, loadContactDetail])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose()
      }
    }

    if (modalOpen) {
      document.addEventListener('keydown', handleEscape)
      return () => document.removeEventListener('keydown', handleEscape)
    }
  }, [modalOpen])

  const validateForm = () => {
    const errors: Record<string, string> = {}

    if (!formData.first_name.trim()) {
      errors.first_name = 'First name is required'
    }

    if (!formData.email.trim()) {
      errors.email = 'Email is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = 'Invalid email format'
    }

    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validateForm()) {
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const result = await window.api.createContact(formData)
      if (result.success) {
        setShowFeedback(true)
        setTimeout(() => {
          if (onAddContact) {
            onAddContact(result.data)
          }
          if (onContactAdded && suggestion) {
            onContactAdded(suggestion)
          }
          handleClose()
        }, 1000)
      } else {
        setError(result.error || 'Failed to create contact')
      }
    } catch (error) {
      setError('Failed to create contact')
      console.error('Failed to create contact:', error)
    } finally {
      setSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (!suggestion) return
    
    setRejecting(true)
    setError(null)

    try {
      const result = await window.api['gmail:rejectSuggestion'](suggestion.id)
      if (result.success) {
        setShowUndo(true)
        
        // Set up undo timeout
        const timeout = setTimeout(() => {
          setShowUndo(false)
          if (onSuggestionRejected) {
            onSuggestionRejected(suggestion)
          }
          handleClose()
        }, 5000)
        
        setUndoTimeout(timeout)
      } else {
        setError('Failed to reject suggestion')
      }
    } catch (error) {
      setError('Failed to reject suggestion')
      console.error('Failed to reject suggestion:', error)
    } finally {
      setRejecting(false)
    }
  }

  const handleUndo = () => {
    if (undoTimeout) {
      clearTimeout(undoTimeout)
      setUndoTimeout(null)
    }
    setShowUndo(false)
    setRejecting(false)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
    
    // Clear validation error when user starts typing
    if (validationErrors[name]) {
      setValidationErrors(prev => ({
        ...prev,
        [name]: ''
      }))
    }
  }

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
  }

  return (
    <div 
      className="modal-backdrop" 
      onClick={handleBackdropClick}
      data-testid="modal-backdrop"
    >
      <div className="modal-content" role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2>Add Contact from Gmail</h2>
          <button 
            className="modal-close" 
            onClick={handleClose}
            aria-label="Close modal"
          >
            ×
          </button>
          {onSuggestionRejected && (
            <button 
              className="reject-suggestion-button"
              onClick={handleReject}
              disabled={rejecting}
              aria-label="Reject suggestion"
            >
              ❌
            </button>
          )}
        </div>

        <div className="modal-body">
          {loading ? (
            <div className="loading">Loading contact details...</div>
          ) : error ? (
            <div className="error">{error}</div>
          ) : showFeedback ? (
            <div className="feedback-section">
              <div className="success-message">
                Contact added! Was this suggestion helpful?
              </div>
              <div className="feedback-buttons">
                <button aria-label="Thumbs up">👍</button>
                <button aria-label="Thumbs down">👎</button>
              </div>
            </div>
          ) : showUndo ? (
            <div className="undo-section">
              <div className="rejection-message">
                Suggestion rejected
              </div>
              <button onClick={handleUndo}>Undo</button>
            </div>
          ) : (
            <>
              {contactDetail && (
                <div className="contact-summary">
                  <h3>{contactDetail.name}</h3>
                  <p>{contactDetail.email}</p>
                  <p>{contactDetail.frequency} interactions</p>
                  <p>Last contact: {formatDate(contactDetail.lastContact)}</p>
                  
                  <div className="interactions-section">
                    <h4>Recent Interactions</h4>
                    
                    {contactDetail.interactions.emails.map((email) => (
                      <div key={email.id} className="interaction-item">
                        <div className="interaction-header">
                          <span className="interaction-subject">{email.subject}</span>
                          <span className="interaction-direction">{email.direction}</span>
                        </div>
                        <div className="interaction-snippet">{email.snippet}</div>
                        <div className="interaction-date">{formatDate(email.date)}</div>
                      </div>
                    ))}
                    
                    {contactDetail.interactions.meetings.map((meeting) => (
                      <div key={meeting.id} className="interaction-item">
                        <div className="interaction-header">
                          <span className="interaction-subject">{meeting.title}</span>
                          <span className="interaction-type">meeting</span>
                        </div>
                        <div className="interaction-date">{formatDate(meeting.date)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="contact-form">
                <div className="form-group">
                  <label htmlFor="first_name">First Name *</label>
                  <input
                    type="text"
                    id="first_name"
                    name="first_name"
                    value={formData.first_name}
                    onChange={handleChange}
                    className={validationErrors.first_name ? 'error' : ''}
                  />
                  {validationErrors.first_name && (
                    <span className="error-text">{validationErrors.first_name}</span>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="last_name">Last Name</label>
                  <input
                    type="text"
                    id="last_name"
                    name="last_name"
                    value={formData.last_name}
                    onChange={handleChange}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="email">Email *</label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    className={validationErrors.email ? 'error' : ''}
                  />
                  {validationErrors.email && (
                    <span className="error-text">{validationErrors.email}</span>
                  )}
                </div>

                <div className="form-group">
                  <label htmlFor="company">Company</label>
                  <input
                    type="text"
                    id="company"
                    name="company"
                    value={formData.company}
                    onChange={handleChange}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="job_title">Job Title</label>
                  <input
                    type="text"
                    id="job_title"
                    name="job_title"
                    value={formData.job_title}
                    onChange={handleChange}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="notes">Notes</label>
                  <textarea
                    id="notes"
                    name="notes"
                    value={formData.notes}
                    onChange={handleChange}
                    rows={3}
                  />
                </div>

                <div className="form-actions">
                  <button type="button" onClick={handleClose}>
                    Cancel
                  </button>
                  <button 
                    type="submit" 
                    disabled={submitting}
                    className="primary"
                  >
                    {submitting ? 'Adding...' : 'Add Contact'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default GmailContactModal