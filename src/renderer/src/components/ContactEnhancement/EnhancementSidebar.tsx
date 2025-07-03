import React, { useState, useEffect } from 'react';
import { Contact } from '../../types/Contacts';
import { SidePanel } from '../SidePanel/SidePanel';
import { ChangeHighlighter } from './ChangeHighlighter';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import { EnhancementProgress } from './EnhancementProgress';
import { RelationshipDiscovery } from './RelationshipDiscovery';
import './ConfidenceIndicator.css';
import './RelationshipDiscovery.css';
import './EnhancementSidebar-updated.css';
import './EnhancementProgress.css';
import { logger } from '../../../utils/logger';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface Relationship {
  id: string;
  name: string;
  company: string;
  title: string;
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

  // Add effect to trigger LinkedIn enhancement when sidebar opens
  useEffect(() => {
    if (open && !loading) {
      // This could be used to automatically trigger LinkedIn enhancement
      // For now, we'll leave it empty as the enhancement is triggered by the button
    }
  }, [open, loading]);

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

  // Log when component receives contact
  useEffect(() => {
    if (contact) {
      console.log('EnhancementSidebar: Contact loaded', { contactId: contact.id });
    }
  }, [contact]);

  // Enhanced debugging for enrichment process
  useEffect(() => {
    if (enhancementResult) {
      logger.info('EnhancementSidebar: Enhancement result received', { 
        resultKeys: Object.keys(enhancementResult) 
      });
    }
  }, [enhancementResult]);

  // Log when enhancement is triggered
  useEffect(() => {
    if (isEnhancing) {
      logger.info('EnhancementSidebar: Enhancement process started');
    }
  }, [isEnhancing]);

  const handleAcceptChanges = () => {
    const merged = { ...contact, ...enhancementResults };
    if (onAccept) {
      onAccept(merged);
    }
  };

  if (!open) return null;
  
  const contactName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Contact';

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`Enhance ${contactName}`}
      className="enhancement-sidebar"
      defaultWidth={450}
      persistKey="enhancementSidebarWidth"
    >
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
            <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">{relationships.length}</span>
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
                          className="accept-btn bg-blue-600 hover:bg-blue-700 text-white dark:bg-blue-600 dark:hover:bg-blue-700 dark:text-white"
                          onClick={() => handleFieldAccept(result.field, result.newValue)}
                        >
                          Accept
                        </button>
                        <button 
                          className="reject-btn dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-600"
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
      <div className="enhancement-sidebar__actions">
        {!loading && (
          <>
            <button 
              className="btn-primary dark:bg-blue-600 dark:hover:bg-blue-700 dark:text-white" 
              onClick={handleAcceptAll}
              disabled={enhancementResults.length === 0}
            >
              Accept All Changes
            </button>
            <button className="btn-secondary dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-600" onClick={onReject}>
              Reject All
            </button>
          </>
        )}
      </div>
      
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
    </SidePanel>
  );
};