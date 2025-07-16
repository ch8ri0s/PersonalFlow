import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import GmailContactModal from './ContactIntelligence/GmailContactModal'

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
    } else {
      setLoading(true)
    }
    
    setError(null)

    try {
      const result = await window.api['gmail:getContactSuggestions']()
      if (result.success) {
        // Filter out blacklisted suggestions
        const filteredSuggestions = result.data.filter(
          (suggestion: ContactSuggestion) => !blacklistedIds.has(suggestion.id)
        )
        setSuggestions(filteredSuggestions)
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
  }, [blacklistedIds])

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
      const result = await window.api['gmail:rejectSuggestion'](suggestion.id)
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
    const currentScrollY = window.scrollY
    
    // In a real implementation, this would fetch more suggestions
    // For now, we'll just maintain scroll position
    setTimeout(() => {
      window.scrollTo(0, currentScrollY)
    }, 100)
  }

  const handleResetBlacklist = () => {
    if (window.confirm('Are you sure you want to reset the blacklist? This will clear all previously dismissed suggestions.')) {
      setBlacklistedIds(new Set())
      setSuccessMessage('Blacklist cleared. You may see previously dismissed suggestions.')
      setTimeout(() => setSuccessMessage(null), 3000)
    }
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
    <div className="gmail-integration">
      <div className="connection-status">
        <h3>Gmail Integration</h3>
        <p>Connected as {connectionStatus.email}</p>
        <button onClick={handleDisconnect} className="disconnect-button">
          Disconnect
        </button>
      </div>

      <div className="suggestions-section">
        <div className="suggestions-header">
          <h4>Contact Suggestions</h4>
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
          <div className="suggestions-list">
            {suggestions.map((suggestion) => (
              <div key={suggestion.id} className="suggestion-item">
                <div className="suggestion-content">
                  <div className="suggestion-header">
                    <button
                      className="contact-name"
                      onClick={() => handleContactClick(suggestion)}
                    >
                      {suggestion.name}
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
                    <p className="frequency">
                      {formatFrequency(suggestion.frequency, suggestion.source)}
                    </p>
                    <p className="last-contact">
                      Last contact: {formatDate(suggestion.lastContact)}
                    </p>
                    <p className="source">
                      From {suggestion.source}
                    </p>
                  </div>
                </div>
                
                <button
                  className="add-button"
                  onClick={() => handleAddContact(suggestion)}
                >
                  Add
                </button>
              </div>
            ))}
          </div>
        )}

        {suggestions.length >= 10 && (
          <button onClick={handleLoadMore} className="load-more-button">
            Load More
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
    </div>
  )
}

export { GmailIntegration }
export default GmailIntegration