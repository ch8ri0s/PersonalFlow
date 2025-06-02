import React, { useState, useEffect, useCallback } from 'react';
import { X, RefreshCw, Loader2, CheckCircle, AlertCircle, User, Building2, Info } from 'lucide-react';
import { Contact } from '../../../../types/database';
import { LinkedInEnhancementService } from '../../services/LinkedInEnhancementService';
import { logger } from '../../services/FrontendLogger';

// Add debug interfaces
interface NavigationStep {
  url: string;
  title: string;
  timestamp: number;
  action: string;
  timing: {
    loadTime: number;
    domContentLoaded: number;
    networkIdle: number;
  };
}

interface ProfileCandidate {
  profileUrl: string;
  name: string;
  headline?: string;
  company?: string;
  location?: string;
  confidenceScore: number;
  matchReason: string;
  extractionDetails?: {
    searchResultIndex: number;
    nameMatchType: 'exact' | 'partial' | 'fuzzy';
    companyMatch: boolean;
    locationMatch: boolean;
    headlineKeywords: string[];
  };
}

interface SearchFindings {
  searchUrl: string;
  totalResults: number;
  candidatesExtracted: number;
  searchFilters: string[];
  searchTiming: {
    searchTime: number;
    extractionTime: number;
    scoringTime: number;
  };
  allCandidates: ProfileCandidate[];
  rejectedCandidates: Array<{
    candidate: ProfileCandidate;
    rejectionReason: string;
  }>;
}

interface DebugSessionInfo {
  sessionId: string;
  query: string;
  currentStep: string;
  isPaused: boolean;
  navigationHistory: NavigationStep[];
  searchFindings: SearchFindings[];
  profileCandidates: ProfileCandidate[];
  screenshotCount: number;
  startTime: number;
  elapsed: number;
}

