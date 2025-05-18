/**
 * Enhanced EnhancementSidebar component
 * This version uses ReactDOM.createPortal to render the sidebar directly into the document body
 * to avoid any CSS inheritance issues
 */
import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import type { Contact } from '../../../types/database';
import { ChangeHighlighter } from './ChangeHighlighter';
import { EnhancementProgress, EnhancementProgressStep } from './EnhancementProgress';
import { RelationshipDiscovery, Relationship } from './RelationshipDiscovery';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import './EnhancementSidebar.css';
import './EnhancementProgress.css';
import './ConfidenceIndicator.css';
import './RelationshipDiscovery.css';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface EnhancementSidebarProps {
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
}

// Create the portal container if it doesn't exist
const getOrCreatePortalContainer = () => {
  let container = document.getElementById('enhancement-sidebar-portal');
  if (!container) {
    container = document.createElement('div');
    container.id = 'enhancement-sidebar-portal';
    document.body.appendChild(container);
    
    // Apply critical styles directly to ensure proper rendering
    container.style.position = 'fixed';
    container.style.top = '0';
    container.style.left = 'auto'; // Not on the left
    container.style.right = '0'; // Explicitly on the right
    container.style.bottom = '0';
    container.style.width = '450px'; // Fixed width
    container.style.zIndex = '99999'; // Very high z-index
    container.style.pointerEvents = 'none';
  }
  return container;
};

