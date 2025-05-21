import React, { useState, useEffect } from 'react';
import { SidePanel } from './SidePanel';
import { Contact } from '../../types/contacts';
import {
  Check,
  X,
  AlertCircle,
  BarChart3,
  FileText,
  User,
  ArrowRight,
  Network,
  RefreshCw,
  CheckCircle,
  XCircle
} from 'lucide-react';
import './ContactEnhancementSidebar.css';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface Relationship {
  id: string;
  type: string;
  name: string;
  email?: string;
  company?: string;
  relationship?: string;
  confidence: number;
}

interface ContactEnhancementSidebarProps {
  open: boolean;
  onClose: () => void;
  contact: Contact | null;
  enrichedContact?: Contact | null;
  enhancementResults?: EnhancementResult[];
  relationships?: Relationship[];
  loading?: boolean;
  onAccept: (enriched: Contact) => void;
  onReject: () => void;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
}

export const ContactEnhancementSidebar: React.FC<ContactEnhancementSidebarProps> = ({
  open,
  onClose,
  contact,
  enrichedContact,
  enhancementResults = [],
  relationships = [],
  loading = false,
  onAccept,
  onReject,
  onFieldAccept,
  onFieldReject,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship
}) => {
  const [activeTab, setActiveTab] = useState<'suggested' | 'relationships'>('suggested');
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>({});
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>({});
  
  // Enhancement process steps
  const [steps] = useState([
    { id: 'initialize', label: 'Initializing', completed: !loading },
    { id: 'search', label: 'Searching profiles', completed: !loading },
    { id: 'analyze', label: 'Analyzing data', completed: !loading },
    { id: 'complete', label: 'Completed', completed: !loading }
  ]);

  // Reset field state when opening
  useEffect(() => {
    if (open) {
      setAcceptedFields({});
      setRejectedFields({});
    }
  }, [open]);

  // Handle field accept
  const handleFieldAccept = (field: string, value: any) => {
    setAcceptedFields((prev) => ({ ...prev, [field]: true }));
    setRejectedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldAccept && onFieldAccept(field, value);
  };

  // Handle field reject
  const handleFieldReject = (field: string) => {
    setRejectedFields((prev) => ({ ...prev, [field]: true }));
    setAcceptedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldReject && onFieldReject(field);
  };

  // Accept all changes
  const handleAcceptAll = () => {
    if (!contact || !enrichedContact) return;
    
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
        // @ts-ignore - Using dynamic field
        merged[field] = enrichedContact[field];
      }
    });
    
    onAccept(merged);
  };

  // Format field name for display
  const formatFieldName = (field: string): string => {
    return field
      .replace(/_/g, ' ')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  // Render confidence indicator
  const renderConfidence = (score: number) => {
    let label = 'Low';
    let className = 'confidence-low';
    
    if (score >= 0.9) {
      label = 'High';
      className = 'confidence-high';
    } else if (score >= 0.7) {
      label = 'Medium';
      className = 'confidence-medium';
    }
    
    return (
      <div className={`confidence-indicator ${className}`}>
        <div className="confidence-bar">
          <div 
            className="confidence-fill"
            style={{ width: `${score * 100}%` }}
          ></div>
        </div>
        <span className="confidence-label">{label}</span>
      </div>
    );
  };

  // Render loading progress
  const renderLoadingProgress = () => {
    return (
      <div className="enhancement-loading">
        <div className="enhancement-steps">
          {steps.map((step, index) => (
            <div key={step.id} className={`enhancement-step ${step.completed ? 'completed' : ''}`}>
              <div className="step-marker">
                {step.completed ? <CheckCircle size={16} /> : index === steps.findIndex(s => !s.completed) ? <RefreshCw className="loading-icon" size={16} /> : ''}
              </div>
              <div className="step-label">{step.label}</div>
            </div>
          ))}
        </div>
        <p className="loading-message">Enhancing contact information...</p>
      </div>
    );
  };

  // Render suggested updates tab
  const renderSuggestedUpdates = () => {
    if (enhancementResults.length === 0) {
      return (
        <div className="no-suggestions">
          <div className="no-suggestions-icon">
            <AlertCircle size={32} />
          </div>
          <h3>No Updates Suggested</h3>
          <p>We didn't find any additional information to enhance this contact.</p>
        </div>
      );
    }

    return (
      <div className="enhancement-results">
        {enhancementResults.map((result) => (
          <div 
            key={result.field} 
            className={`enhancement-item ${
              acceptedFields[result.field] ? 'accepted' : 
              rejectedFields[result.field] ? 'rejected' : ''
            }`}
          >
            <div className="enhancement-header">
              <div className="enhancement-field">
                {formatFieldName(result.field)}
              </div>
              {renderConfidence(result.confidence)}
            </div>
            <div className="enhancement-content">
              <div className="value-comparison">
                <div className="old-value">
                  {result.oldValue || <em>Not set</em>}
                </div>
                <div className="comparison-arrow">
                  <ArrowRight size={16} />
                </div>
                <div className="new-value">
                  {result.newValue || <em>Not set</em>}
                </div>
              </div>
              
              {!acceptedFields[result.field] && !rejectedFields[result.field] && (
                <div className="enhancement-actions">
                  <button 
                    className="btn-accept"
                    onClick={() => handleFieldAccept(result.field, result.newValue)}
                  >
                    <Check size={16} />
                    <span>Accept</span>
                  </button>
                  <button 
                    className="btn-reject"
                    onClick={() => handleFieldReject(result.field)}
                  >
                    <X size={16} />
                    <span>Reject</span>
                  </button>
                </div>
              )}
              
              {acceptedFields[result.field] && (
                <div className="status-message accepted">
                  <CheckCircle size={16} />
                  <span>Accepted</span>
                </div>
              )}
              
              {rejectedFields[result.field] && (
                <div className="status-message rejected">
                  <XCircle size={16} />
                  <span>Rejected</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Render relationships tab
  const renderRelationships = () => {
    if (relationships.length === 0) {
      return (
        <div className="no-relationships">
          <div className="no-relationships-icon">
            <Network size={32} />
          </div>
          <h3>No Relationships Found</h3>
          <p>We didn't discover any professional relationships for this contact.</p>
        </div>
      );
    }

    return (
      <div className="relationships-list">
        {relationships.map((relationship) => (
          <div key={relationship.id} className="relationship-item">
            <div className="relationship-avatar">
              <User size={20} />
            </div>
            <div className="relationship-details">
              <div className="relationship-name">{relationship.name}</div>
              {relationship.company && (
                <div className="relationship-company">{relationship.company}</div>
              )}
              {relationship.relationship && (
                <div className="relationship-type">{relationship.relationship}</div>
              )}
              {renderConfidence(relationship.confidence)}
            </div>
            <div className="relationship-actions">
              <button 
                className="btn-save-relationship"
                onClick={() => onSaveRelationship && onSaveRelationship(relationship.id)}
              >
                <Check size={16} />
              </button>
              <button 
                className="btn-ignore-relationship"
                onClick={() => onIgnoreRelationship && onIgnoreRelationship(relationship.id)}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ))}
        
        {relationships.length > 0 && (
          <button 
            className="btn-view-graph"
            onClick={onViewGraph}
          >
            <BarChart3 size={16} />
            <span>View Relationship Graph</span>
          </button>
        )}
      </div>
    );
  };

  if (!contact) return null;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title="Contact Enhancement"
      className="contact-enhancement-sidebar"
      defaultWidth={450}
    >
      {loading ? (
        renderLoadingProgress()
      ) : (
        <>
          <div className="enhancement-tabs">
            <button
              className={`enhancement-tab ${activeTab === 'suggested' ? 'active' : ''}`}
              onClick={() => setActiveTab('suggested')}
            >
              <FileText size={16} />
              <span>Suggested Updates</span>
              {enhancementResults.length > 0 && (
                <span className="tab-badge">{enhancementResults.length}</span>
              )}
            </button>
            <button
              className={`enhancement-tab ${activeTab === 'relationships' ? 'active' : ''}`}
              onClick={() => setActiveTab('relationships')}
            >
              <Network size={16} />
              <span>Relationships</span>
              {relationships.length > 0 && (
                <span className="tab-badge">{relationships.length}</span>
              )}
            </button>
          </div>
          
          <div className="enhancement-content">
            {activeTab === 'suggested' ? renderSuggestedUpdates() : renderRelationships()}
          </div>
          
          {activeTab === 'suggested' && (
            <div className="enhancement-footer">
              <button 
                className="btn-primary"
                onClick={handleAcceptAll}
                disabled={enhancementResults.length === 0}
              >
                <Check size={16} />
                <span>Accept All Changes</span>
              </button>
              <button 
                className="btn-secondary"
                onClick={onReject}
              >
                <X size={16} />
                <span>Reject All</span>
              </button>
            </div>
          )}
        </>
      )}
    </SidePanel>
  );
};
