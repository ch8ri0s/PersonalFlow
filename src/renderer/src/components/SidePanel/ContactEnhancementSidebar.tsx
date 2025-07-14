import React, { useState, useEffect } from 'react';
import { SidePanel } from './SidePanel';
import type { Contact, Relationship, EnhancementResult } from '../../../../types/database';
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
  XCircle,
  Bug,
  Eye,
  Activity
} from 'lucide-react';
import './ContactEnhancementSidebar.css';
import { 
  sanitizeContactForLog, 
  sanitizeContactName, 
  sanitizeSearchQueryForLog 
} from '../../../../utils/piiSanitizer';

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
  const [activeTab, setActiveTab] = useState<'suggested' | 'relationships' | 'debug'>('suggested');
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>({});
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>({});
  
  // Simplified debug state
  const [debugRunning, setDebugRunning] = useState(false);
  const [debugStatus, setDebugStatus] = useState<string>('');
  const [debugResults, setDebugResults] = useState<any>(null);
  const [debugLog, setDebugLog] = useState<string[]>([]);
  
  // Enhancement process steps
  const [steps] = useState([
    { id: 'initialize', label: 'Initializing', completed: !loading },
    { id: 'search', label: 'Searching profiles', completed: !loading },
    { id: 'analyze', label: 'Analyzing data', completed: !loading },
    { id: 'complete', label: 'Completed', completed: !loading }
  ]);

  // Add progress listener for real-time updates
  useEffect(() => {
    if (!open) return;

    // Listen for LinkedIn scraping progress updates
    const handleProgress = (progress: any) => {
      console.log('📈 LinkedIn progress update:', progress);
      
      const timestamp = new Date().toLocaleTimeString();
      const emoji = progress.currentStep === 'error' ? '❌' : 
                   progress.currentStep === 'complete' ? '✅' : '🔄';
      
      setDebugLog(prev => [...prev, `${timestamp}: ${emoji} ${progress.message || progress.currentStep}`]);
      setDebugStatus(progress.message || `Step: ${progress.currentStep}`);
      
      // Update status based on current step
      if (progress.currentStep === 'complete') {
        setDebugStatus('✅ LinkedIn debug completed successfully');
        setDebugRunning(false);
      } else if (progress.currentStep === 'error') {
        setDebugStatus(`❌ Error: ${progress.message || progress.error}`);
        setDebugResults({ error: progress.error || progress.message });
        setDebugRunning(false);
      }
    };

    // Use the same pattern as AIAgents.tsx
    if (typeof window.api.on === 'function') {
      window.api.on('linkedin:scrape-progress', handleProgress);
    }

    // Cleanup listener on unmount using removeAllListeners like AIAgents.tsx
    return () => {
      if (typeof window.api.removeAllListeners === 'function') {
        window.api.removeAllListeners('linkedin:scrape-progress');
      }
    };
  }, [open]);

  // Start LinkedIn debug session - enhanced with proper progress tracking
  const startLinkedInDebug = async () => {
    if (!contact?.firstName && !contact?.lastName) {
      console.warn('No contact name available for LinkedIn debug');
      return;
    }
    
    const contactName = `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
    const sanitizedContactName = sanitizeContactName(contact.firstName, contact.lastName);
    const sanitizedQuery = sanitizeSearchQueryForLog(contactName);
    
    try {
      setDebugRunning(true);
      setDebugStatus('🔄 Initializing LinkedIn debug session...');
      setDebugResults(null);
      setDebugLog([]);
      
      // Add to debug log
      const addToLog = (message: string) => {
        const timestamp = new Date().toLocaleTimeString();
        setDebugLog(prev => [...prev, `${timestamp}: ${message}`]);
      };

      addToLog(`🔍 Starting LinkedIn debug for: ${sanitizedContactName}`);
      addToLog('📂 This will open a visible browser window for debugging');
      setDebugStatus('Starting debug session with visible browser...');
      
      console.log('🔍 Starting LinkedIn debug for:', sanitizedContactName, 'Query:', sanitizedQuery);
      
      // Set a timeout to detect if the process hangs
      const debugTimeout = setTimeout(() => {
        console.warn('⚠️ Debug session appears to be hanging');
        addToLog('⚠️ Debug session timeout - trying alternative approach...');
        setDebugStatus('⚠️ Session timeout detected - please try manual browser option');
      }, 10000);
      
      try {
        // Use the correct window.api.invoke method with debug mode
        const result = await window.api.invoke('linkedin:scrape-profile', contactName, { 
          debugMode: true 
        });

        clearTimeout(debugTimeout);

        if (result.success) {
          addToLog('✅ LinkedIn debug completed successfully');
          setDebugResults(result.data);
          setDebugStatus('✅ Debug session completed successfully');
          console.log('✅ LinkedIn debug completed:', result.success ? 'success' : 'failed');
        } else {
          addToLog(`❌ LinkedIn debug failed: ${result.error}`);
          setDebugResults({ error: result.error });
          setDebugStatus(`❌ Debug failed: ${result.error}`);
          console.error('❌ LinkedIn debug failed:', result.error);
        }
      } catch (invokeError) {
        clearTimeout(debugTimeout);
        throw invokeError;
      }
    } catch (error) {
      const errorMessage = String(error);
      console.error('💥 LinkedIn debug error:', errorMessage);
      setDebugResults({ error: errorMessage });
      setDebugStatus(`💥 Debug error: ${errorMessage}`);
      setDebugLog(prev => [...prev, `❌ Error: ${errorMessage}`]);
    } finally {
      setDebugRunning(false);
    }
  };

  // Manual browser opener for when automated debug fails
  const openManualBrowser = async () => {
    try {
      setDebugStatus('🔄 Opening manual browser session...');
      
      const contactName = `${contact?.firstName || ''} ${contact?.lastName || ''}`.trim();
      const sanitizedContactName = sanitizeContactName(contact?.firstName, contact?.lastName);
      
      // This will force open a browser window for manual debugging
      const result = await window.api.invoke('linkedin:startDebugSession', 
        contactName, 
        { visible: true, autoSelection: false }
      );
      
      if (result.success) {
        setDebugStatus('🌐 Manual browser opened - you can now interact with it directly');
        setDebugLog(prev => [...prev, `${new Date().toLocaleTimeString()}: 🌐 Manual browser session started for ${sanitizedContactName}`]);
      } else {
        setDebugStatus(`❌ Failed to open manual browser: ${result.error}`);
      }
    } catch (error) {
      console.error('Error opening manual browser:', error);
      setDebugStatus(`❌ Manual browser error: ${String(error)}`);
    }
  };

  // Reset field state when opening
  useEffect(() => {
    if (open) {
      setAcceptedFields({});
      setRejectedFields({});
      setDebugResults(null);
      setDebugLog([]);
      setDebugStatus('');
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
    if (onFieldAccept) onFieldAccept(field, value);
  };

  // Handle field reject
  const handleFieldReject = (field: string) => {
    setRejectedFields((prev) => ({ ...prev, [field]: true }));
    setAcceptedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (onFieldReject) onFieldReject(field);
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
        (merged as any)[field] = (enrichedContact as any)[field];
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

  // Render debug tab - simplified and working
  const renderDebugTab = () => {
    if (!contact) return null;

    return (
      <div className="debug-panel">
        <div className="debug-header">
          <h3>🔍 LinkedIn Debug Mode</h3>
          <p>Watch the LinkedIn scraping process in real-time with visible browser</p>
        </div>
        
        <div className="debug-actions">
          <button 
            className="debug-button"
            onClick={startLinkedInDebug}
            disabled={debugRunning}
            style={{
              background: debugRunning ? '#ccc' : '#0073b1',
              color: 'white',
              padding: '12px 20px',
              border: 'none',
              borderRadius: '6px',
              cursor: debugRunning ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '14px',
              fontWeight: '500',
              width: '100%',
              justifyContent: 'center',
              marginBottom: '10px'
            }}
          >
            {debugRunning ? (
              <>
                <RefreshCw size={16} className="spinning" />
                <span>Running Debug Session...</span>
              </>
            ) : (
              <>
                <Bug size={16} />
                <span>Start LinkedIn Debug for &quot;{contact.firstName} {contact.lastName}&quot;</span>
              </>
            )}
          </button>

          <button 
            className="manual-browser-button"
            onClick={openManualBrowser}
            disabled={debugRunning}
            style={{
              background: debugRunning ? '#ccc' : '#28a745',
              color: 'white',
              padding: '10px 16px',
              border: 'none',
              borderRadius: '6px',
              cursor: debugRunning ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: '500',
              width: '100%',
              justifyContent: 'center'
            }}
          >
            <Eye size={16} />
            <span>Open Manual Browser (if automated fails)</span>
          </button>
        </div>

        {debugStatus && (
          <div 
            className="debug-status" 
            style={{ 
              marginTop: '15px', 
              padding: '10px', 
              background: debugRunning ? '#fff3cd' : '#d4edda', 
              border: `1px solid ${debugRunning ? '#ffeaa7' : '#c3e6cb'}`,
              borderRadius: '6px',
              fontSize: '14px',
              color: debugRunning ? '#856404' : '#155724'
            }}
          >
            <strong>Status:</strong> {debugStatus}
          </div>
        )}

        {debugLog.length > 0 && (
          <div className="debug-log" style={{ marginTop: '15px' }}>
            <h4>Debug Log:</h4>
            <div 
              style={{ 
                background: '#f8f9fa', 
                border: '1px solid #e9ecef',
                borderRadius: '6px', 
                padding: '10px', 
                maxHeight: '200px', 
                overflowY: 'auto',
                fontFamily: 'monospace',
                fontSize: '12px'
              }}
            >
              {debugLog.map((entry, index) => (
                <div key={index} style={{ marginBottom: '4px' }}>
                  {entry}
                </div>
              ))}
            </div>
          </div>
        )}

        {debugResults && (
          <div className="debug-results" style={{ marginTop: '20px' }}>
            <h4>Debug Results:</h4>
            <div 
              style={{ 
                background: debugResults.error ? '#f8d7da' : '#d4edda',
                border: `1px solid ${debugResults.error ? '#f5c6cb' : '#c3e6cb'}`,
                borderRadius: '6px', 
                padding: '15px'
              }}
            >
              {debugResults.error ? (
                <div style={{ color: '#721c24', fontSize: '14px' }}>
                  <strong>Error:</strong> {debugResults.error}
                </div>
              ) : (
                <div style={{ color: '#155724', fontSize: '12px', fontFamily: 'monospace' }}>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                    {JSON.stringify(debugResults, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="debug-info" style={{ marginTop: '20px', padding: '15px', background: '#e8f4f8', borderRadius: '6px' }}>
          <h4>Debug Features:</h4>
          <ul style={{ marginLeft: '20px', fontSize: '14px', lineHeight: '1.6' }}>
            <li><strong>Visible Browser:</strong> Watch the browser navigate LinkedIn in real-time</li>
            <li><strong>Search Process:</strong> See how profiles are found and filtered</li>
            <li><strong>Navigation Tracking:</strong> Monitor each page load and action</li>
            <li><strong>Profile Extraction:</strong> View how profile data is extracted</li>
            <li><strong>Confidence Scoring:</strong> See how matches are scored</li>
            <li><strong>Detailed Logging:</strong> Get comprehensive debug information</li>
          </ul>
        </div>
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
          <p>We didn&apos;t find any additional information to enhance this contact.</p>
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
          <p>We didn&apos;t discover any professional relationships for this contact.</p>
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
              <div className="relationship-name">{relationship.person.name}</div>
              {(relationship as any).company && (
                <div className="relationship-company">{(relationship as any).company}</div>
              )}
              {(relationship as any).relationship && (
                <div className="relationship-type">{(relationship as any).relationship}</div>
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
            <button
              className={`enhancement-tab ${activeTab === 'debug' ? 'active' : ''}`}
              onClick={() => setActiveTab('debug')}
            >
              <Bug size={16} />
              <span>Debug</span>
            </button>
          </div>
          
          <div className="enhancement-content">
            {activeTab === 'suggested' && renderSuggestedUpdates()}
            {activeTab === 'relationships' && renderRelationships()}
            {activeTab === 'debug' && renderDebugTab()}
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
