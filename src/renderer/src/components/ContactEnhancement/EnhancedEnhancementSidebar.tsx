import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SidePanel } from '../SidePanel/SidePanel';
import { Contact } from '../../../../types/database';
import { ChangeHighlighter } from './ChangeHighlighter';
import {
  EnhancementProgress,
  EnhancementProgressStep,
} from './EnhancementProgress';
import { RelationshipDiscovery, Relationship } from './RelationshipDiscovery';
import { ConfidenceIndicator } from './ConfidenceIndicator';
import {
  Monitor,
  Eye,
  EyeOff,
  Download,
  Copy,
  RefreshCw,
  Search,
  XCircle,
  ExternalLink,
  CheckCircle,
  User,
  Globe,
  AlertCircle,
} from 'lucide-react';
import './EnhancementSidebar-updated.css';
import './EnhancementProgress.css';
import './ConfidenceIndicator.css';
import './RelationshipDiscovery.css';
import { Button } from '../ui/button';
import { Loader2 } from 'lucide-react';
import { logger } from '../../utils/logger';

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

interface ProfileCandidate {
  name: string;
  profileUrl: string;
  headline?: string;
  company?: string;
  location?: string;
  profileImageUrl?: string;
  confidenceScore: number;
  matchReason: string;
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

export const EnhancedEnhancementSidebar: React.FC<
  EnhancedEnhancementSidebarProps
> = ({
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
  autoEnhance = false,
}) => {
  const [activeTab, setActiveTab] = useState<
    'search' | 'browser' | 'suggested' | 'relationships' | 'raw'
  >('search');
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>(
    {}
  );
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>(
    {}
  );

  // Search and confirmation state
  const [searchQuery, setSearchQuery] = useState('');
  const [profileCandidates, setProfileCandidates] = useState<
    ProfileCandidate[]
  >([]);
  const [selectedProfile, setSelectedProfile] =
    useState<ProfileCandidate | null>(null);
  const [searchInProgress, setSearchInProgress] = useState(false);
  const [confirmationStep, setConfirmationStep] = useState<
    'search' | 'confirm' | 'scraping' | 'complete'
  >('search');

  // Browser state - always visible and prominent
  const [browserVisible] = useState(true); // Always true - browser is always visible
  const [scrapingProgress, setScrapingProgress] = useState<ScrapingProgress[]>(
    []
  );
  const [debugInfo, setDebugInfo] = useState<ScrapingDebugInfo>({});
  const [enhancementInProgress, setEnhancementInProgress] = useState(false);

  // Refs for auto-scrolling debug logs
  const debugLogRef = useRef<HTMLDivElement>(null);
  const progressLogRef = useRef<HTMLDivElement>(null);

  // Enhancement process steps
  const [steps, setSteps] = useState<EnhancementProgressStep[]>([
    { id: 'search', label: 'Search LinkedIn profiles', status: 'waiting' },
    { id: 'confirm', label: 'Confirm profile selection', status: 'waiting' },
    { id: 'scrape', label: 'Extract profile data', status: 'waiting' },
    { id: 'analyze', label: 'Analyze and map data', status: 'waiting' },
    { id: 'complete', label: 'Enhancement complete', status: 'waiting' },
  ]);

  // Initialize search query from contact data
  useEffect(() => {
    if (contact && open) {
      const query =
        `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
      setSearchQuery(query);
    }
  }, [contact, open]);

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
      logger.info('📈 LinkedIn progress update:', progress);

      if (progress && enhancementInProgress) {
        setScrapingProgress((prev) => [
          ...prev,
          {
            step: progress.currentStep || 'unknown',
            message:
              progress.message || `Processing ${progress.currentStep}...`,
            progress: progress.progress || 0,
            detail: progress.detail,
            timestamp: Date.now(),
          },
        ]);
      }
    };

    // Listen for debug information updates
    const handleDebugInfo = (info: any) => {
      logger.info('🐛 LinkedIn debug info:', info);

      setDebugInfo((prev) => ({
        ...prev,
        ...info,
      }));
    };

    // Listen for profile candidates
    const handleProfileCandidates = (candidates: ProfileCandidate[]) => {
      logger.info('👥 Profile candidates received:', candidates);
      setProfileCandidates(candidates);
      setConfirmationStep('confirm');
      setActiveTab('search'); // Stay on search tab for confirmation
    };

    // Set up event listeners
    if (window.api && window.api.on) {
      window.api.on('linkedin:progress', handleProgress);
      window.api.on('linkedin:debug', handleDebugInfo);
      window.api.on('linkedin:profileCandidates', handleProfileCandidates);
    }

    // Cleanup listeners when component unmounts or sidebar closes
    return () => {
      if (window.api && window.api.removeAllListeners) {
        window.api.removeAllListeners('linkedin:progress');
        window.api.removeAllListeners('linkedin:debug');
        window.api.removeAllListeners('linkedin:profileCandidates');
      }
    };
  }, [open, enhancementInProgress]);

  // Update steps based on confirmation step
  useEffect(() => {
    setSteps((prev) =>
      prev.map((step) => {
        if (step.id === confirmationStep) {
          return { ...step, status: 'in-progress' };
        }

        const stepOrder = [
          'search',
          'confirm',
          'scrape',
          'analyze',
          'complete',
        ];
        const currentIndex = stepOrder.indexOf(confirmationStep);
        const stepIndex = stepOrder.indexOf(step.id);

        if (stepIndex < currentIndex) {
          return { ...step, status: 'completed' };
        }

        return { ...step, status: 'waiting' };
      })
    );
  }, [confirmationStep]);

  // LinkedIn People Search
  const performLinkedInSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;

    setSearchInProgress(true);
    setConfirmationStep('search');
    setScrapingProgress([]);
    setDebugInfo({});

    try {
      logger.info('🔍 Starting LinkedIn People Search with:', {
        searchQuery,
        browserVisible: true,
      });

      // Add initial progress
      setScrapingProgress([
        {
          step: 'search',
          message: 'Starting LinkedIn People Search with visible browser...',
          progress: 10,
          timestamp: Date.now(),
        },
      ]);

      // Use the enhanced LinkedIn scraper with manual selection
      const result = await window.api.invoke(
        'linkedin:searchWithManualSelection',
        {
          query: searchQuery,
          options: {
            debug: true,
            visible: true, // Always visible
            autoSelectProfile: false, // Force manual selection
            confidenceThreshold: 0.9, // High threshold to force manual selection
          },
        }
      );

      logger.info('📊 LinkedIn search result:', result);

      if (
        result &&
        result.success &&
        result.candidates &&
        result.candidates.length > 0
      ) {
        setProfileCandidates(result.candidates);
        setConfirmationStep('confirm');

        setScrapingProgress((prev) => [
          ...prev,
          {
            step: 'search_complete',
            message: `Found ${result.candidates.length} profile candidates`,
            progress: 50,
            timestamp: Date.now(),
          },
        ]);
      } else {
        throw new Error(result?.message || 'No LinkedIn profiles found');
      }
    } catch (error) {
      logger.error('❌ LinkedIn search error:', { error });
      setScrapingProgress((prev) => [
        ...prev,
        {
          step: 'error',
          message: `Search error: ${error instanceof Error ? error.message : String(error)}`,
          progress: 0,
          timestamp: Date.now(),
        },
      ]);

      setDebugInfo((prev) => ({
        ...prev,
        errors: [
          ...(prev.errors || []),
          error instanceof Error ? error.message : String(error),
        ],
      }));
    } finally {
      setSearchInProgress(false);
    }
  }, [searchQuery]);

  // Confirm profile selection and scrape
  const confirmProfileSelection = useCallback(
    async (profile: ProfileCandidate) => {
      setSelectedProfile(profile);
      setConfirmationStep('scraping');
      setEnhancementInProgress(true);

      try {
        logger.info('✅ Profile confirmed, starting scraping:', profile);

        setScrapingProgress((prev) => [
          ...prev,
          {
            step: 'scraping',
            message: `Scraping profile: ${profile.name}`,
            progress: 60,
            timestamp: Date.now(),
          },
        ]);

        // Send selection back to main process
        await window.api.invoke('linkedin:profileSelected', profile);

        // The actual scraping will be handled by the main process
        // and results will come through the progress events
      } catch (error) {
        logger.error('❌ Profile confirmation error:', { error });
        setScrapingProgress((prev) => [
          ...prev,
          {
            step: 'error',
            message: `Confirmation error: ${error instanceof Error ? error.message : String(error)}`,
            progress: 0,
            timestamp: Date.now(),
          },
        ]);
        setEnhancementInProgress(false);
      }
    },
    []
  );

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

    const changedFields = enhancementResults.map((result) => result.field);
    const newAccepted: Record<string, boolean> = {};

    changedFields.forEach((field) => {
      if (!acceptedFields[field] && !rejectedFields[field]) {
        newAccepted[field] = true;
      }
    });

    setAcceptedFields((prev) => ({ ...prev, ...newAccepted }));

    const merged = { ...contact };
    enhancementResults.forEach((result) => {
      if (acceptedFields[result.field] || newAccepted[result.field]) {
        (merged as any)[result.field] = result.newValue;
      }
    });

    onAccept(merged);
  };

  // Debug utility functions
  const exportDebugInfo = () => {
    const debugData = {
      scrapingProgress,
      debugInfo,
      contact: {
        id: contact.id,
        name: `${contact.first_name} ${contact.last_name}`,
        company: contact.company,
      },
      timestamp: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(debugData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linkedin-debug-${contact.id}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copyDebugInfo = async () => {
    const debugData = {
      scrapingProgress,
      debugInfo,
      timestamp: new Date().toISOString(),
    };

    try {
      await navigator.clipboard.writeText(JSON.stringify(debugData, null, 2));
      logger.info('Debug info copied to clipboard');
    } catch (error) {
      logger.error('Failed to copy debug info:', { error });
    }
  };

  const clearLinkedInCredentials = async () => {
    try {
      await window.api.invoke('linkedin:clearCredentials');
      logger.info('LinkedIn credentials cleared');
    } catch (error) {
      logger.error('Failed to clear LinkedIn credentials:', { error });
    }
  };

  const handleManualLogin = async () => {
    try {
      await window.api.invoke('linkedin:manual-login');
    } catch (error) {
      logger.error('Manual login failed:', { error });
    }
  };

  const handleTestBrowserVisibility = async () => {
    try {
      const isVisible = await window.api.invoke(
        'linkedin:test-browser-visibility'
      );

      setScrapingProgress((prev) => [
        ...prev,
        {
          step: 'test',
          message: `Browser visibility test: ${isVisible ? 'VISIBLE' : 'NOT VISIBLE'}`,
          progress: isVisible ? 100 : 0,
          detail: isVisible
            ? 'Browser window is properly visible'
            : 'Browser window may be hidden or minimized',
          timestamp: Date.now(),
        },
      ]);

      setDebugInfo((prev) => ({
        ...prev,
        browserVisibilityTest: {
          result: isVisible,
          timestamp: Date.now(),
          message: isVisible
            ? 'Browser is visible and accessible'
            : 'Browser visibility issue detected',
        },
      }));

      logger.info(`Browser visibility test result: ${isVisible}`);
    } catch (error) {
      logger.error('Browser visibility test failed:', { error });

      setScrapingProgress((prev) => [
        ...prev,
        {
          step: 'test_error',
          message: `Browser test failed: ${error instanceof Error ? error.message : String(error)}`,
          progress: 0,
          timestamp: Date.now(),
        },
      ]);
    }
  };

  const handleManualReset = () => {
    setEnhancementInProgress(false);
    setSearchInProgress(false);
    setConfirmationStep('search');
    setProfileCandidates([]);
    setSelectedProfile(null);
    setScrapingProgress([]);
    setDebugInfo({});

    setScrapingProgress((prev) => [
      ...prev,
      {
        step: 'reset',
        message: 'Enhancement process manually reset by user',
        progress: 0,
        timestamp: Date.now(),
      },
    ]);
  };

  if (!open) return null;

  const contactName =
    `${contact.first_name || ''} ${contact.last_name || ''}`.trim() ||
    'Contact';

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`Enhance ${contactName}`}
      className="enhancement-sidebar enhanced"
      defaultWidth={600} // Wider for better candidate display
      persistKey="enhancedEnhancementSidebarWidth"
    >
      {/* Tab Navigation */}
      <div className="enhancement-sidebar__tabs">
        <button
          className={`enhancement-sidebar__tab${activeTab === 'search' ? ' active' : ''} ${activeTab === 'search' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}
          onClick={() => setActiveTab('search')}
        >
          <Search className="w-4 h-4 mr-1" />
          LinkedIn Search
          {profileCandidates.length > 0 && (
            <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
              {profileCandidates.length}
            </span>
          )}
        </button>
        <button
          className={`enhancement-sidebar__tab${activeTab === 'browser' ? ' active' : ''} ${activeTab === 'browser' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}
          onClick={() => setActiveTab('browser')}
        >
          <Globe className="w-4 h-4 mr-1" />
          Browser
        </button>
        <button
          className={`enhancement-sidebar__tab${activeTab === 'suggested' ? ' active' : ''} ${activeTab === 'suggested' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}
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
          className={`enhancement-sidebar__tab${activeTab === 'relationships' ? ' active' : ''} ${activeTab === 'relationships' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}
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
          className={`enhancement-sidebar__tab${activeTab === 'raw' ? ' active' : ''} ${activeTab === 'raw' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}
          onClick={() => setActiveTab('raw')}
        >
          AI Output
        </button>
      </div>

      <div className="enhancement-sidebar__content">
        {/* LinkedIn Search Tab */}
        {activeTab === 'search' && (
          <div className="linkedin-search-panel">
            {/* Browser Status Banner */}
            <div className="browser-status-banner mb-4 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
              <div className="flex items-center gap-3">
                <Globe className="w-5 h-5 text-blue-600" />
                <div className="flex-1">
                  <h4 className="font-medium text-blue-900 dark:text-blue-100">
                    Browser Always Visible
                  </h4>
                  <p className="text-sm text-blue-700 dark:text-blue-300">
                    The scraping browser will open visibly so you can see the
                    LinkedIn search process in real-time.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-medium">
                    VISIBLE
                  </span>
                  <Monitor className="w-4 h-4 text-blue-600" />
                </div>
              </div>
            </div>

            {/* Progress Steps */}
            <EnhancementProgress
              steps={steps}
              currentStep={confirmationStep}
              progress={searchInProgress || enhancementInProgress ? 50 : 0}
            />

            {/* Search Input */}
            {confirmationStep === 'search' && (
              <div className="search-section mb-4">
                <h4 className="font-medium mb-2 flex items-center gap-2">
                  <Search className="w-4 h-4" />
                  Search LinkedIn Profiles by Name
                </h4>
                <div className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Enter first and last name"
                    className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-blue-400 focus:border-blue-300 dark:focus:border-blue-500"
                    disabled={searchInProgress}
                  />
                  <Button
                    onClick={performLinkedInSearch}
                    disabled={searchInProgress || !searchQuery.trim()}
                    className="px-4 py-2"
                  >
                    {searchInProgress ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Searching...
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4 mr-2" />
                        Search LinkedIn
                      </>
                    )}
                  </Button>
                </div>

                {/* Enhanced description with browser visibility emphasis */}
                <div className="bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
                    <div className="text-sm text-gray-700 dark:text-gray-300">
                      <p className="font-medium mb-1">
                        What happens when you search:
                      </p>
                      <ul className="space-y-1 text-xs">
                        <li>
                          • A browser window will open visibly on your screen
                        </li>
                        <li>
                          • You&apos;ll see the LinkedIn search happening in
                          real-time
                        </li>
                        <li>
                          • Multiple profile candidates will be found and
                          displayed
                        </li>
                        <li>
                          • You&apos;ll choose the correct profile to scrape
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Live Progress Log */}
            {(searchInProgress ||
              enhancementInProgress ||
              scrapingProgress.length > 0) && (
              <div className="progress-section mb-4">
                <h4 className="font-medium mb-2 flex items-center gap-2">
                  <Monitor className="w-4 h-4" />
                  Live Progress
                </h4>
                <div
                  ref={progressLogRef}
                  className="progress-log h-32 overflow-y-auto p-3 bg-black text-green-400 font-mono text-xs rounded border"
                >
                  {scrapingProgress.length === 0 ? (
                    <div className="text-gray-500">
                      Ready to start LinkedIn search...
                    </div>
                  ) : (
                    scrapingProgress.map((progress, index) => (
                      <div key={index} className="mb-1">
                        <span className="text-gray-400">
                          [{new Date(progress.timestamp).toLocaleTimeString()}]
                        </span>
                        <span className="text-blue-400 ml-2">
                          {progress.step}:
                        </span>
                        <span className="ml-2">{progress.message}</span>
                        {progress.detail && (
                          <span className="text-yellow-400 ml-2">
                            ({progress.detail})
                          </span>
                        )}
                        <span className="text-purple-400 ml-2">
                          [{progress.progress}%]
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Profile Candidates */}
            {confirmationStep === 'confirm' && profileCandidates.length > 0 && (
              <div className="candidates-section">
                <h4 className="font-medium mb-3 flex items-center gap-2">
                  <User className="w-4 h-4" />
                  Select the Correct Profile:
                </h4>
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {profileCandidates.map((candidate, index) => (
                    <div
                      key={index}
                      className="candidate-card p-3 border border-gray-200 rounded-lg hover:border-blue-300 cursor-pointer transition-colors group"
                      onClick={() => confirmProfileSelection(candidate)}
                    >
                      <div className="flex items-start gap-3">
                        {candidate.profileImageUrl && (
                          <img
                            src={candidate.profileImageUrl}
                            alt={candidate.name}
                            className="w-12 h-12 rounded-full object-cover"
                          />
                        )}
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h5 className="font-medium text-gray-900">
                              {candidate.name}
                            </h5>
                            <span className="text-xs bg-blue-100 text-blue-600 px-2 py-1 rounded">
                              {Math.round(candidate.confidenceScore * 100)}%
                              match
                            </span>
                          </div>
                          {candidate.headline && (
                            <p className="text-sm text-gray-600 mt-1">
                              {candidate.headline}
                            </p>
                          )}
                          {candidate.company && (
                            <p className="text-sm text-gray-500">
                              {candidate.company}
                            </p>
                          )}
                          {candidate.location && (
                            <p className="text-xs text-gray-400">
                              {candidate.location}
                            </p>
                          )}
                          <p className="text-xs text-blue-600 mt-1">
                            {candidate.matchReason}
                          </p>
                        </div>
                        <CheckCircle className="w-5 h-5 text-green-500 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Confirmation help text */}
                <div className="mt-3 p-2 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded">
                  <p className="text-sm text-yellow-800 dark:text-yellow-200">
                    💡 Click on the profile that matches your contact to start
                    scraping their data.
                  </p>
                </div>
              </div>
            )}

            {/* Selected Profile Confirmation */}
            {confirmationStep === 'scraping' && selectedProfile && (
              <div className="selected-profile-section">
                <h4 className="font-medium mb-3 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Scraping Profile Data...
                </h4>
                <div className="selected-profile p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <div className="flex items-center gap-3">
                    {selectedProfile.profileImageUrl && (
                      <img
                        src={selectedProfile.profileImageUrl}
                        alt={selectedProfile.name}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    )}
                    <div>
                      <h5 className="font-medium text-blue-900">
                        {selectedProfile.name}
                      </h5>
                      {selectedProfile.headline && (
                        <p className="text-sm text-blue-700">
                          {selectedProfile.headline}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Browser activity indicator */}
                <div className="mt-3 p-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded">
                  <p className="text-sm text-green-800 dark:text-green-200 flex items-center gap-2">
                    <Globe className="w-4 h-4" />
                    Watch the browser window to see the profile being scraped in
                    real-time.
                  </p>
                </div>
              </div>
            )}

            {/* Manual Reset Option */}
            {(searchInProgress || enhancementInProgress) && (
              <div className="mt-4">
                <Button
                  onClick={handleManualReset}
                  variant="outline"
                  size="sm"
                  className="w-full text-red-600 border-red-300 hover:bg-red-50"
                >
                  <XCircle className="mr-2 h-4 w-4" />
                  Reset Search (If Stuck)
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Browser Tab */}
        {activeTab === 'browser' && (
          <div className="browser-panel">
            {/* Browser Status */}
            <div className="browser-status mb-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
              <div className="flex items-center gap-3">
                <Globe className="w-5 h-5 text-green-600" />
                <div className="flex-1">
                  <h4 className="font-medium text-green-900 dark:text-green-100">
                    Browser Always Visible
                  </h4>
                  <p className="text-sm text-green-700 dark:text-green-300">
                    The LinkedIn scraping browser is configured to always be
                    visible during operations.
                  </p>
                </div>
                <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded font-medium">
                  ACTIVE
                </span>
              </div>
            </div>

            {/* Browser Controls */}
            <div className="browser-controls mb-4 p-3 bg-gray-50 dark:bg-gray-800 rounded">
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-medium">Browser Controls</h4>
                <div className="flex gap-2">
                  <span className="text-sm bg-green-100 text-green-700 px-2 py-1 rounded">
                    Browser Always Visible
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <Button
                  onClick={handleManualLogin}
                  disabled={enhancementInProgress}
                  size="sm"
                  className="w-full"
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Manual Login to LinkedIn
                </Button>

                <Button
                  onClick={copyDebugInfo}
                  disabled={scrapingProgress.length === 0}
                  size="sm"
                  className="w-full"
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Copy Debug Logs
                </Button>

                <Button
                  onClick={exportDebugInfo}
                  disabled={scrapingProgress.length === 0}
                  size="sm"
                  className="w-full"
                >
                  <Download className="mr-2 h-4 w-4" />
                  Export Debug Data
                </Button>

                <Button
                  onClick={handleTestBrowserVisibility}
                  size="sm"
                  className="w-full"
                >
                  <Monitor className="mr-2 h-4 w-4" />
                  Test Browser Visibility
                </Button>

                {(searchInProgress || enhancementInProgress) && (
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

            {/* Current URL */}
            {debugInfo.url && (
              <div className="browser-section mb-4">
                <h4 className="font-medium mb-2 flex items-center gap-2">
                  <ExternalLink className="w-4 h-4" />
                  Current URL
                </h4>
                <div className="p-2 bg-gray-100 dark:bg-gray-700 rounded text-sm font-mono break-all">
                  {debugInfo.url}
                </div>
              </div>
            )}

            {/* Screenshot */}
            {debugInfo.screenshot && (
              <div className="browser-section mb-4">
                <h4 className="font-medium mb-2 flex items-center gap-2">
                  <Monitor className="w-4 h-4" />
                  Current Screenshot
                </h4>
                <div className="border rounded overflow-hidden">
                  <img
                    src={debugInfo.screenshot}
                    alt="Browser screenshot"
                    className="w-full h-auto max-h-64 object-contain bg-gray-100"
                  />
                </div>
              </div>
            )}

            {/* Progress Log */}
            <div className="browser-section mb-4">
              <h4 className="font-medium mb-2 flex items-center gap-2">
                <Monitor className="w-4 h-4" />
                Scraping Progress
              </h4>
              <div
                ref={progressLogRef}
                className="progress-log h-40 overflow-y-auto p-2 bg-black text-green-400 font-mono text-xs rounded"
              >
                {scrapingProgress.length === 0 ? (
                  <div className="text-gray-500">
                    No progress data yet. Start a LinkedIn search to see live
                    progress...
                  </div>
                ) : (
                  scrapingProgress.map((progress, index) => (
                    <div key={index} className="mb-1">
                      <span className="text-gray-400">
                        [{new Date(progress.timestamp).toLocaleTimeString()}]
                      </span>
                      <span className="text-blue-400 ml-2">
                        {progress.step}:
                      </span>
                      <span className="ml-2">{progress.message}</span>
                      {progress.detail && (
                        <span className="text-yellow-400 ml-2">
                          ({progress.detail})
                        </span>
                      )}
                      <span className="text-purple-400 ml-2">
                        [{progress.progress}%]
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Network Requests */}
            {debugInfo.networkRequests &&
              debugInfo.networkRequests.length > 0 && (
                <div className="browser-section mb-4">
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <Globe className="w-4 h-4" />
                    Recent Network Requests
                  </h4>
                  <div className="max-h-32 overflow-y-auto">
                    {debugInfo.networkRequests
                      .slice(-10)
                      .map((request, index) => (
                        <div
                          key={index}
                          className="text-xs p-1 border-b border-gray-200 dark:border-gray-600 font-mono break-all"
                        >
                          {request}
                        </div>
                      ))}
                  </div>
                </div>
              )}

            {/* Errors */}
            {debugInfo.errors && debugInfo.errors.length > 0 && (
              <div className="browser-section mb-4">
                <h4 className="font-medium mb-2 text-red-600 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  Errors
                </h4>
                <div className="max-h-32 overflow-y-auto">
                  {debugInfo.errors.map((error, index) => (
                    <div
                      key={index}
                      className="text-xs p-2 bg-red-50 dark:bg-red-900 text-red-800 dark:text-red-200 rounded mb-1"
                    >
                      {error}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Credentials Management */}
            <div className="credentials-section p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
              <h4 className="font-medium mb-2 text-yellow-800 dark:text-yellow-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                Credentials Management
              </h4>
              <p className="text-sm text-yellow-700 dark:text-yellow-300 mb-3">
                If you&apos;re getting credential errors, you may need to reset
                your LinkedIn credentials.
              </p>
              <Button
                onClick={clearLinkedInCredentials}
                variant="outline"
                size="sm"
                className="w-full text-red-600 border-red-300 hover:bg-red-50"
              >
                <XCircle className="mr-2 h-4 w-4" />
                Clear LinkedIn Credentials
              </Button>
            </div>
          </div>
        )}

        {/* Suggested Updates Tab */}
        {activeTab === 'suggested' && !loading && !enhancementInProgress && (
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
                            className="accept-btn bg-blue-600 hover:bg-blue-700 text-white"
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
                <p className="text-sm text-gray-600 mt-2">
                  Use the LinkedIn Search tab to find and scrape profile data.
                </p>
              </div>
            )}
          </>
        )}

        {/* Relationships Tab */}
        {activeTab === 'relationships' &&
          !loading &&
          !enhancementInProgress && (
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
      </div>

      {/* Action Buttons */}
      <div className="enhancement-sidebar__actions">
        {!loading &&
          !enhancementInProgress &&
          enhancementResults.length > 0 && (
            <>
              <button className="btn-primary" onClick={handleAcceptAll}>
                Accept All Changes
              </button>
              <button className="btn-secondary" onClick={onReject}>
                Reject All
              </button>
            </>
          )}
      </div>
    </SidePanel>
  );
};

export default EnhancedEnhancementSidebar;
