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

  // Resize functionality
  const [sidebarWidth, setSidebarWidth] = useState(450);
  const [isResizing, setIsResizing] = useState(false);
  const resizeRef = useRef<HTMLDivElement>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;

      const newWidth = window.innerWidth - e.clientX;
      if (newWidth >= 300 && newWidth <= 800) {
        setSidebarWidth(newWidth);
        if (resizeRef.current) {
          resizeRef.current.style.width = `${newWidth}px`;
        }
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  // Get CSS custom properties for colors
  const getColor = (property: string) => {
    return getComputedStyle(document.documentElement).getPropertyValue(property).trim();
  };

  // Color mappings using CSS custom properties
  const colors = {
    background: getColor('--color-background'),
    foreground: getColor('--color-foreground'),
    muted: getColor('--color-muted'),
    mutedForeground: getColor('--color-muted-foreground'),
    border: getColor('--color-border'),
    primary: getColor('--color-blue-primary'),
    primaryForeground: getColor('--color-blue-primary-foreground'),
    accent: getColor('--color-blue-accent'),
    card: getColor('--color-card'),
    cardForeground: getColor('--color-card-foreground'),
  };

  if (!open) return null;

  const container = getOrCreatePortalContainer();
  container.style.width = `${sidebarWidth}px`;
  container.style.pointerEvents = 'auto';

  return ReactDOM.createPortal(
    <>
      {/* Resize handle */}
      <div
        ref={resizeRef}
        style={{
          position: 'absolute',
          left: '-4px',
          top: 0,
          bottom: 0,
          width: '4px',
          cursor: 'ew-resize',
          backgroundColor: isResizing
            ? colors.primary
            : `${colors.primary}80`,
          zIndex: 100,
          borderLeft: `1px solid ${colors.border}`,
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
          backgroundColor: colors.background,
          color: colors.foreground,
          borderLeft: `1px solid ${colors.border}`,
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
            borderBottom: `1px solid ${colors.border}`,
            backgroundColor: colors.primary,
            color: colors.primaryForeground,
          }}
        >
          <span
            className="magic-wand-icon"
            role="img"
            aria-label="AI Assistant"
            style={{
              color: colors.primary,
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
              color: colors.foreground,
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
              color: colors.mutedForeground,
              transition: 'all 0.2s ease',
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.backgroundColor = colors.muted;
              e.currentTarget.style.color = colors.foreground;
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = colors.mutedForeground;
            }}
          >
            ×
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            borderBottom: `1px solid ${colors.border}`,
          }}
        >
          <button
            onClick={() => setActiveTab('suggested')}
            style={{
              flex: 1,
              padding: '12px 16px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: activeTab === 'suggested' ? 600 : 400,
              color: activeTab === 'suggested' ? colors.primary : colors.mutedForeground,
              borderBottom: activeTab === 'suggested'
                ? `2px solid ${colors.primary}`
                : '2px solid transparent',
              transition: 'all 0.2s ease',
            }}
            onMouseOver={(e) => {
              if (activeTab !== 'suggested') {
                e.currentTarget.style.color = colors.foreground;
              }
            }}
            onMouseOut={(e) => {
              if (activeTab !== 'suggested') {
                e.currentTarget.style.color = colors.mutedForeground;
              }
            }}
          >
            Suggested Changes
          </button>
          <button
            onClick={() => setActiveTab('relationships')}
            style={{
              flex: 1,
              padding: '12px 16px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: activeTab === 'relationships' ? 600 : 400,
              color: activeTab === 'relationships' ? colors.primary : colors.mutedForeground,
              borderBottom: activeTab === 'relationships'
                ? `2px solid ${colors.primary}`
                : '2px solid transparent',
              transition: 'all 0.2s ease',
            }}
            onMouseOver={(e) => {
              if (activeTab !== 'relationships') {
                e.currentTarget.style.color = colors.foreground;
              }
            }}
            onMouseOut={(e) => {
              if (activeTab !== 'relationships') {
                e.currentTarget.style.color = colors.mutedForeground;
              }
            }}
          >
            Relationships
          </button>
          <button
            onClick={() => setActiveTab('raw')}
            style={{
              flex: 1,
              padding: '12px 16px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: activeTab === 'raw' ? 600 : 400,
              color: activeTab === 'raw' ? colors.primary : colors.mutedForeground,
              borderBottom: activeTab === 'raw'
                ? `2px solid ${colors.primary}`
                : '2px solid transparent',
              transition: 'all 0.2s ease',
            }}
            onMouseOver={(e) => {
              if (activeTab !== 'raw') {
                e.currentTarget.style.color = colors.foreground;
              }
            }}
            onMouseOut={(e) => {
              if (activeTab !== 'raw') {
                e.currentTarget.style.color = colors.mutedForeground;
              }
            }}
          >
            Raw Output
          </button>
        </div>

        {/* Content area */}
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '20px',
            backgroundColor: colors.background,
          }}
        >
          {loading && (
            <div style={{ marginBottom: '20px' }}>
              <EnhancementProgress steps={steps} progress={progress} currentStep={currentStep} />
            </div>
          )}

          {activeTab === 'suggested' && (
            <div>
              <h3
                style={{
                  fontSize: '16px',
                  fontWeight: 600,
                  marginBottom: '16px',
                  color: colors.foreground,
                }}
              >
                Suggested Enhancements
              </h3>
              {enhancementResults.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '40px 20px',
                    color: colors.mutedForeground,
                  }}
                >
                  <div
                    style={{
                      fontSize: '48px',
                      marginBottom: '16px',
                    }}
                  >
                    ✨
                  </div>
                  <p>No enhancements available yet.</p>
                  <p style={{ fontSize: '14px', marginTop: '8px' }}>
                    AI is analyzing your contact data...
                  </p>
                </div>
              ) : (
                <div>
                  {enhancementResults.map((result, index) => (
                    <div
                      key={index}
                      style={{
                        padding: '16px',
                        border: `1px solid ${colors.border}`,
                        borderRadius: '8px',
                        marginBottom: '12px',
                        backgroundColor: colors.card,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '8px',
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 600,
                            color: colors.foreground,
                            textTransform: 'capitalize',
                          }}
                        >
                          {result.field.replace(/_/g, ' ')}
                        </span>
                        <ConfidenceIndicator score={result.confidence} />
                      </div>
                      <ChangeHighlighter
                        original={{ [result.field]: result.oldValue }}
                        enhanced={{ [result.field]: result.newValue }}
                      />
                      <div
                        style={{
                          display: 'flex',
                          gap: '8px',
                          marginTop: '12px',
                        }}
                      >
                        <button
                          onClick={() => onFieldAccept?.(result.field, result.newValue)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: colors.primary,
                            color: colors.primaryForeground,
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '12px',
                            fontWeight: 500,
                          }}
                        >
                          Accept
                        </button>
                        <button
                          onClick={() => onFieldReject?.(result.field)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: 'transparent',
                            color: colors.mutedForeground,
                            border: `1px solid ${colors.border}`,
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '12px',
                            fontWeight: 500,
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'relationships' && (
            <div>
              <h3
                style={{
                  fontSize: '16px',
                  fontWeight: 600,
                  marginBottom: '16px',
                  color: colors.foreground,
                }}
              >
                Discovered Relationships
              </h3>
              {relationships.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '40px 20px',
                    color: colors.mutedForeground,
                  }}
                >
                  <div
                    style={{
                      fontSize: '48px',
                      marginBottom: '16px',
                    }}
                  >
                    🔗
                  </div>
                  <p>No relationships found yet.</p>
                  <p style={{ fontSize: '14px', marginTop: '8px' }}>
                    AI is analyzing your network...
                  </p>
                </div>
              ) : (
                <RelationshipDiscovery
                  relationships={relationships}
                  onSaveRelationship={onSaveRelationship}
                  onIgnoreRelationship={onIgnoreRelationship}
                  onViewGraph={onViewGraph}
                />
              )}
            </div>
          )}

          {activeTab === 'raw' && (
            <div>
              <h3
                style={{
                  fontSize: '16px',
                  fontWeight: 600,
                  marginBottom: '16px',
                  color: colors.foreground,
                }}
              >
                Raw AI Output
              </h3>
              {rawAIOutput ? (
                <pre
                  style={{
                    backgroundColor: colors.muted,
                    padding: '16px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    lineHeight: '1.5',
                    overflow: 'auto',
                    color: colors.foreground,
                    fontFamily: 'monospace',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {rawAIOutput}
                </pre>
              ) : (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '40px 20px',
                    color: colors.mutedForeground,
                  }}
                >
                  <div
                    style={{
                      fontSize: '48px',
                      marginBottom: '16px',
                    }}
                  >
                    🤖
                  </div>
                  <p>No raw output available.</p>
                  <p style={{ fontSize: '14px', marginTop: '8px' }}>
                    AI processing will show detailed output here.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer with action buttons */}
        <div
          style={{
            padding: '20px',
            borderTop: `1px solid ${colors.border}`,
            backgroundColor: colors.card,
          }}
        >
          <div
            style={{
              display: 'flex',
              gap: '12px',
              justifyContent: 'flex-end',
            }}
          >
            <button
              onClick={onReject}
              style={{
                padding: '10px 20px',
                backgroundColor: 'transparent',
                color: colors.mutedForeground,
                border: `1px solid ${colors.border}`,
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 500,
                transition: 'all 0.2s ease',
              }}
            >
              Reject All
            </button>
            <button
              onClick={() => enrichedContact && onAccept(enrichedContact)}
              disabled={!enrichedContact}
              style={{
                padding: '10px 20px',
                backgroundColor: colors.primary,
                color: colors.primaryForeground,
                border: 'none',
                borderRadius: '6px',
                cursor: enrichedContact ? 'pointer' : 'not-allowed',
                fontSize: '14px',
                fontWeight: 500,
                opacity: enrichedContact ? 1 : 0.5,
                transition: 'all 0.2s ease',
              }}
            >
              Accept All
            </button>
          </div>
        </div>
      </div>
    </>,
    container
  );
};
