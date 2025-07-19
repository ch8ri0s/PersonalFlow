import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import GmailContactModal from './ContactIntelligence/GmailContactModal'
import BulkAddContactModal from './ContactIntelligence/BulkAddContactModal'
import '../styles/GmailIntegration.css'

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
  // Enhanced LLM-powered fields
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

interface ConnectionStatus {
  connected: boolean
  email?: string
}

const GmailIntegration: React.FC = () => {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>({ connected: false })
  const [suggestions, setSuggestions] = useState<ContactSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedSuggestion, setSelectedSuggestion] = useState<ContactSuggestion | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [blacklistedIds, setBlacklistedIds] = useState<Set<string>>(new Set())
  const [undoTimeout, setUndoTimeout] = useState<NodeJS.Timeout | null>(null)
  const [recentlyRejected, setRecentlyRejected] = useState<{
    suggestion: ContactSuggestion
    timeout: NodeJS.Timeout
  } | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [offset, setOffset] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selectedSuggestions, setSelectedSuggestions] = useState<Set<string>>(new Set())
  const [bulkModalOpen, setBulkModalOpen] = useState(false)
  const navigate = useNavigate()

  const checkConnectionStatus = useCallback(async () => {
    try {
      const result = await window.api['gmail:getConnectionStatus']()
      if (result.success) {
        setConnectionStatus(result.data)
      }
    } catch (error) {
      console.error('Failed to check connection status:', error)
    }
  }, [])

  const loadSuggestions = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true)
      setOffset(0) // Reset offset on refresh
    } else {
      setLoading(true)
    }
    
    setError(null)

    try {
      const result = await window.api['gmail:getContactSuggestions'](10, isRefresh ? 0 : offset)
      if (result.success) {
        // Filter out blacklisted suggestions
        const filteredSuggestions = result.data.filter(
          (suggestion: ContactSuggestion) => !blacklistedIds.has(suggestion.id)
        )
        
        if (isRefresh) {
          setSuggestions(filteredSuggestions)
          setOffset(filteredSuggestions.length)
        } else {
          setSuggestions(filteredSuggestions)
          setOffset(filteredSuggestions.length)
        }
        
        // Check if there are more results
        setHasMore(result.data.length === 10)
      } else {
        setError('Error loading suggestions')
      }
    } catch (error) {
      setError('Error loading suggestions')
      console.error('Failed to load suggestions:', error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [blacklistedIds, offset])

  useEffect(() => {
    checkConnectionStatus()
  }, [checkConnectionStatus])

  useEffect(() => {
    if (connectionStatus.connected) {
      loadSuggestions()
    }
  }, [connectionStatus.connected, loadSuggestions])

  const handleConnect = async () => {
    try {
      const result = await window.api['gmail:startOAuth']()
      if (result.success) {
        // OAuth flow initiated, check status after delay
        setTimeout(() => {
          checkConnectionStatus()
        }, 1000)
      } else {
        setError('Failed to connect to Gmail')
      }
    } catch (error) {
      setError('Failed to connect to Gmail')
      console.error('OAuth failed:', error)
    }
  }

  const handleDisconnect = async () => {
    try {
      const result = await window.api['gmail:disconnect']()
      if (result.success) {
        setConnectionStatus({ connected: false })
        setSuggestions([])
      }
    } catch (error) {
      console.error('Failed to disconnect:', error)
    }
  }

  const handleRefresh = () => {
    loadSuggestions(true)
  }

  const handleContactClick = (suggestion: ContactSuggestion) => {
    setSelectedSuggestion(suggestion)
    setModalOpen(true)
  }

  const handleAddContact = (suggestion: ContactSuggestion) => {
    setSelectedSuggestion(suggestion)
    setModalOpen(true)
  }

  const handleContactAdded = (suggestion: ContactSuggestion) => {
    // Remove from suggestions list
    setSuggestions(prev => prev.filter(s => s.id !== suggestion.id))
    setModalOpen(false)
    setSelectedSuggestion(null)
  }

  const handleRejectSuggestion = async (suggestion: ContactSuggestion) => {
    try {
      const result = await window.api['gmail:rejectSuggestion'](suggestion.id, suggestion.email)
      if (result.success) {
        // Remove from suggestions immediately
        setSuggestions(prev => prev.filter(s => s.id !== suggestion.id))
        
        // Add to blacklist
        setBlacklistedIds(prev => new Set(prev).add(suggestion.id))
        
        // Clear any existing undo timeout
        if (recentlyRejected) {
          clearTimeout(recentlyRejected.timeout)
        }
        
        // Set up undo option for 5 seconds
        const timeout = setTimeout(() => {
          setRecentlyRejected(null)
        }, 5000)
        
        setRecentlyRejected({ suggestion, timeout })
      } else {
        setError('Failed to reject suggestion')
      }
    } catch (error) {
      setError('Failed to reject suggestion')
      console.error('Failed to reject suggestion:', error)
    }
  }

  const handleUndoRejection = () => {
    if (recentlyRejected) {
      clearTimeout(recentlyRejected.timeout)
      
      // Remove from blacklist
      setBlacklistedIds(prev => {
        const newSet = new Set(prev)
        newSet.delete(recentlyRejected.suggestion.id)
        return newSet
      })
      
      // Add back to suggestions
      setSuggestions(prev => [...prev, recentlyRejected.suggestion])
      
      setRecentlyRejected(null)
    }
  }

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return
    
    setLoadingMore(true)
    setError(null)
    
    // Store current scroll position
    const currentScrollY = window.scrollY
    
    try {
      const result = await window.api['gmail:getContactSuggestions'](10, offset)
      if (result.success) {
        // Filter out blacklisted suggestions
        const filteredSuggestions = result.data.filter(
          (suggestion: ContactSuggestion) => !blacklistedIds.has(suggestion.id)
        )
        
        // Append new suggestions to existing list
        setSuggestions(prev => [...prev, ...filteredSuggestions])
        setOffset(prev => prev + filteredSuggestions.length)
        
        // Check if there are more results
        setHasMore(result.data.length === 10)
        
        // Maintain scroll position as specified in the scenario
        setTimeout(() => {
          window.scrollTo(0, currentScrollY)
        }, 100)
      } else {
        setError('Error loading more suggestions')
      }
    } catch (error) {
      setError('Error loading more suggestions')
      console.error('Failed to load more suggestions:', error)
    } finally {
      setLoadingMore(false)
    }
  }

  const handleResetBlacklist = () => {
    if (window.confirm('Are you sure you want to reset the blacklist? This will clear all previously dismissed suggestions.')) {
      setBlacklistedIds(new Set())
      setSuccessMessage('Blacklist cleared. You may see previously dismissed suggestions.')
      setTimeout(() => setSuccessMessage(null), 3000)
    }
  }

  const handleSuggestionSelect = (suggestionId: string, selected: boolean) => {
    setSelectedSuggestions(prev => {
      const newSet = new Set(prev)
      if (selected) {
        newSet.add(suggestionId)
      } else {
        newSet.delete(suggestionId)
      }
      return newSet
    })
  }

  const handleSelectAll = () => {
    const allIds = suggestions.map(s => s.id)
    setSelectedSuggestions(new Set(allIds))
  }

  const handleDeselectAll = () => {
    setSelectedSuggestions(new Set())
  }

  const handleOpenBulkModal = () => {
    setBulkModalOpen(true)
  }

  const handleBulkContactsAdded = (addedSuggestionIds: string[]) => {
    // Remove from suggestions list
    setSuggestions(prev => prev.filter(s => !addedSuggestionIds.includes(s.id)))
    
    // Clear selection
    setSelectedSuggestions(new Set())
    
    // Close modal
    setBulkModalOpen(false)
    
    // Show success message
    setSuccessMessage(`${addedSuggestionIds.length} contacts added successfully`)
    setTimeout(() => setSuccessMessage(null), 3000)
  }

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
  }

  const formatFrequency = (frequency: number, source: string) => {
    if (source === 'gmail') {
      return `${frequency} email${frequency !== 1 ? 's' : ''}`
    } else {
      return `${frequency} interaction${frequency !== 1 ? 's' : ''}`
    }
  }

  const getRelevanceScoreClass = (score?: number) => {
    if (!score) return ''
    if (score >= 0.7) return 'high'
    if (score >= 0.4) return 'medium'
    return 'low'
  }

  const formatRelevanceScore = (score?: number) => {
    if (!score) return null
    return `${Math.round(score * 100)}% relevant`
  }

  if (!connectionStatus.connected) {
    return (
      <div className="gmail-integration">
        <div className="connection-status">
          <h3>Gmail Integration</h3>
          <p>Not connected to Gmail</p>
          <button onClick={handleConnect} className="connect-button">
            Connect Gmail
          </button>
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    )
  }

  return (
    <div className="gmail-integration gmail-integration-v2" data-version="2.0">
      <div className="connection-status">
        <h3>Gmail Integration</h3>
        <p>Connected as {connectionStatus.email}</p>
        <button onClick={handleDisconnect} className="disconnect-button">
          Disconnect
        </button>
      </div>

      <div className="suggestions-section">
        <div className="suggestions-header">
          <h4>Contact Suggestions (LLM-Enhanced v2.0 🎯)</h4>
          <button onClick={handleRefresh} disabled={refreshing}>
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {successMessage && (
          <div className="success-message">
            {successMessage}
          </div>
        )}

        {recentlyRejected && (
          <div className="undo-notification">
            <span>Suggestion dismissed</span>
            <button onClick={handleUndoRejection}>Undo</button>
          </div>
        )}

        {error && <div className="error">{error}</div>}

        {loading ? (
          <div className="loading">Loading suggestions...</div>
        ) : suggestions.length === 0 ? (
          <div className="no-suggestions">No suggestions found</div>
        ) : (
          <>
            {suggestions.length > 1 && (
              <div className="bulk-selection-controls">
                <div className="selection-actions">
                  <label className="select-all">
                    <input
                      type="checkbox"
                      checked={selectedSuggestions.size === suggestions.length && suggestions.length > 0}
                      onChange={(e) => e.target.checked ? handleSelectAll() : handleDeselectAll()}
                    />
                    Select All
                  </label>
                  {selectedSuggestions.size > 0 && (
                    <span className="selection-count">
                      {selectedSuggestions.size} selected
                    </span>
                  )}
                </div>
                {selectedSuggestions.size > 0 && (
                  <button 
                    className="bulk-add-button"
                    onClick={handleOpenBulkModal}
                  >
                    Add Selected ({selectedSuggestions.size})
                  </button>
                )}
              </div>
            )}
            
            <div className="suggestions-list">
              {suggestions.map((suggestion) => (
                <div 
                  key={suggestion.id} 
                  className={`suggestion-item ${selectedSuggestions.has(suggestion.id) ? 'selected' : ''}`}
                  data-llm-enhanced={!!suggestion.relevanceScore}
                >
                  {suggestions.length > 1 && (
                    <div className="suggestion-checkbox">
                      <input
                        type="checkbox"
                        checked={selectedSuggestions.has(suggestion.id)}
                        onChange={(e) => handleSuggestionSelect(suggestion.id, e.target.checked)}
                        aria-label={`Select ${suggestion.name}`}
                      />
                    </div>
                  )}
                  
                  <div className="suggestion-content">
                    <div className="suggestion-header">
                      <button
                        className="contact-name"
                        onClick={() => handleContactClick(suggestion)}
                      >
                        {suggestion.name}
                        {suggestion.relevanceScore && (
                          <span 
                            className={`relevance-score ${getRelevanceScoreClass(suggestion.relevanceScore)}`}
                          >
                            {formatRelevanceScore(suggestion.relevanceScore)}
                          </span>
                        )}
                      </button>
                      <button
                        className="reject-button"
                        onClick={() => handleRejectSuggestion(suggestion)}
                        aria-label="Reject suggestion"
                      >
                        ❌
                      </button>
                    </div>
                  
                  <div className="suggestion-details">
                    <p className="email">{suggestion.email}</p>
                    {suggestion.additionalData.company && (
                      <p className="company">{suggestion.additionalData.company}</p>
                    )}
                    {suggestion.relationshipType && (
                      <p className="relationship-type">
                        Relationship: {suggestion.relationshipType}
                      </p>
                    )}
                    <p className="frequency">
                      {formatFrequency(suggestion.frequency, suggestion.source)}
                    </p>
                    <p className="last-contact">
                      Last contact: {formatDate(suggestion.lastContact)}
                    </p>
                    <p className="source">
                      From {suggestion.source}
                    </p>
                    {suggestion.analysisMetadata?.keyIndicators && suggestion.analysisMetadata.keyIndicators.length > 0 && (
                      <p className="key-indicators">
                        Key: {suggestion.analysisMetadata.keyIndicators.slice(0, 2).join(', ')}
                      </p>
                    )}
                  </div>
                </div>
                
                <button
                  className="add-button"
                  onClick={() => handleAddContact(suggestion)}
                >
                  {suggestion.suggestedAction === 'high_priority_add' ? 'Priority Add' : 'Add'}
                </button>
              </div>
            ))}
          </div>
          </>
        )}

        {hasMore && suggestions.length > 0 && (
          <button 
            onClick={handleLoadMore} 
            className="load-more-button"
            disabled={loadingMore}
          >
            {loadingMore ? 'Loading...' : 'Load More'}
          </button>
        )}

        {blacklistedIds.size > 0 && (
          <button onClick={handleResetBlacklist} className="reset-blacklist-button">
            Reset Blacklist
          </button>
        )}
      </div>

      {modalOpen && selectedSuggestion && (
        <GmailContactModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false)
            setSelectedSuggestion(null)
          }}
          suggestion={selectedSuggestion}
          onContactAdded={handleContactAdded}
          onSuggestionRejected={handleRejectSuggestion}
        />
      )}

      {bulkModalOpen && selectedSuggestions.size > 0 && (
        <BulkAddContactModal
          isOpen={bulkModalOpen}
          onClose={() => setBulkModalOpen(false)}
          suggestions={suggestions.filter(s => selectedSuggestions.has(s.id))}
          onContactsAdded={handleBulkContactsAdded}
        />
      )}
    </div>
  )
}

export { GmailIntegration }
export default GmailIntegration