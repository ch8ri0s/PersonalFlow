/**
 * Enhanced EnhancementSidebar component
 * This version is designed to be integrated directly into the main contact layout
 */
import React, { useState, useEffect } from 'react';
import { SidePanel } from '../SidePanel/SidePanel';
import { ChangeHighlighter } from './ChangeHighlighter';
import { EnhancementProgress, EnhancementProgressStep } from './EnhancementProgress';
import { RelationshipDiscovery, Relationship } from './RelationshipDiscovery';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import { useTheme } from '../../hooks/useTheme';
import './EnhancementSidebar.css';
import './EnhancementProgress.css';
import './ConfidenceIndicator.css';
import './RelationshipDiscovery.css';
import type { Contact } from '../../../../types/database';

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
  const { isDarkMode } = useTheme();
  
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
      setSteps(prev => prev.map(step => ({
        ...step,
        status: 'completed'
      })));
      return;
    }
    
    setSteps(prev => prev.map(step => {
      if (step.id === currentStep) {
        return { ...step, status: 'in-progress' };
      }
      
      const currentIndex = prev.findIndex(s => s.id === currentStep);
      const stepIndex = prev.findIndex(s => s.id === step.id);
      
      if (stepIndex < currentIndex) {
        return { ...step, status: 'completed' };
      }
      
      return { ...step, status: 'waiting' };
    }));
  }, [loading, currentStep]);

  const handleFieldAccept = (field: string, value: any) => {
    setAcceptedFields((prev) => ({ ...prev, [field]: true }));
    setRejectedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldAccept && onFieldAccept(field, value);
  };

  const handleFieldReject = (field: string) => {
    setRejectedFields((prev) => ({ ...prev, [field]: true }));
    setAcceptedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldReject && onFieldReject(field);
  };

  const handleAcceptAll = () => {
    if (!enrichedContact) return;
    
    const changedFields = enhancementResults.map(result => result.field);
    
    const newAccepted: Record<string, boolean> = {};
    changedFields.forEach((field) => {
      if (!acceptedFields[field] && !rejectedFields[field]) {
        newAccepted[field] = true;
      }
    });
    
    setAcceptedFields((prev) => ({ ...prev, ...newAccepted }));
    
    const merged = { ...contact };
    changedFields.forEach((field) => {
      if (newAccepted[field] || acceptedFields[field]) {
        merged[field] = enrichedContact[field];
      }
    });
    
    onAccept && onAccept(merged);
  };

  if (!open) return null;

  return (
    <div className={`enhancement-sidebar attio-theme ${isDarkMode ? 'dark' : ''}`} aria-modal="true" role="dialog" data-theme={isDarkMode ? 'dark' : 'light'}>
      <div className="enhancement-sidebar__header">
        <span className="enhancement-sidebar__title">Contact Enhancement</span>
        <button 
          className="enhancement-sidebar__close" 
          onClick={onClose}
          aria-label="Close sidebar"
        >
          ×
        </button>
      </div>
      
      <div className="enhancement-sidebar__content">
        {loading ? (
          <div className="enhancement-progress-container">
            <EnhancementProgress steps={steps} currentStep={currentStep} progress={progress} />
          </div>
        ) : (
          <>
            <div className="enhancement-sidebar__tabs">
              <button
                className={`enhancement-sidebar__tab${activeTab === 'suggested' ? ' active' : ''}`}
                onClick={() => setActiveTab('suggested')}
                title="Suggested Updates"
              >
                <span>Suggested Updates</span>
              </button>
              <button
                className={`enhancement-sidebar__tab${activeTab === 'relationships' ? ' active' : ''}`}
                onClick={() => setActiveTab('relationships')}
                title="Relationships"
              >
                <span>Relationships</span>
                {relationships.length > 0 && (
                  <span className="badge">{relationships.length}</span>
                )}
              </button>
              <button
                className={`enhancement-sidebar__tab${activeTab === 'raw' ? ' active' : ''}`}
                onClick={() => setActiveTab('raw')}
                title="AI Output"
              >
                <span>AI Output</span>
              </button>
            </div>

            <div className="enhancement-sidebar__tab-content">
              {activeTab === 'suggested' && (
                enhancementResults.length > 0 ? (
                  <div className="attio-suggested-changes">
                    <ChangeHighlighter
                      original={contact}
                      enhanced={enrichedContact}
                      acceptedFields={acceptedFields}
                      rejectedFields={rejectedFields}
                      onFieldAccept={handleFieldAccept}
                      onFieldReject={handleFieldReject}
                    />
                  </div>
                ) : (
                  <p className="no-suggestions-text">No suggested updates.</p>
                )
              )}
              
              {activeTab === 'relationships' && (
                <div className="attio-relationships">
                  <RelationshipDiscovery
                    relationships={relationships}
                    onSaveRelationship={onSaveRelationship}
                    onIgnoreRelationship={onIgnoreRelationship}
                    onViewGraph={onViewGraph}
                  />
                </div>
              )}
              
              {activeTab === 'raw' && (
                <div className="enhancement-sidebar__raw-output">
                  <pre>{rawAIOutput || 'No raw output available.'}</pre>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      
      {!loading && (
        <div className="enhancement-sidebar__actions attio-actions">
          <button
            className="btn-primary attio-btn-primary"
            onClick={handleAcceptAll}
            disabled={!enrichedContact || enhancementResults.length === 0}
            title="Accept All Changes"
          >
            <span>Accept All Changes</span>
          </button>
          <button 
            className="btn-secondary attio-btn-secondary" 
            onClick={onReject}
            title="Reject All"
          >
            <span>Reject All</span>
          </button>
        </div>
      )}
    </div>
  );
};
