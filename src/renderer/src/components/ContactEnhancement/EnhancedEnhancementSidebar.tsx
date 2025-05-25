import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SidePanel } from '../SidePanel/SidePanel';
import { Contact } from '../../../../types/database';
import { ChangeHighlighter } from './ChangeHighlighter';
import { EnhancementProgress, EnhancementProgressStep } from './EnhancementProgress';
import { RelationshipDiscovery, Relationship } from './RelationshipDiscovery';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import { Monitor, Eye, EyeOff, Download, Copy, RefreshCw, Search, XCircle, ExternalLink } from 'lucide-react';
import './EnhancementSidebar-updated.css';
import './EnhancementProgress.css';
import './ConfidenceIndicator.css';
import './RelationshipDiscovery.css';
import { Button } from '../ui/button';
import { Loader2 } from 'lucide-react';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface ScrapingProgress {
  step: string;
  message: string;
  progress: number;
  detail?: string;
  timestamp: number;
}

interface ScrapingDebugInfo {
  url?: string;
  screenshot?: string;
  html?: string;
  cookies?: any[];
  networkRequests?: string[];
  errors?: string[];
}

interface EnhancedEnhancementSidebarProps {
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
  autoEnhance?: boolean;
}

export const EnhancedEnhancementSidebar: React.FC<EnhancedEnhancementSidebarProps> = ({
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
  autoEnhance = true
}) => {
  const [activeTab, setActiveTab] = useState<'suggested' | 'relationships' | 'raw' | 'debug'>('suggested');
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>({});
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>({});
  
  // Debug state
  const [debugMode, setDebugMode] = useState(false);
  const [showBrowser, setShowBrowser] = useState(true);
  const [scrapingProgress, setScrapingProgress] = useState<ScrapingProgress[]>([]);
  const [debugInfo, setDebugInfo] = useState<ScrapingDebugInfo>({});
  const [enhancementInProgress, setEnhancementInProgress] = useState(false);
  
  // Refs for auto-scrolling debug logs
  const debugLogRef = useRef<HTMLDivElement>(null);
  const progressLogRef = useRef<HTMLDivElement>(null);
  
  // Enhancement process steps
  const [steps, setSteps] = useState<EnhancementProgressStep[]>([
    { id: 'initialize', label: 'Initializing...', status: 'waiting' },
    { id: 'setup', label: 'Setting up browser', status: 'waiting' },
    { id: 'login', label: 'Checking authentication', status: 'waiting' },
    { id: 'search', label: 'Searching profiles', status: 'waiting' },
    { id: 'scrape', label: 'Extracting data', status: 'waiting' },
    { id: 'analyze', label: 'Analyzing data', status: 'waiting' },
    { id: 'complete', label: 'Completing enhancement', status: 'waiting' }
  ]);

  // Auto-scroll debug logs
  useEffect(() => {
    if (debugLogRef.current) {
      debugLogRef.current.scrollTop = debugLogRef.current.scrollHeight;
    }
  }, [debugInfo]);

  useEffect(() => {
    if (progressLogRef.current) {
      progressLogRef.current.scrollTop = progressLogRef.current.scrollHeight;
    }
  }, [scrapingProgress]);

  // Listen for LinkedIn progress events
  useEffect(() => {
    if (!open) return;

    // Listen for progress updates from the LinkedIn scraper
    const handleProgress = (progress: any) => {
      console.log('📈 LinkedIn progress update:', progress);
      
      if (progress && enhancementInProgress) {
        setScrapingProgress(prev => [...prev, {
          step: progress.currentStep || 'unknown',
          message: progress.message || `Processing ${progress.currentStep}...`,
          progress: progress.progress || 0,
          detail: progress.detail,
          timestamp: Date.now()
        }]);
      }
    };

    // Listen for debug information updates
    const handleDebugInfo = (info: any) => {
      console.log('🐛 LinkedIn debug info:', info);
      
      setDebugInfo(prev => ({
        ...prev,
        ...info
      }));
    };

    // Set up event listeners
    if (window.api && window.api.on) {
      window.api.on('linkedin:progress', handleProgress);
      window.api.on('linkedin:debug', handleDebugInfo);
    }

    // Cleanup listeners when component unmounts or sidebar closes
    return () => {
      if (window.api && window.api.removeAllListeners) {
        window.api.removeAllListeners('linkedin:progress');
        window.api.removeAllListeners('linkedin:debug');
      }
    };
  }, [open, enhancementInProgress]);

  // Update steps based on current step and progress
  useEffect(() => {
    if (!loading && !enhancementInProgress) {
      setSteps(prev => prev.map(step => ({
        ...step,
        status: enhancementResults.length > 0 ? 'completed' : 'waiting'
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
  }, [loading, enhancementInProgress, currentStep, enhancementResults.length]);

  // Auto-trigger enhancement when sidebar opens
  useEffect(() => {
    if (open && autoEnhance && !loading && !enhancementInProgress && enhancementResults.length === 0) {
      triggerLinkedInEnhancement();
    }
  }, [open, autoEnhance, loading, enhancementInProgress, enhancementResults.length]);

  // LinkedIn Enhancement with Progress Tracking
  const triggerLinkedInEnhancement = useCallback(async () => {
    if (!contact?.id) return;

    setEnhancementInProgress(true);
    setScrapingProgress([]);
    setDebugInfo({});
    
    // Switch to debug tab if debug mode is on
    if (debugMode) {
      setActiveTab('debug');
    }

    // Set up a timeout to ensure the process doesn't hang indefinitely
    const enhancementTimeout = setTimeout(() => {
      console.warn('⏰ LinkedIn enhancement timed out after 60 seconds');
      setScrapingProgress(prev => [...prev, {
        step: 'timeout',
        message: 'Enhancement process timed out. Please try again or check your LinkedIn credentials.',
        progress: 0,
        timestamp: Date.now()
      }]);
      setEnhancementInProgress(false);
    }, 60000); // 60 second timeout

    try {
      // Call the working LinkedIn scraping API with debug support
      const searchQuery = `${contact.first_name || ''} ${contact.last_name || ''} ${contact.company || ''}`.trim();
      
      console.log('🔍 Starting LinkedIn scraping with:', { searchQuery, debugMode, showBrowser });
      
      // Add initial progress
      setScrapingProgress([{
        step: 'initialize',
        message: 'Starting LinkedIn profile enhancement...',
        progress: 0,
        timestamp: Date.now()
      }]);
      
      // Use the enhanced LinkedIn scraper with progress support
      const result = await window.api.invoke('linkedin:scrapeProfileEnhanced', {
        query: searchQuery,
        options: {
          debug: debugMode,
          visible: showBrowser || debugMode
          // Note: Removed progressCallback and debugCallback as they cannot be cloned across IPC
          // Progress and debug info will be communicated via events instead
        }
      });
      
      // Clear the timeout since we got a response
      clearTimeout(enhancementTimeout);
      
      console.log('📊 LinkedIn scraping result:', result);
        
      if (result && result.success && result.profile) {
        // Transform LinkedIn data to enhancement results
        const linkedInData = result.profile;
        const newEnhancementResults: EnhancementResult[] = [];

        // Map LinkedIn fields to contact fields
        const fieldMappings = [
          { linkedin: 'title', contact: 'job_title', label: 'Job Title' },
          { linkedin: 'headline', contact: 'job_title', label: 'Job Title' },
          { linkedin: 'company.name', contact: 'company', label: 'Company' },
          { linkedin: 'location.name', contact: 'location', label: 'Location' },
          { linkedin: 'profileUrl', contact: 'linkedin', label: 'LinkedIn URL' }
        ];

        fieldMappings.forEach(mapping => {
          const linkedInValue = getNestedValue(linkedInData, mapping.linkedin);
          const currentValue = getNestedValue(contact, mapping.contact);
          
          if (linkedInValue && linkedInValue !== currentValue) {
            newEnhancementResults.push({
              field: mapping.contact,
              oldValue: currentValue || null,
              newValue: linkedInValue,
              confidence: 0.85 // LinkedIn scraping has high confidence
            });
          }
        });

        // Update progress with results
        setScrapingProgress(prev => [...prev, {
          step: 'complete',
          message: `Found ${newEnhancementResults.length} potential updates`,
          progress: 100,
          timestamp: Date.now()
        }]);

        // Update parent component with results
        console.log('✅ Enhancement results:', newEnhancementResults);
      } else {
        // Clear timeout on error too
        clearTimeout(enhancementTimeout);
        throw new Error(result?.error || 'LinkedIn scraping failed');
      }

    } catch (error) {
      // Make sure to clear the timeout on any error
      clearTimeout(enhancementTimeout);
      
      console.error('❌ LinkedIn enhancement error:', error);
      setScrapingProgress(prev => [...prev, {
        step: 'error',
        message: `Error: ${error instanceof Error ? error.message : String(error)}`,
        progress: 0,
        timestamp: Date.now()
      }]);
      
      setDebugInfo(prev => ({
        ...prev,
        errors: [...(prev.errors || []), error instanceof Error ? error.message : String(error)]
      }));
    } finally {
      // Always ensure we reset the loading state
      clearTimeout(enhancementTimeout);
      setEnhancementInProgress(false);
      
      // Add a small delay to ensure UI updates properly
      setTimeout(() => {
        console.log('🔄 Enhancement process completed, button should be re-enabled');
      }, 100);
    }
  }, [contact, debugMode, showBrowser]);

  // Helper function to get nested object values
  const getNestedValue = (obj: any, path: string): any => {
    return path.split('.').reduce((current, key) => current?.[key], obj);
  };

  // Field acceptance handlers
  const handleFieldAccept = (field: string, value: any) => {
    setAcceptedFields((prev) => ({ ...prev, [field]: true }));
    setRejectedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (onFieldAccept) {
      onFieldAccept(field, value);
    }
  };

  const handleFieldReject = (field: string) => {
    setRejectedFields((prev) => ({ ...prev, [field]: true }));
    setAcceptedFields((prev) => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
    if (onFieldReject) {
      onFieldReject(field);
    }
  };

  // Accept all changes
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
        (merged as any)[field] = (enrichedContact as any)[field];
      }
    });
    
    if (onAccept) {
      onAccept(merged);
    }
  };

  // Export debug information
  const exportDebugInfo = () => {
    const debugData = {
      contact: {
        id: contact.id,
        name: `${contact.first_name} ${contact.last_name}`,
        company: contact.company
      },
      progress: scrapingProgress,
      debugInfo: debugInfo,
      timestamp: new Date().toISOString()
    };
    
    const blob = new Blob([JSON.stringify(debugData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linkedin-debug-${contact.id}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Copy debug info to clipboard
  const copyDebugInfo = async () => {
    try {
      const debugText = scrapingProgress.map(p => 
        `[${new Date(p.timestamp).toLocaleTimeString()}] ${p.step}: ${p.message}${p.detail ? ` (${p.detail})` : ''}`
      ).join('\n');
      
      await navigator.clipboard.writeText(debugText);
      // Show success toast or feedback
    } catch (error) {
      console.error('Failed to copy debug info:', error);
    }
  };

  // Auto-enable showBrowser when switching to debug tab
  useEffect(() => {
    if (activeTab === 'debug' && !showBrowser) {
      setShowBrowser(true);
    }
  }, [activeTab, showBrowser]);

  // Clear LinkedIn credentials
  const clearLinkedInCredentials = async () => {
    try {
      setDebugInfo(prev => ({ ...prev, message: '🗑️ Clearing LinkedIn credentials...' }));
      await window.api.invoke('linkedin:clear-credentials');
      setDebugInfo(prev => ({ ...prev, message: '✅ LinkedIn credentials cleared successfully! You can now re-enter them in Settings.' }));
    } catch (error: any) {
      setDebugInfo(prev => ({ ...prev, message: `❌ Error clearing credentials: ${error.message}` }));
    }
  };

  // Manual Login handler
  const handleManualLogin = async () => {
    try {
      setDebugInfo(prev => ({ ...prev, message: '🔑 Opening LinkedIn for manual login...' }));
      
      // Call a new API endpoint for manual login
      const result = await window.api.invoke('linkedin:manual-login');
      
      if (result.success) {
        setDebugInfo(prev => ({ ...prev, message: '✅ Manual login window opened. Please complete login in the browser.' }));
      } else {
        setDebugInfo(prev => ({ ...prev, message: `❌ Failed to open manual login: ${result.message}` }));
      }
    } catch (error: any) {
      setDebugInfo(prev => ({ ...prev, message: `❌ Error opening manual login: ${error.message}` }));
    }
  };

  // Test browser visibility
  const handleTestBrowserVisibility = async () => {
    try {
      setEnhancementInProgress(true);
      setScrapingProgress([{
        step: 'test',
        message: 'Testing browser window visibility...',
        progress: 0,
        timestamp: Date.now()
      }]);

      const result = await window.api.invoke('linkedin:test-browser-visibility');
      
      if (result.success) {
        setScrapingProgress(prev => [...prev, {
          step: 'test-success',
          message: 'Browser visibility test started! Check if you can see a test window.',
          progress: 100,
          timestamp: Date.now()
        }]);
      } else {
        setScrapingProgress(prev => [...prev, {
          step: 'test-error',
          message: `Browser test failed: ${result.message}`,
          progress: 0,
          timestamp: Date.now()
        }]);
      }
    } catch (error) {
      console.error('Browser visibility test error:', error);
      setScrapingProgress(prev => [...prev, {
        step: 'test-error',
        message: `Browser test error: ${error instanceof Error ? error.message : String(error)}`,
        progress: 0,
        timestamp: Date.now()
      }]);
    } finally {
      setEnhancementInProgress(false);
    }
  };

  // Manual reset function for stuck enhancement processes
  const handleManualReset = () => {
    console.log('🔄 Manual reset triggered by user');
    setEnhancementInProgress(false);
    setScrapingProgress(prev => [...prev, {
      step: 'reset',
      message: 'Enhancement process manually reset by user',
      progress: 0,
      timestamp: Date.now()
    }]);
  };

  if (!open) return null;
  
  const contactName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Contact';

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`Enhance ${contactName}`}
      className="enhancement-sidebar enhanced"
      defaultWidth={500}
      persistKey="enhancedEnhancementSidebarWidth"
    >
      {/* Tab Navigation */}
      <div className="enhancement-sidebar__tabs">
        <button
          className={`enhancement-sidebar__tab${activeTab === 'suggested' ? ' active' : ''}`}
          onClick={() => setActiveTab('suggested')}
        >
          Suggested Updates
          {enhancementResults.length > 0 && (
            <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
              {enhancementResults.length}
            </span>
          )}
        </button>
        <button
          className={`enhancement-sidebar__tab${activeTab === 'relationships' ? ' active' : ''}`}
          onClick={() => setActiveTab('relationships')}
        >
          Relationships
          {relationships.length > 0 && (
            <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
              {relationships.length}
            </span>
          )}
        </button>
        <button
          className={`enhancement-sidebar__tab${activeTab === 'raw' ? ' active' : ''}`}
          onClick={() => setActiveTab('raw')}
        >
          AI Output
        </button>
        <button
          className={`enhancement-sidebar__tab${activeTab === 'debug' ? ' active' : ''}${debugMode ? ' debug-active' : ''}`}
          onClick={() => setActiveTab('debug')}
        >
          <Monitor className="w-4 h-4 mr-1" />
          Debug
          {scrapingProgress.length > 0 && (
            <span className="badge bg-green-100 text-green-600 dark:bg-green-900 dark:text-green-300">
              {scrapingProgress.length}
            </span>
          )}
        </button>
      </div>
      
      <div className="enhancement-sidebar__content">
        {/* Loading State */}
        {(loading || enhancementInProgress) && (
          <EnhancementProgress
            steps={steps}
            currentStep={currentStep}
            progress={progress}
          />
        )}
        
        {/* Suggested Updates Tab */}
        {activeTab === 'suggested' && !loading && !enhancementInProgress && (
          <>
            <div className="enhancement-controls mb-4">
              <button
                onClick={triggerLinkedInEnhancement}
                disabled={enhancementInProgress}
                className="btn-secondary text-sm"
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${enhancementInProgress ? 'animate-spin' : ''}`} />
                {enhancementInProgress ? 'Enhancing...' : 'Re-enhance with LinkedIn'}
              </button>
              
              {enhancementInProgress && (
                <button
                  onClick={handleManualReset}
                  className="btn-outline text-sm ml-2 text-red-600 border-red-300 hover:bg-red-50"
                >
                  <XCircle className="w-4 h-4 mr-2" />
                  Reset
                </button>
              )}
            </div>
            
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
                          className="accept-btn bg-blue-600 hover:bg-blue-700 text-white"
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
                <p>No enhancement data available.</p>
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={triggerLinkedInEnhancement}
                    disabled={enhancementInProgress}
                    className="btn-primary"
                  >
                    {enhancementInProgress ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Enhancing...
                      </>
                    ) : (
                      'Start LinkedIn Enhancement'
                    )}
                  </button>
                  
                  {enhancementInProgress && (
                    <button
                      onClick={handleManualReset}
                      className="btn-outline text-red-600 border-red-300 hover:bg-red-50"
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      Reset
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
        
        {/* Relationships Tab */}
        {activeTab === 'relationships' && !loading && !enhancementInProgress && (
          <RelationshipDiscovery
            relationships={relationships}
            onViewGraph={onViewGraph}
            onSaveRelationship={onSaveRelationship}
            onIgnoreRelationship={onIgnoreRelationship}
          />
        )}
        
        {/* Raw AI Output Tab */}
        {activeTab === 'raw' && !loading && !enhancementInProgress && (
          <div className="enhancement-sidebar__raw-output">
            <pre>{rawAIOutput || 'No raw output available.'}</pre>
          </div>
        )}
        
        {/* Debug Tab */}
        {activeTab === 'debug' && (
          <div className="debug-panel">
            {/* Debug Controls */}
            <div className="debug-controls mb-4 p-3 bg-gray-50 dark:bg-gray-800 rounded">
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-medium">Debug Controls</h4>
                <div className="flex gap-2">
                  <button
                    onClick={() => setDebugMode(!debugMode)}
                    className={`btn-sm ${debugMode ? 'bg-green-600 text-white' : 'bg-gray-200'}`}
                  >
                    {debugMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    Debug Mode
                  </button>
                  <button
                    onClick={() => setShowBrowser(!showBrowser)}
                    className={`btn-sm ${showBrowser ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}
                  >
                    <Monitor className="w-4 h-4" />
                    Show Browser
                  </button>
                </div>
              </div>
              
              <div className="space-y-3">
                <Button
                  onClick={triggerLinkedInEnhancement}
                  disabled={enhancementInProgress}
                  size="sm"
                  className="w-full"
                >
                  {enhancementInProgress ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4" />
                      Test Enhancement
                    </>
                  )}
                </Button>

                <Button
                  onClick={handleManualLogin}
                  disabled={enhancementInProgress}
                  size="sm"
                  className="w-full"
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Manual Login
                </Button>

                <Button
                  onClick={copyDebugInfo}
                  disabled={scrapingProgress.length === 0}
                  size="sm"
                  className="w-full"
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Copy Logs
                </Button>

                <Button
                  onClick={exportDebugInfo}
                  disabled={scrapingProgress.length === 0}
                  size="sm"
                  className="w-full"
                >
                  <Download className="mr-2 h-4 w-4" />
                  Export
                </Button>

                <Button
                  onClick={handleTestBrowserVisibility}
                  size="sm"
                  className="w-full"
                >
                  <Monitor className="mr-2 h-4 w-4" />
                  Test Browser Visibility
                </Button>

                {enhancementInProgress && (
                  <Button
                    onClick={handleManualReset}
                    variant="outline"
                    size="sm"
                    className="w-full text-red-600 border-red-300 hover:bg-red-50"
                  >
                    <XCircle className="mr-2 h-4 w-4" />
                    Force Reset (If Stuck)
                  </Button>
                )}
              </div>
            </div>
            
            {/* Progress Log */}
            <div className="debug-section mb-4">
              <h4 className="font-medium mb-2">Scraping Progress</h4>
              <div 
                ref={progressLogRef}
                className="debug-log h-40 overflow-y-auto p-2 bg-black text-green-400 font-mono text-xs rounded"
              >
                {scrapingProgress.length === 0 ? (
                  <div className="text-gray-500">No progress data yet. Start an enhancement to see live progress...</div>
                ) : (
                  scrapingProgress.map((progress, index) => (
                    <div key={index} className="mb-1">
                      <span className="text-gray-400">
                        [{new Date(progress.timestamp).toLocaleTimeString()}]
                      </span>
                      <span className="text-blue-400 ml-2">{progress.step}:</span>
                      <span className="ml-2">{progress.message}</span>
                      {progress.detail && (
                        <span className="text-yellow-400 ml-2">({progress.detail})</span>
                      )}
                      <span className="text-purple-400 ml-2">[{progress.progress}%]</span>
                    </div>
                  ))
                )}
              </div>
            </div>
            
            {/* Current URL */}
            {debugInfo.url && (
              <div className="debug-section mb-4">
                <h4 className="font-medium mb-2">Current URL</h4>
                <div className="p-2 bg-gray-100 dark:bg-gray-700 rounded text-sm font-mono break-all">
                  {debugInfo.url}
                </div>
              </div>
            )}
            
            {/* Screenshot */}
            {debugInfo.screenshot && (
              <div className="debug-section mb-4">
                <h4 className="font-medium mb-2">Current Screenshot</h4>
                <div className="border rounded overflow-hidden">
                  <img 
                    src={debugInfo.screenshot} 
                    alt="Browser screenshot" 
                    className="w-full h-auto max-h-64 object-contain bg-gray-100"
                  />
                </div>
              </div>
            )}
            
            {/* Network Requests */}
            {debugInfo.networkRequests && debugInfo.networkRequests.length > 0 && (
              <div className="debug-section mb-4">
                <h4 className="font-medium mb-2">Recent Network Requests</h4>
                <div className="max-h-32 overflow-y-auto">
                  {debugInfo.networkRequests.slice(-10).map((request, index) => (
                    <div key={index} className="text-xs p-1 border-b border-gray-200 dark:border-gray-600 font-mono break-all">
                      {request}
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Errors */}
            {debugInfo.errors && debugInfo.errors.length > 0 && (
              <div className="debug-section mb-4">
                <h4 className="font-medium mb-2 text-red-600">Errors</h4>
                <div className="max-h-32 overflow-y-auto">
                  {debugInfo.errors.map((error, index) => (
                    <div key={index} className="text-xs p-2 bg-red-50 dark:bg-red-900 text-red-800 dark:text-red-200 rounded mb-1">
                      {error}
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Credentials Management */}
            <div style={{ 
              background: '#fff3cd', 
              border: '1px solid #ffeaa7',
              borderRadius: '6px',
              padding: '12px',
              marginTop: '15px'
            }}>
              <h4 style={{ margin: '0 0 8px 0', fontSize: '13px', fontWeight: '600', color: '#856404' }}>
                🔐 Credentials Management
              </h4>
              <p style={{ fontSize: '12px', color: '#856404', margin: '0 0 10px 0' }}>
                If you&apos;re getting credential errors, you may need to reset your LinkedIn credentials.
              </p>
              <button
                onClick={clearLinkedInCredentials}
                style={{
                  background: '#dc3545',
                  color: 'white',
                  padding: '8px 12px',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: '500'
                }}
                onMouseOver={(e) => (e.target as HTMLButtonElement).style.background = '#c82333'}
                onMouseOut={(e) => (e.target as HTMLButtonElement).style.background = '#dc3545'}
              >
                🗑️ Clear LinkedIn Credentials
              </button>
            </div>
          </div>
        )}
      </div>
      
      {/* Action Buttons */}
      <div className="enhancement-sidebar__actions">
        {!loading && !enhancementInProgress && enhancementResults.length > 0 && (
          <>
            <button 
              className="btn-primary" 
              onClick={handleAcceptAll}
            >
              Accept All Changes
            </button>
            <button 
              className="btn-secondary" 
              onClick={onReject}
            >
              Reject All
            </button>
          </>
        )}
      </div>
    </SidePanel>
  );
};

export default EnhancedEnhancementSidebar;