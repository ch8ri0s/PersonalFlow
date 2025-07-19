import React, { useState, useEffect } from 'react'
import '../../styles/BulkAddContactModal.css'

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
  relevanceScore?: number
  relationshipType?: string
  suggestedAction?: string
  analysisMetadata?: {
    businessRelevance: number
    engagementQuality: number
    keyIndicators: string[]
    confidence: number
  }
}

interface ContactFormData {
  firstName: string
  lastName: string
  email: string
  company: string
  jobTitle: string
  phone: string
  notes: string
}

interface BulkAddContactModalProps {
  isOpen: boolean
  onClose: () => void
  suggestions: ContactSuggestion[]
  onContactsAdded: (addedSuggestionIds: string[]) => void
}

const BulkAddContactModal: React.FC<BulkAddContactModalProps> = ({
  isOpen,
  onClose,
  suggestions,
  onContactsAdded
}) => {
  const [contactsData, setContactsData] = useState<Record<string, ContactFormData>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [excludedSuggestions, setExcludedSuggestions] = useState<Set<string>>(new Set())

  // Initialize contact data when suggestions change
  useEffect(() => {
    if (suggestions.length > 0) {
      const initialData: Record<string, ContactFormData> = {}
      
      suggestions.forEach(suggestion => {
        initialData[suggestion.id] = {
          firstName: suggestion.additionalData.suggestedFirstName || suggestion.name.split(' ')[0] || '',
          lastName: suggestion.additionalData.suggestedLastName || suggestion.name.split(' ').slice(1).join(' ') || '',
          email: suggestion.email,
          company: suggestion.additionalData.company || '',
          jobTitle: '',
          phone: '',
          notes: `Added from Gmail (${suggestion.frequency} interactions, last contact: ${new Date(suggestion.lastContact).toLocaleDateString()})`
        }
      })
      
      setContactsData(initialData)
      setExcludedSuggestions(new Set())
    }
  }, [suggestions])

  const handleInputChange = (suggestionId: string, field: keyof ContactFormData, value: string) => {
    setContactsData(prev => ({
      ...prev,
      [suggestionId]: {
        ...prev[suggestionId],
        [field]: value
      }
    }))
  }

  const handleExcludeToggle = (suggestionId: string, excluded: boolean) => {
    setExcludedSuggestions(prev => {
      const newSet = new Set(prev)
      if (excluded) {
        newSet.add(suggestionId)
      } else {
        newSet.delete(suggestionId)
      }
      return newSet
    })
  }

  const handleAddAll = async () => {
    setLoading(true)
    setError(null)
    
    const contactsToAdd = suggestions.filter(s => !excludedSuggestions.has(s.id))
    const addedIds: string[] = []
    const errors: string[] = []

    try {
      for (const suggestion of contactsToAdd) {
        const contactData = contactsData[suggestion.id]
        
        if (!contactData.firstName.trim() || !contactData.email.trim()) {
          errors.push(`${suggestion.name}: First name and email are required`)
          continue
        }

        try {
          const result = await window.api.createContact({
            first_name: contactData.firstName.trim(),
            last_name: contactData.lastName.trim(),
            email: contactData.email.trim(),
            company: contactData.company.trim() || undefined,
            job_title: contactData.jobTitle.trim() || undefined,
            phone: contactData.phone.trim() || undefined,
            notes: contactData.notes.trim() || undefined
          })

          if (result.success) {
            addedIds.push(suggestion.id)
            
            // Submit feedback about successful suggestion
            try {
              await window.api['gmail:submitFeedback'](
                suggestion.id,
                suggestion.email,
                'thumbs_up',
                'bulk_add_operation',
                'Successfully added from bulk operation',
                suggestion.relevanceScore,
                true
              )
            } catch (feedbackError) {
              console.warn('Failed to submit feedback:', feedbackError)
            }
          } else {
            errors.push(`${suggestion.name}: ${(result as any).error || 'Failed to create contact'}`)
          }
        } catch (error) {
          console.error('Error creating contact:', error)
          errors.push(`${suggestion.name}: Failed to create contact`)
        }
      }

      if (addedIds.length > 0) {
        onContactsAdded(addedIds)
      }

      if (errors.length > 0) {
        setError(`Some contacts could not be added:\n${errors.join('\n')}`)
      }

    } catch (error) {
      console.error('Bulk add failed:', error)
      setError('Failed to add contacts. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const includedCount = suggestions.length - excludedSuggestions.size

  if (!isOpen) return null

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="bulk-add-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Add {suggestions.length} Contacts</h2>
          <button className="close-button" onClick={onClose}>✕</button>
        </div>

        <div className="modal-content">
          {error && (
            <div className="error-message">
              {error.split('\n').map((line, index) => (
                <div key={index}>{line}</div>
              ))}
            </div>
          )}

          <div className="bulk-controls">
            <p className="bulk-summary">
              Review and edit contact details below. {includedCount} of {suggestions.length} contacts will be added.
            </p>
          </div>

          <div className="contacts-list">
            {suggestions.map((suggestion) => {
              const isExcluded = excludedSuggestions.has(suggestion.id)
              const contactData = contactsData[suggestion.id] || {}

              return (
                <div 
                  key={suggestion.id} 
                  className={`contact-item ${isExcluded ? 'excluded' : ''}`}
                >
                  <div className="contact-header">
                    <label className="include-checkbox">
                      <input
                        type="checkbox"
                        checked={!isExcluded}
                        onChange={(e) => handleExcludeToggle(suggestion.id, !e.target.checked)}
                      />
                      <strong>{suggestion.name}</strong>
                    </label>
                    <span className="contact-email">{suggestion.email}</span>
                  </div>

                  {!isExcluded && (
                    <div className="contact-form">
                      <div className="form-row">
                        <div className="form-group">
                          <label>First Name *</label>
                          <input
                            type="text"
                            value={contactData.firstName || ''}
                            onChange={(e) => handleInputChange(suggestion.id, 'firstName', e.target.value)}
                            placeholder="First name"
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label>Last Name</label>
                          <input
                            type="text"
                            value={contactData.lastName || ''}
                            onChange={(e) => handleInputChange(suggestion.id, 'lastName', e.target.value)}
                            placeholder="Last name"
                          />
                        </div>
                      </div>

                      <div className="form-row">
                        <div className="form-group">
                          <label>Email *</label>
                          <input
                            type="email"
                            value={contactData.email || ''}
                            onChange={(e) => handleInputChange(suggestion.id, 'email', e.target.value)}
                            placeholder="Email address"
                            required
                          />
                        </div>
                        <div className="form-group">
                          <label>Company</label>
                          <input
                            type="text"
                            value={contactData.company || ''}
                            onChange={(e) => handleInputChange(suggestion.id, 'company', e.target.value)}
                            placeholder="Company name"
                          />
                        </div>
                      </div>

                      <div className="form-row">
                        <div className="form-group">
                          <label>Job Title</label>
                          <input
                            type="text"
                            value={contactData.jobTitle || ''}
                            onChange={(e) => handleInputChange(suggestion.id, 'jobTitle', e.target.value)}
                            placeholder="Job title"
                          />
                        </div>
                        <div className="form-group">
                          <label>Phone</label>
                          <input
                            type="tel"
                            value={contactData.phone || ''}
                            onChange={(e) => handleInputChange(suggestion.id, 'phone', e.target.value)}
                            placeholder="Phone number"
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label>Notes</label>
                        <textarea
                          value={contactData.notes || ''}
                          onChange={(e) => handleInputChange(suggestion.id, 'notes', e.target.value)}
                          placeholder="Additional notes"
                          rows={2}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="modal-actions">
          <button className="cancel-button" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button 
            className="add-all-button" 
            onClick={handleAddAll}
            disabled={loading || includedCount === 0}
          >
            {loading ? 'Adding...' : `Add All (${includedCount})`}
          </button>
        </div>
      </div>
    </div>
  )
}

export default BulkAddContactModal