const ContactEnhancementSidebar: React.FC<ContactEnhancementSidebarProps | undefined> = (props) => {
  const contact = props?.contact;
  // ... existing state ...

  // Enhanced debug state
  const [debugMode, setDebugMode] = useState(false);
  const [activeDebugSession, setActiveDebugSession] = useState<string | null>(null);
  const [debugSessionInfo, setDebugSessionInfo] = useState<DebugSessionInfo | null>(null);
  const [debugRefreshInterval, setDebugRefreshInterval] = useState<NodeJS.Timeout | null>(null);
  const [showNavigationDetails, setShowNavigationDetails] = useState(true);
  const [showCandidateDetails, setShowCandidateDetails] = useState(true);
  const [showRejectedCandidates, setShowRejectedCandidates] = useState(false);

  // Start enhanced debug session
  const startDebugSession = useCallback(async () => {
    if (!contactName.trim()) {
      toast.error('Please enter a contact name first');
      return;
    }

    try {
      setIsLoading(true);
      const result = await window.electron.invoke('linkedin:start-debug-session', contactName.trim(), {
        visible: true,
        autoSelection: false,
        confidenceThreshold: 0.8
      });

      if (result.success && result.sessionId) {
        setActiveDebugSession(result.sessionId);
        setDebugMode(true);
        toast.success('Debug session started successfully');
        
        // Start periodic refresh of debug info
        const interval = setInterval(async () => {
          await refreshDebugInfo(result.sessionId);
        }, 2000);
        setDebugRefreshInterval(interval);
        
        // Immediately get initial info
        await refreshDebugInfo(result.sessionId);
      } else {
        toast.error(result.error || 'Failed to start debug session');
      }
    } catch (error) {
      console.error('Error starting debug session:', error);
      toast.error('Failed to start debug session');
    } finally {
      setIsLoading(false);
    }
  }, [contactName]);

  // Refresh debug session info
  const refreshDebugInfo = useCallback(async (sessionId: string) => {
    try {
      const result = await window.electron.invoke('linkedin:get-debug-session-info', sessionId);
      if (result.success && result.sessionInfo) {
        setDebugSessionInfo(result.sessionInfo);
      }
    } catch (error) {
      console.error('Error refreshing debug info:', error);
    }
  }, []);

  // End debug session
  const endDebugSession = useCallback(async () => {
    if (!activeDebugSession) return;

    try {
      await window.electron.invoke('linkedin:end-debug-session', activeDebugSession);
      setActiveDebugSession(null);
      setDebugSessionInfo(null);
      setDebugMode(false);
      
      if (debugRefreshInterval) {
        clearInterval(debugRefreshInterval);
        setDebugRefreshInterval(null);
      }
      
      toast.success('Debug session ended');
    } catch (error) {
      console.error('Error ending debug session:', error);
      toast.error('Failed to end debug session');
    }
  }, [activeDebugSession, debugRefreshInterval]);

  // Perform enhanced search
  const performEnhancedSearch = useCallback(async () => {
    if (!activeDebugSession) return;

    try {
      setIsLoading(true);
      const result = await window.electron.invoke('linkedin:debug-enhanced-search', 
        activeDebugSession, 
        contactName.trim(), 
        {
          confidenceThreshold: 0.8,
          maxCandidates: 10,
          autoSelect: false
        }
      );

      if (result.success) {
        toast.success(`Search completed! Found ${result.navigationSteps} navigation steps`);
        await refreshDebugInfo(activeDebugSession);
      } else {
        toast.error(result.error || 'Enhanced search failed');
      }
    } catch (error) {
      console.error('Error performing enhanced search:', error);
      toast.error('Enhanced search failed');
    } finally {
      setIsLoading(false);
    }
  }, [activeDebugSession, contactName, refreshDebugInfo]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (debugRefreshInterval) {
        clearInterval(debugRefreshInterval);
      }
    };
  }, [debugRefreshInterval]);

  // Format timing for display
  const formatTiming = (ms: number): string => {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  // Format confidence score
  const formatConfidence = (score: number): string => {
    return `${(score * 100).toFixed(1)}%`;
  };

  const refreshDebugInfo = useCallback(async () => {
    if (!contact?.id) return;
    
    try {
      // Clear previous debug info and set loading state
      setDebugInfo({});
      setIsRefreshing(true);
      
      logger.info(`Refreshing debug info for contact: ${contactName}`);
      
      // Refresh the enhancement with debug info
      const result = await LinkedInEnhancementService.enhanceContact(contact, {
        includeDebugInfo: true,
        enableAdvancedFeatures: true
      });
      
      if (result.success && result.data) {
        setDebugInfo(result.data);
        logger.info('Debug info refreshed successfully');
      } else {
        logger.error('Failed to refresh debug info', { error: result.message });
      }
    } catch (error) {
      logger.error('Error refreshing debug info', { error });
    } finally {
      setIsRefreshing(false);
    }
  }, [contact?.id]); // Only depend on contact.id

  const handleManualEnhancement = useCallback(async () => {
    if (!contact?.id) return;
    
    try {
      setIsEnhancing(true);
      logger.info(`Manual enhancement triggered for contact: ${contactName}`);
      
      const result = await LinkedInEnhancementService.enhanceContact(contact, {
        forceRefresh: true,
        includeDebugInfo: true
      });
      
      if (result.success) {
        logger.info('Manual enhancement completed successfully');
        // Refresh the debug info to show updated state
        await refreshDebugInfo();
      } else {
        logger.error('Manual enhancement failed', { error: result.message });
      }
    } catch (error) {
      logger.error('Error during manual enhancement', { error });
    } finally {
      setIsEnhancing(false);
    }
  }, [contact?.id, refreshDebugInfo]);

  return (
    <div className="w-80 bg-white border-l border-gray-200 p-6 overflow-y-auto">
      {/* ... existing header content ... */}

      {/* Enhanced Debug Mode Toggle */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-gray-900">Debug Mode</h3>
          <button
            onClick={() => setDebugMode(!debugMode)}
            className={`px-3 py-1 text-xs rounded ${
              debugMode 
                ? 'bg-blue-100 text-blue-700' 
                : 'bg-gray-100 text-gray-600'
            }`}
          >
            {debugMode ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {debugMode && (
          <div className="space-y-3">
            {!activeDebugSession ? (
              <button
                onClick={startDebugSession}
                disabled={isLoading}
                className="w-full px-4 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {isLoading ? 'Starting...' : 'Start Debug Session'}
              </button>
            ) : (
              <div className="space-y-2">
                <div className="text-xs text-gray-600">
                  Session: {activeDebugSession?.substring(0, 8)}...
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={performEnhancedSearch}
                    disabled={isLoading}
                    className="flex-1 px-3 py-2 bg-green-600 text-white text-xs rounded hover:bg-green-700 disabled:opacity-50"
                  >
                    {isLoading ? 'Searching...' : 'Enhanced Search'}
                  </button>
                  <button
                    onClick={endDebugSession}
                    className="px-3 py-2 bg-red-600 text-white text-xs rounded hover:bg-red-700"
                  >
                    End
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Debug Session Information */}
      {debugMode && debugSessionInfo && (
        <div className="mb-6 space-y-4">
          {/* Session Overview */}
          <div className="bg-blue-50 p-3 rounded-lg">
            <h4 className="text-sm font-medium text-blue-900 mb-2">Session Overview</h4>
            <div className="text-xs text-blue-700 space-y-1">
              <div>Query: {debugSessionInfo.query}</div>
              <div>Status: {debugSessionInfo.currentStep}</div>
              <div>Duration: {formatTiming(debugSessionInfo.elapsed)}</div>
              <div>Screenshots: {debugSessionInfo.screenshotCount}</div>
            </div>
          </div>

          {/* Navigation History */}
          <div className="bg-gray-50 p-3 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-gray-900">Browser Navigation</h4>
              <button
                onClick={() => setShowNavigationDetails(!showNavigationDetails)}
                className="text-xs text-gray-600 hover:text-gray-800"
              >
                {showNavigationDetails ? 'Hide' : 'Show'} Details
              </button>
            </div>
            
            <div className="text-xs text-gray-600 mb-2">
              {debugSessionInfo.navigationHistory.length} navigation steps
            </div>

            {showNavigationDetails && (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {debugSessionInfo.navigationHistory.map((step, index) => (
                  <div key={index} className="bg-white p-2 rounded border">
                    <div className="font-medium text-xs text-gray-800 truncate">
                      {step.title || 'Loading...'}
                    </div>
                    <div className="text-xs text-gray-600 truncate">
                      {step.url}
                    </div>
                    <div className="text-xs text-gray-500 mt-1 flex gap-2">
                      <span>Load: {formatTiming(step.timing.loadTime)}</span>
                      <span>DOM: {formatTiming(step.timing.domContentLoaded)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Search Findings */}
          {debugSessionInfo.searchFindings.length > 0 && (
            <div className="bg-green-50 p-3 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-medium text-green-900">LinkedIn People Search</h4>
                <button
                  onClick={() => setShowCandidateDetails(!showCandidateDetails)}
                  className="text-xs text-green-700 hover:text-green-800"
                >
                  {showCandidateDetails ? 'Hide' : 'Show'} Details
                </button>
              </div>

              {debugSessionInfo.searchFindings.map((findings, findingsIndex) => (
                <div key={findingsIndex} className="space-y-2">
                  <div className="text-xs text-green-700">
                    <div>Total Results: {findings.totalResults}</div>
                    <div>Extracted: {findings.candidatesExtracted}</div>
                    <div>Qualified: {findings.allCandidates.length}</div>
                    <div>Rejected: {findings.rejectedCandidates.length}</div>
                  </div>

                  <div className="text-xs text-green-600">
                    Search: {formatTiming(findings.searchTiming.searchTime)} | 
                    Extract: {formatTiming(findings.searchTiming.extractionTime)} | 
                    Score: {formatTiming(findings.searchTiming.scoringTime)}
                  </div>

                  {showCandidateDetails && (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      <h5 className="text-xs font-medium text-green-800">Top Candidates:</h5>
                      {findings.allCandidates.slice(0, 5).map((candidate, index) => (
                        <div key={index} className="bg-white p-2 rounded border">
                          <div className="flex items-center justify-between">
                            <div className="font-medium text-xs text-gray-800">
                              {candidate.name}
                            </div>
                            <div className="text-xs font-medium text-green-600">
                              {formatConfidence(candidate.confidenceScore)}
                            </div>
                          </div>
                          {candidate.company && (
                            <div className="text-xs text-gray-600">{candidate.company}</div>
                          )}
                          {candidate.headline && (
                            <div className="text-xs text-gray-500 truncate">{candidate.headline}</div>
                          )}
                          <div className="text-xs text-gray-500 mt-1">
                            {candidate.matchReason}
                          </div>
                          {candidate.extractionDetails && (
                            <div className="text-xs text-gray-400 mt-1">
                              #{candidate.extractionDetails.searchResultIndex} • {candidate.extractionDetails.nameMatchType} match
                              {candidate.extractionDetails.companyMatch && ' • company ✓'}
                              {candidate.extractionDetails.locationMatch && ' • location ✓'}
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Rejected Candidates */}
                      {findings.rejectedCandidates.length > 0 && (
                        <div className="mt-3">
                          <div className="flex items-center justify-between">
                            <h5 className="text-xs font-medium text-red-700">Rejected Candidates:</h5>
                            <button
                              onClick={() => setShowRejectedCandidates(!showRejectedCandidates)}
                              className="text-xs text-red-600 hover:text-red-700"
                            >
                              {showRejectedCandidates ? 'Hide' : 'Show'} ({findings.rejectedCandidates.length})
                            </button>
                          </div>
                          
                          {showRejectedCandidates && (
                            <div className="space-y-1 mt-2 max-h-32 overflow-y-auto">
                              {findings.rejectedCandidates.slice(0, 10).map((rejected, index) => (
                                <div key={index} className="bg-red-50 p-2 rounded border">
                                  <div className="text-xs text-gray-800 font-medium">
                                    {rejected.candidate.name}
                                  </div>
                                  <div className="text-xs text-red-600">
                                    {rejected.rejectionReason}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ... existing content ... */}
    </div>
  );
};

export default ContactEnhancementSidebar; 