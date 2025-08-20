// src/renderer/components/LinkedInDebugInterface.tsx
import React, { useState, useCallback, useEffect } from 'react';
import {
  Camera,
  Play,
  Download,
  Users,
  CheckCircle,
  AlertCircle,
  Eye,
} from 'lucide-react';
import { logger } from '../../utils/logger';

interface ProfileCandidate {
  profileUrl: string;
  name: string;
  headline?: string;
  company?: string;
  location?: string;
  profileImageUrl?: string;
  confidenceScore: number;
  matchReason: string;
}

interface ScrapingProgress {
  step: string;
  message: string;
  progress: number;
  detail?: string;
  timestamp: number;
}

interface DebugSession {
  sessionId: string;
  active: boolean;
  query: string;
  screenshots: string[];
  networkLogs: string[];
}

export const LinkedInDebugInterface: React.FC = () => {
  const [query, setQuery] = useState('');
  const [isScrapingActive, setIsScrapingActive] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [manualSelection, setManualSelection] = useState(false);
  const [progress, setProgress] = useState<ScrapingProgress | null>(null);
  const [profileCandidates, setProfileCandidates] = useState<
    ProfileCandidate[]
  >([]);
  const [selectedProfile, setSelectedProfile] =
    useState<ProfileCandidate | null>(null);
  const [debugSession, setDebugSession] = useState<DebugSession | null>(null);
  const [scrapingResults, setScrapingResults] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Listen for profile candidate selection events from main process
  useEffect(() => {
    const handleProfileCandidates = (
      _: any,
      candidates: ProfileCandidate[]
    ) => {
      setProfileCandidates(candidates);
    };

    // Setup IPC listeners
    window.api?.ipcRenderer.on(
      'linkedin:profileCandidates',
      handleProfileCandidates
    );

    return () => {
      window.api?.ipcRenderer.removeAllListeners('linkedin:profileCandidates');
    };
  }, []);

  // Start enhanced scraping with debug capabilities
  const startEnhancedScraping = useCallback(async () => {
    if (!query.trim()) {
      setError('Please enter a search query');
      return;
    }

    setIsScrapingActive(true);
    setError(null);
    setProgress(null);
    setScrapingResults(null);
    setProfileCandidates([]);
    setSelectedProfile(null);

    try {
      const options = {
        debug: debugMode,
        visible: debugMode,
        autoSelectProfile: !manualSelection,
        confidenceThreshold: manualSelection ? 0.9 : 0.7,
        maxCandidates: 5,
      };

      // Start debug session if in debug mode
      if (debugMode) {
        const sessionResult = await window.api?.ipcRenderer.invoke(
          'linkedin:startDebugSession',
          {
            query,
            options,
          }
        );

        if (sessionResult?.success) {
          setDebugSession({
            sessionId: sessionResult.sessionId,
            active: true,
            query,
            screenshots: [],
            networkLogs: [],
          });
        }
      }

      // Start enhanced scraping
      const result = await window.api?.ipcRenderer.invoke(
        'linkedin:scrapeProfileEnhanced',
        {
          query,
          options,
        }
      );

      if (result?.success) {
        setScrapingResults(result.data);
        setSelectedProfile(result.data?.debugInfo?.selectedProfile || null);

        setProgress({
          step: 'complete',
          message: 'Scraping completed successfully',
          progress: 100,
          timestamp: Date.now(),
        });
      } else {
        throw new Error(result?.message || 'Scraping failed');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(errorMessage);

      setProgress({
        step: 'error',
        message: `Error: ${errorMessage}`,
        progress: 0,
        timestamp: Date.now(),
      });
    } finally {
      setIsScrapingActive(false);
    }
  }, [query, debugMode, manualSelection]);

  // Handle manual profile selection
  const handleProfileSelection = useCallback(
    async (profile: ProfileCandidate) => {
      setSelectedProfile(profile);

      // Send selection back to main process
      await window.api?.ipcRenderer.invoke('linkedin:profileSelected', profile);

      // Clear candidates list
      setProfileCandidates([]);
    },
    []
  );

  // Capture debug screenshot
  const captureScreenshot = useCallback(async () => {
    if (!debugSession) return;

    try {
      const result = await window.api?.ipcRenderer.invoke(
        'linkedin:captureDebugScreenshot',
        {
          sessionId: debugSession.sessionId,
        }
      );

      if (result?.success) {
        setDebugSession((prev) =>
          prev
            ? {
                ...prev,
                screenshots: [...prev.screenshots, result.data],
              }
            : null
        );
      }
    } catch (err) {
      logger.error('Failed to capture screenshot:', { error: err });
    }
  }, [debugSession]);

  // End debug session
  const endDebugSession = useCallback(async () => {
    if (!debugSession) return;

    try {
      const result = await window.api?.ipcRenderer.invoke(
        'linkedin:endDebugSession',
        {
          sessionId: debugSession.sessionId,
        }
      );

      if (result?.success) {
        setDebugSession(null);
      }
    } catch (err) {
      logger.error('Failed to end debug session:', { error: err });
    }
  }, [debugSession]);

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-lg shadow-lg p-6">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          🔍 LinkedIn Scraping Debug Interface
        </h1>
        <p className="text-gray-600">
          Enhanced LinkedIn scraping with debug capabilities and manual profile
          selection
        </p>
      </div>

      {/* Configuration Panel */}
      <div className="bg-white rounded-lg shadow-lg p-6">
        <h2 className="text-xl font-semibold mb-4">Configuration</h2>

        <div className="space-y-4">
          {/* Search Query */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Search Query
            </label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter person's name or LinkedIn URL"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={isScrapingActive}
            />
          </div>

          {/* Options */}
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center">
              <input
                type="checkbox"
                checked={debugMode}
                onChange={(e) => setDebugMode(e.target.checked)}
                disabled={isScrapingActive}
                className="mr-2"
              />
              <Eye className="w-4 h-4 mr-1" />
              Debug Mode (Show Browser)
            </label>

            <label className="flex items-center">
              <input
                type="checkbox"
                checked={manualSelection}
                onChange={(e) => setManualSelection(e.target.checked)}
                disabled={isScrapingActive}
                className="mr-2"
              />
              <Users className="w-4 h-4 mr-1" />
              Manual Profile Selection
            </label>
          </div>

          {/* Start Button */}
          <button
            onClick={startEnhancedScraping}
            disabled={isScrapingActive || !query.trim()}
            className="flex items-center px-6 py-3 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Play className="w-4 h-4 mr-2" />
            {isScrapingActive ? 'Scraping...' : 'Start Enhanced Scraping'}
          </button>
        </div>
      </div>

      {/* Debug Session Controls */}
      {debugSession && (
        <div className="bg-gray-50 rounded-lg shadow-lg p-6">
          <h2 className="text-xl font-semibold mb-4">Debug Session Controls</h2>

          <div className="flex items-center space-x-4 mb-4">
            <div className="flex items-center">
              <div className="w-3 h-3 bg-green-400 rounded-full mr-2"></div>
              <span className="text-sm text-gray-600">
                Session: {debugSession.sessionId.slice(-8)}
              </span>
            </div>

            <div className="text-sm text-gray-600">
              Query: &quot;{debugSession.query}&quot;
            </div>
          </div>

          <div className="flex space-x-3">
            <button
              onClick={captureScreenshot}
              className="flex items-center px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
            >
              <Camera className="w-4 h-4 mr-2" />
              Screenshot
            </button>

            <button
              onClick={endDebugSession}
              className="flex items-center px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700"
            >
              <Download className="w-4 h-4 mr-2" />
              End Session
            </button>
          </div>

          {/* Screenshots */}
          {debugSession.screenshots.length > 0 && (
            <div className="mt-4">
              <h3 className="text-lg font-medium mb-2">
                Screenshots ({debugSession.screenshots.length})
              </h3>
              <div className="grid grid-cols-3 gap-4">
                {debugSession.screenshots.map((screenshot, index) => (
                  <img
                    key={index}
                    src={screenshot}
                    alt={`Screenshot ${index + 1}`}
                    className="w-full h-32 object-cover rounded-md border cursor-pointer hover:scale-105 transition-transform"
                    onClick={() => window.open(screenshot, '_blank')}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Progress Display */}
      {progress && (
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-xl font-semibold mb-4">Progress</h2>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">
                {progress.step.toUpperCase()}: {progress.message}
              </span>
              <span className="text-sm text-gray-500">
                {progress.progress}%
              </span>
            </div>

            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${progress.progress}%` }}
              ></div>
            </div>

            {progress.detail && (
              <p className="text-sm text-gray-600">{progress.detail}</p>
            )}
          </div>
        </div>
      )}

      {/* Manual Profile Selection */}
      {profileCandidates.length > 0 && (
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-xl font-semibold mb-4">
            Select Profile ({profileCandidates.length} candidates found)
          </h2>

          <div className="space-y-4">
            {profileCandidates.map((candidate, index) => (
              <div
                key={index}
                onClick={() => handleProfileSelection(candidate)}
                className="border border-gray-200 rounded-lg p-4 cursor-pointer hover:bg-blue-50 hover:border-blue-300 transition-colors"
              >
                <div className="flex items-center space-x-4">
                  {/* Profile Image */}
                  <div className="flex-shrink-0">
                    {candidate.profileImageUrl ? (
                      <img
                        src={candidate.profileImageUrl}
                        alt={candidate.name}
                        className="w-16 h-16 rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-gray-200 flex items-center justify-center">
                        <Users className="w-8 h-8 text-gray-400" />
                      </div>
                    )}
                  </div>

                  {/* Profile Info */}
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold text-gray-900">
                      {candidate.name}
                    </h3>
                    {candidate.headline && (
                      <p className="text-gray-600 text-sm mt-1">
                        {candidate.headline}
                      </p>
                    )}
                    {candidate.company && (
                      <p className="text-blue-600 text-sm mt-1">
                        🏢 {candidate.company}
                      </p>
                    )}
                    {candidate.location && (
                      <p className="text-gray-500 text-xs mt-1">
                        📍 {candidate.location}
                      </p>
                    )}

                    {/* Confidence and Match Reason */}
                    <div className="flex items-center space-x-3 mt-2">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-medium ${
                          candidate.confidenceScore > 0.8
                            ? 'bg-green-100 text-green-800'
                            : candidate.confidenceScore > 0.6
                              ? 'bg-yellow-100 text-yellow-800'
                              : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {Math.round(candidate.confidenceScore * 100)}% Match
                      </span>
                      <span className="text-xs text-gray-500">
                        {candidate.matchReason}
                      </span>
                    </div>
                  </div>

                  {/* Selection Indicator */}
                  <div className="flex-shrink-0">
                    <CheckCircle className="w-6 h-6 text-gray-300" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Results Display */}
      {scrapingResults && (
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h2 className="text-xl font-semibold mb-4">Scraping Results</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Profile Data */}
            <div>
              <h3 className="text-lg font-medium mb-3">Profile Information</h3>
              <div className="space-y-2 text-sm">
                <div>
                  <strong>Name:</strong> {scrapingResults.firstName}{' '}
                  {scrapingResults.lastName}
                </div>
                {scrapingResults.headline && (
                  <div>
                    <strong>Headline:</strong> {scrapingResults.headline}
                  </div>
                )}
                {scrapingResults.company?.name && (
                  <div>
                    <strong>Company:</strong> {scrapingResults.company.name}
                  </div>
                )}
                {scrapingResults.location?.name && (
                  <div>
                    <strong>Location:</strong> {scrapingResults.location.name}
                  </div>
                )}
                {scrapingResults.profileUrl && (
                  <div>
                    <strong>URL:</strong>
                    <a
                      href={scrapingResults.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline ml-1"
                    >
                      View Profile
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Debug Information */}
            {scrapingResults.debugInfo && (
              <div>
                <h3 className="text-lg font-medium mb-3">Debug Information</h3>
                <div className="text-sm space-y-2">
                  {scrapingResults.debugInfo.debugSession && (
                    <div>
                      <strong>Debug Session:</strong>{' '}
                      {scrapingResults.debugInfo.debugSession}
                    </div>
                  )}
                  {scrapingResults.debugInfo.profileCandidates && (
                    <div>
                      <strong>Candidates Found:</strong>{' '}
                      {scrapingResults.debugInfo.profileCandidates.length}
                    </div>
                  )}
                  {selectedProfile && (
                    <div>
                      <strong>Selected:</strong> {selectedProfile.name}
                      <span className="ml-2 text-green-600">
                        ({Math.round(selectedProfile.confidenceScore * 100)}%
                        confidence)
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Error Display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <div className="flex items-center">
            <AlertCircle className="w-5 h-5 text-red-400 mr-2" />
            <span className="text-red-800 font-medium">Error</span>
          </div>
          <p className="text-red-700 mt-2">{error}</p>
        </div>
      )}
    </div>
  );
};

export default LinkedInDebugInterface;
