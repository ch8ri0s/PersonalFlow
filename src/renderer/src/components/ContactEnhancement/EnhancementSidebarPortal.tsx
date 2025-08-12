/**
 * Enhanced EnhancementSidebar component
 * This version uses ReactDOM.createPortal to render the sidebar directly into the document body
 * to avoid any CSS inheritance issues
 */
import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import type { Contact } from '../../types';
import { ChangeHighlighter } from './ChangeHighlighter';
import {
  EnhancementProgress,
  EnhancementProgressStep,
} from './EnhancementProgress';
import { RelationshipDiscovery, Relationship } from './RelationshipDiscovery';
import { ConfidenceIndicator } from './ConfidenceIndicator';
// CSS is imported by the actual sidebar components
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

    // Check if document has dark class (used by tailwind darkMode)
    if (document.documentElement.classList.contains('dark')) {
      container.classList.add('dark');
    }

    // Set up observer to watch for dark mode changes on html element
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class' && container) {
          const isDark = document.documentElement.classList.contains('dark');
          if (isDark) {
            container.classList.add('dark');
          } else {
            container.classList.remove('dark');
          }
        }
      });
    });

    observer.observe(document.documentElement, { attributes: true });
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
  onIgnoreRelationship,
}) => {
  const [activeTab, setActiveTab] = useState<
    'suggested' | 'relationships' | 'raw'
  >('suggested');
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>(
    {}
  );
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>(
    {}
  );

  // Enhancement process steps
  const [steps, setSteps] = useState<EnhancementProgressStep[]>([
    { id: 'initialize', label: 'Initializing...', status: 'waiting' },
    { id: 'search', label: 'Searching profiles', status: 'waiting' },
    { id: 'analyze', label: 'Analyzing data', status: 'waiting' },
    { id: 'relationships', label: 'Finding relationships', status: 'waiting' },
    { id: 'complete', label: 'Completing enhancement', status: 'waiting' },
  ]);

  // Update steps based on current step and progress
  useEffect(() => {
    if (!loading) {
      // Set all steps to completed when not loading
      setSteps((prev) =>
        prev.map((step) => ({
          ...step,
          status: 'completed',
        }))
      );
      return;
    }

    setSteps((prev) =>
      prev.map((step) => {
        // Current step is in progress
        if (step.id === currentStep) {
          return { ...step, status: 'in-progress' };
        }

        // Steps before current are completed
        const currentIndex = prev.findIndex((s) => s.id === currentStep);
        const stepIndex = prev.findIndex((s) => s.id === step.id);

        if (stepIndex < currentIndex) {
          return { ...step, status: 'completed' };
        }

        // Steps after current are waiting
        return { ...step, status: 'waiting' };
      })
    );
  }, [loading, currentStep]);

  // Check for dark mode
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      // First check if the app uses a .dark class on the html element (Tailwind approach)
      if (document.documentElement.classList.contains('dark')) {
        return true;
      }
      // Fallback to media query
      return (
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      );
    }
    return false;
  });

  // Update dark mode if either the document class or system preference changes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Watch for document class changes (Tailwind dark mode)
    const observer = new MutationObserver(() => {
      const isDark = document.documentElement.classList.contains('dark');
      setIsDarkMode(isDark);
    });

    observer.observe(document.documentElement, { attributes: true });

    // Also watch for system preference changes
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (!document.documentElement.classList.contains('dark')) {
        // Only use media query if not overridden by class
        setIsDarkMode(e.matches);
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => {
      observer.disconnect();
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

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

  // Accept a field
  const handleFieldAccept = (field: string, value: any) => {
    setAcceptedFields((prev) => ({ ...prev, [field]: true }));
    setRejectedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldAccept?.(field, value);
  };

  // Reject a field
  const handleFieldReject = (field: string) => {
    setRejectedFields((prev) => ({ ...prev, [field]: true }));
    setAcceptedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    onFieldReject?.(field);
  };

  // Accept all remaining fields
  const handleAcceptAll = () => {
    if (!enrichedContact) return;

    // Get all fields that have changes
    const changedFields = enhancementResults.map((result) => result.field);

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

    onAccept?.(merged);
  };

  // Add resizable drawer state and refs
  const [drawerWidth, setDrawerWidth] = useState<number>(450);
  const startXRef = useRef<number>(0);
  const startWidthRef = useRef<number>(450);
  const [isResizing, setIsResizing] = useState<boolean>(false);

  const handleMouseDown = (e: React.MouseEvent) => {
    startXRef.current = e.clientX;
    startWidthRef.current = drawerWidth;
    setIsResizing(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const delta = startXRef.current - e.clientX;
      const newWidth = Math.max(
        200,
        Math.min(startWidthRef.current + delta, window.innerWidth - 50)
      );
      setDrawerWidth(newWidth);
    };
    const handleMouseUp = () => {
      if (isResizing) setIsResizing(false);
    };
    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  // Sync body margin with drawer width so main content resizes
  useEffect(() => {
    // Instead of setting margin on body which can cause layout shifts,
    // we'll just make sure the sidebar stays fixed to the right
    const container = document.getElementById('enhancement-sidebar-portal');
    if (container && open) {
      container.style.width = `${drawerWidth}px`;
      container.style.right = '0';
    }
    return () => {};
  }, [drawerWidth, open]);

  if (!open) return null;

  // Render the sidebar into a portal with improved styling
  return ReactDOM.createPortal(
    <aside
      className={`enhancement-sidebar${open ? ' open' : ''} ${isDarkMode ? 'dark' : ''}`}
      aria-modal="true"
      role="dialog"
      tabIndex={-1}
      style={{
        pointerEvents: 'auto',
        width: `${drawerWidth}px`,
        position: 'relative',
        height: '100%',
        overflowY: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Dramatically improved resizer with clear visibility */}
      <div
        className="enhancement-sidebar-resizer"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: '4px',
          cursor: 'ew-resize',
          backgroundColor: isResizing
            ? 'rgb(59, 130, 246)'
            : 'rgba(59, 130, 246, 0.5)',
          zIndex: 100,
          borderLeft: isDarkMode ? '1px solid #374151' : '1px solid #e5e7eb',
        }}
        onMouseDown={handleMouseDown}
      />

      {/* Main content wrapper with improved styling */}
      <div
        className="enhancement-sidebar__panel"
        style={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: isDarkMode ? '#1f2937' : '#ffffff',
          color: isDarkMode ? '#f3f4f6' : '#374151',
          borderLeft: isDarkMode ? '1px solid #374151' : '1px solid #e5e7eb',
          boxShadow: isDarkMode
            ? '0 10px 15px -3px rgba(0, 0, 0, 0.5)'
            : '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
        }}
      >
        {/* Updated header with improved styling */}
        <div
          className="enhancement-sidebar__header"
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: isDarkMode
              ? '1px solid #374151'
              : '1px solid #e5e7eb',
            backgroundColor: isDarkMode ? '#2563eb' : '#2563eb',
            color: '#ffffff',
          }}
        >
          <span
            className="magic-wand-icon"
            role="img"
            aria-label="AI Assistant"
            style={{
              color: '#3b82f6',
              fontSize: '22px',
              marginRight: '12px',
            }}
          >
            ✨
          </span>
          <span
            className="enhancement-sidebar__title"
            style={{
              fontWeight: 600,
              fontSize: '18px',
              color: isDarkMode ? '#f3f4f6' : '#111827',
              flexGrow: 1,
            }}
          >
            AI Contact Enhancement
          </span>
          <button
            className="enhancement-sidebar__close"
            onClick={onClose}
            aria-label="Close sidebar"
            style={{
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '50%',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              fontSize: '24px',
              color: isDarkMode ? '#9ca3af' : '#64748b',
              transition: 'all 0.2s ease',
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.backgroundColor = isDarkMode
                ? '#374151'
                : '#f1f5f9';
              e.currentTarget.style.color = isDarkMode ? '#f3f4f6' : '#334155';
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = isDarkMode ? '#9ca3af' : '#64748b';
            }}
          >
            ×
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            borderBottom: isDarkMode
              ? '1px solid #374151'
              : '1px solid #e5e7eb',
            backgroundColor: isDarkMode ? '#111827' : '#f9fafb',
          }}
        >
          <button
            style={{
              padding: '12px 16px',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom:
                activeTab === 'suggested'
                  ? '2px solid #2563eb'
                  : isDarkMode
                    ? '2px solid transparent'
                    : '2px solid transparent',
              color:
                activeTab === 'suggested'
                  ? isDarkMode
                    ? '#f3f4f6'
                    : '#111827'
                  : isDarkMode
                    ? '#9ca3af'
                    : '#6b7280',
              fontWeight: activeTab === 'suggested' ? 600 : 400,
              transition: 'all 0.2s ease',
              cursor: 'pointer',
              flex: 1,
              textAlign: 'center',
            }}
            onClick={() => setActiveTab('suggested')}
          >
            Suggested Updates
          </button>
          <button
            style={{
              padding: '12px 16px',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom:
                activeTab === 'relationships'
                  ? '2px solid #2563eb'
                  : isDarkMode
                    ? '2px solid transparent'
                    : '2px solid transparent',
              color:
                activeTab === 'relationships'
                  ? isDarkMode
                    ? '#f3f4f6'
                    : '#111827'
                  : isDarkMode
                    ? '#9ca3af'
                    : '#6b7280',
              fontWeight: activeTab === 'relationships' ? 600 : 400,
              transition: 'all 0.2s ease',
              cursor: 'pointer',
              flex: 1,
              textAlign: 'center',
              position: 'relative',
            }}
            onClick={() => setActiveTab('relationships')}
          >
            Relationships
            {relationships.length > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '6px',
                  right: '6px',
                  backgroundColor: '#2563eb',
                  color: 'white',
                  borderRadius: '9999px',
                  fontSize: '12px',
                  fontWeight: 600,
                  padding: '2px 6px',
                  minWidth: '20px',
                  textAlign: 'center',
                }}
              >
                {relationships.length}
              </span>
            )}
          </button>
          <button
            style={{
              padding: '12px 16px',
              backgroundColor: 'transparent',
              border: 'none',
              borderBottom:
                activeTab === 'raw'
                  ? '2px solid #2563eb'
                  : isDarkMode
                    ? '2px solid transparent'
                    : '2px solid transparent',
              color:
                activeTab === 'raw'
                  ? isDarkMode
                    ? '#f3f4f6'
                    : '#111827'
                  : isDarkMode
                    ? '#9ca3af'
                    : '#6b7280',
              fontWeight: activeTab === 'raw' ? 600 : 400,
              transition: 'all 0.2s ease',
              cursor: 'pointer',
              flex: 1,
              textAlign: 'center',
            }}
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
                        acceptedFields[result.field]
                          ? 'accepted'
                          : rejectedFields[result.field]
                            ? 'rejected'
                            : ''
                      }`}
                    >
                      <div className="enhancement-result-header">
                        <div className="enhancement-field">
                          {result.field.replace(/_/g, ' ')}
                        </div>
                        <ConfidenceIndicator
                          score={result.confidence}
                          size="small"
                        />
                      </div>

                      <div className="enhancement-values">
                        <div className="text-gray-400 line-through text-sm">
                          {result.oldValue || <em>Not set</em>}
                        </div>
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="arrow-icon"
                        >
                          <path d="M5 12h14"></path>
                          <path d="M12 5l7 7-7 7"></path>
                        </svg>
                        <div className="new-value">
                          {result.newValue || <em>Not set</em>}
                        </div>
                      </div>

                      {!acceptedFields[result.field] &&
                        !rejectedFields[result.field] && (
                          <div className="enhancement-actions">
                            <button
                              className="accept-btn"
                              onClick={() =>
                                handleFieldAccept(result.field, result.newValue)
                              }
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
                        <div className="status-indicator accepted">
                          Accepted
                        </div>
                      )}

                      {rejectedFields[result.field] && (
                        <div className="status-indicator rejected">
                          Rejected
                        </div>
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
        {activeTab === 'suggested' &&
          !loading &&
          enhancementResults.length > 0 && (
            <div
              className="enhancement-sidebar__actions"
              style={{
                display: 'flex',
                gap: '10px',
                padding: '16px',
                borderTop: isDarkMode
                  ? '1px solid #374151'
                  : '1px solid #e5e7eb',
              }}
            >
              <button
                onClick={handleAcceptAll}
                disabled={!enrichedContact}
                style={{
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  padding: '8px 16px',
                  borderRadius: '4px',
                  fontWeight: 500,
                  flex: 1,
                  border: 'none',
                  cursor: !enrichedContact ? 'not-allowed' : 'pointer',
                  opacity: !enrichedContact ? 0.7 : 1,
                }}
              >
                Accept All Changes
              </button>
              <button
                onClick={onReject}
                style={{
                  backgroundColor: isDarkMode ? '#374151' : '#f3f4f6',
                  color: isDarkMode ? '#f3f4f6' : '#374151',
                  padding: '8px 16px',
                  borderRadius: '4px',
                  fontWeight: 500,
                  flex: 1,
                  border: isDarkMode
                    ? '1px solid #6b7280'
                    : '1px solid #d1d5db',
                  cursor: 'pointer',
                }}
              >
                Reject All
              </button>
            </div>
          )}

        {activeTab === 'relationships' &&
          !loading &&
          relationships.length > 0 && (
            <div
              className="enhancement-sidebar__actions"
              style={{
                display: 'flex',
                gap: '10px',
                padding: '16px',
                borderTop: isDarkMode
                  ? '1px solid #374151'
                  : '1px solid #e5e7eb',
              }}
            >
              <button
                onClick={onViewGraph}
                style={{
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  padding: '8px 16px',
                  borderRadius: '4px',
                  fontWeight: 500,
                  flex: 1,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                View Relationship Graph
              </button>
            </div>
          )}
      </div>
    </aside>,
    getOrCreatePortalContainer()
  );
};