export const EnhancementSidebar: React.FC<EnhancementSidebarProps> = ({
  open,
  onClose,
  contact,
  enrichedContact,
  enhancementResults = [],
  relationships = [],
  rawAIOutput,
  loading = false,
  currentStep = 'initialize',
  progress = 0,
  onAccept,
  onReject,
  onFieldAccept,
  onFieldReject,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship
}) => {
  const [activeTab, setActiveTab] = useState<'suggested' | 'relationships' | 'raw'>('suggested');
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>({});
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>({});
  
  // Enhancement process steps
  const [steps, setSteps] = useState<EnhancementProgressStep[]>([
    { id: 'initialize', label: 'Initializing...', status: 'waiting' },
    { id: 'search', label: 'Searching profiles', status: 'waiting' },
    { id: 'analyze', label: 'Analyzing data', status: 'waiting' },
    { id: 'relationships', label: 'Finding relationships', status: 'waiting' },
    { id: 'complete', label: 'Completing enhancement', status: 'waiting' }
  ]);
  
  // Update steps based on current step and progress
  useEffect(() => {
    if (!loading) {
      // Set all steps to completed when not loading
      setSteps(prev => prev.map(step => ({
        ...step,
        status: 'completed'
      })));
      return;
    }
    
    setSteps(prev => prev.map(step => {
      // Current step is in progress
      if (step.id === currentStep) {
        return { ...step, status: 'in-progress' };
      }
      
      // Steps before current are completed
      const currentIndex = prev.findIndex(s => s.id === currentStep);
      const stepIndex = prev.findIndex(s => s.id === step.id);
      
      if (stepIndex < currentIndex) {
        return { ...step, status: 'completed' };
      }
      
      // Steps after current are waiting
      return { ...step, status: 'waiting' };
    }));
  }, [loading, currentStep]);

  // Check for dark mode
  const [isDarkMode, setIsDarkMode] = useState(() => {
    // Check if the user has dark mode enabled
    if (typeof window !== 'undefined') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Set a body attribute to help with CSS overrides when the sidebar is open
  useEffect(() => {
    if (open) {
      document.body.setAttribute('data-enhancement-sidebar-open', 'true');
    } else {
      document.body.removeAttribute('data-enhancement-sidebar-open');
    }
    
    return () => {
      document.body.removeAttribute('data-enhancement-sidebar-open');
    };
  }, [open]);

  // Update dark mode if the user changes their system preference
  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      setIsDarkMode(e.matches);
    };
    
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // Accept a field
  const handleFieldAccept = (field: string, value: any) => {
    setAcceptedFields((prev) => ({ ...prev, [field]: true }));
    setRejectedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldAccept && onFieldAccept(field, value);
  };

  // Reject a field
  const handleFieldReject = (field: string) => {
    setRejectedFields((prev) => ({ ...prev, [field]: true }));
    setAcceptedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldReject && onFieldReject(field);
  };

  // Accept all remaining fields
  const handleAcceptAll = () => {
    if (!enrichedContact) return;
    
    // Get all fields that have changes
    const changedFields = enhancementResults.map(result => result.field);
    
    // Mark all fields as accepted
    const newAccepted: Record<string, boolean> = {};
    changedFields.forEach((field) => {
      if (!acceptedFields[field] && !rejectedFields[field]) {
        newAccepted[field] = true;
      }
    });
    
    setAcceptedFields((prev) => ({ ...prev, ...newAccepted }));
    
    // Create a merged contact with all accepted changes
    const merged = { ...contact };
    changedFields.forEach((field) => {
      if (newAccepted[field] || acceptedFields[field]) {
        merged[field] = enrichedContact[field];
      }
    });
    
    onAccept && onAccept(merged);
  };

  if (!open) return null;

  // Create the sidebar content
  const sidebarContent = (
    <aside
      className={`enhancement-sidebar${open ? ' open' : ''}`}
      aria-modal="false" // Not a modal anymore, allows interaction with main window
      role="complementary" // Changed to complementary role since it's not a dialog
      tabIndex={-1}
      style={{ 
        position: 'fixed',
        top: 0, 
        left: 'auto', // Not on the left
        right: 0, // Explicitly on the right
        bottom: 0, 
        width: '450px', // Fixed width
        zIndex: 9999,
        pointerEvents: 'none'
      }}
    >
      <div 
        className="enhancement-sidebar__backdrop" 
        onClick={onClose} 
        aria-label="Close sidebar"
        style={{
          display: 'none' // Remove the backdrop completely
        }}
      />
      <div 
        className="enhancement-sidebar__panel"
        style={{
          position: 'fixed', // Fixed position instead of absolute
          top: 0,
          right: 0, // Right alignment
          left: 'auto', 
          height: '100%',
          width: '450px',
          backgroundColor: isDarkMode ? '#1e293b' : '#fff', // Dark mode support
          color: isDarkMode ? '#e2e8f0' : 'inherit',
          boxShadow: isDarkMode ? '-4px 0 10px rgba(0, 0, 0, 0.4)' : '-4px 0 10px rgba(0, 0, 0, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          transform: open ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1)',
          overflow: 'hidden',
          WebkitFontSmoothing: 'antialiased',
          MozOsxFontSmoothing: 'grayscale',
          pointerEvents: 'auto',
          zIndex: 10000,
          borderTopLeftRadius: '8px',
          borderBottomLeftRadius: '8px'
        }}
      >
        <div className="enhancement-sidebar__header">
          <span className="magic-wand-icon" role="img" aria-label="AI Assistant">✨</span>
          <span className="enhancement-sidebar__title">AI Contact Enhancement</span>
          <button className="enhancement-sidebar__close" onClick={onClose} aria-label="Close sidebar">×</button>
        </div>
        
        <div className="enhancement-sidebar__tabs">
          <button
            className={`enhancement-sidebar__tab${activeTab === 'suggested' ? ' active' : ''}`}
            onClick={() => setActiveTab('suggested')}
          >
            Suggested Updates
          </button>
          <button
            className={`enhancement-sidebar__tab${activeTab === 'relationships' ? ' active' : ''}`}
            onClick={() => setActiveTab('relationships')}
          >
            Relationships
            {relationships.length > 0 && (
              <span className="badge">{relationships.length}</span>
            )}
          </button>
          <button
            className={`enhancement-sidebar__tab${activeTab === 'raw' ? ' active' : ''}`}
            onClick={() => setActiveTab('raw')}
          >
            AI Output
          </button>
        </div>
        
        <div className="enhancement-sidebar__content">
          {/* Loading State */}
          {loading && (
            <EnhancementProgress
              steps={steps}
              currentStep={currentStep}
              progress={progress}
            />
          )}
          
          {/* Suggested Updates Tab */}
          {activeTab === 'suggested' && !loading && (
            <>
              {enhancementResults.length > 0 ? (
                <div className="enhancement-results">
                  {enhancementResults.map((result) => (
                    <div 
                      key={result.field} 
                      className={`enhancement-result ${
                        acceptedFields[result.field] ? 'accepted' : 
                        rejectedFields[result.field] ? 'rejected' : ''
                      }`}
                    >
                      <div className="enhancement-result-header">
                        <div className="enhancement-field">{result.field.replace(/_/g, ' ')}</div>
                        <ConfidenceIndicator score={result.confidence} size="small" />
                      </div>
                      
                      <div className="enhancement-values">
                        <div className="original-value">
                          {result.oldValue || <em>Not set</em>}
                        </div>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="arrow-icon">
                          <path d="M5 12h14"></path>
                          <path d="M12 5l7 7-7 7"></path>
                        </svg>
                        <div className="new-value">
                          {result.newValue || <em>Not set</em>}
                        </div>
                      </div>
                      
                      {!acceptedFields[result.field] && !rejectedFields[result.field] && (
                        <div className="enhancement-actions">
                          <button 
                            className="accept-btn"
                            onClick={() => handleFieldAccept(result.field, result.newValue)}
                          >
                            Accept
                          </button>
                          <button 
                            className="reject-btn"
                            onClick={() => handleFieldReject(result.field)}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      
                      {acceptedFields[result.field] && (
                        <div className="status-indicator accepted">Accepted</div>
                      )}
                      
                      {rejectedFields[result.field] && (
                        <div className="status-indicator rejected">Rejected</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="no-changes">
                  No changes were suggested for this contact.
                </div>
              )}
            </>
          )}
          
          {/* Relationships Tab */}
          {activeTab === 'relationships' && !loading && (
            <RelationshipDiscovery
              relationships={relationships}
              onViewGraph={onViewGraph}
              onSaveRelationship={onSaveRelationship}
              onIgnoreRelationship={onIgnoreRelationship}
            />
          )}
          
          {/* Raw AI Output Tab */}
          {activeTab === 'raw' && !loading && (
            <div className="enhancement-sidebar__raw-output">
              <pre>{rawAIOutput || 'No raw output available.'}</pre>
            </div>
          )}
        </div>
        
        {/* Action Buttons */}
        {activeTab === 'suggested' && !loading && enhancementResults.length > 0 && (
          <div className="enhancement-sidebar__actions">
            <button
              onClick={handleAcceptAll}
              disabled={!enrichedContact}
              className="btn-primary"
            >
              Accept All Changes
            </button>
            <button onClick={onReject} className="btn-secondary">Reject All</button>
          </div>
        )}
        
        {activeTab === 'relationships' && !loading && relationships.length > 0 && (
          <div className="enhancement-sidebar__actions">
            <button
              onClick={onViewGraph}
              className="btn-primary"
            >
              View Relationship Graph
            </button>
          </div>
        )}
      </div>
    </aside>
  );

  // Render the sidebar into a portal
  return ReactDOM.createPortal(
    sidebarContent,
    getOrCreatePortalContainer()
  );
};
