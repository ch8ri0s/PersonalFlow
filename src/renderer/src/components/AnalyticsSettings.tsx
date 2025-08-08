import React, { useState, useEffect } from 'react';
import { analytics } from '../utils/analytics';
import { logger } from '../utils/logger';

interface AnalyticsSettingsProps {
  onSettingsChange?: (enabled: boolean) => void;
}

export const AnalyticsSettings: React.FC<AnalyticsSettingsProps> = ({ onSettingsChange }) => {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ enabled: boolean; userId: string | null; sessionId: string }>({
    enabled: false,
    userId: null,
    sessionId: ''
  });

  useEffect(() => {
    loadStatus();
  }, []);

  const loadStatus = async () => {
    try {
      const currentStatus = await analytics.getStatus();
      setStatus(currentStatus);
      setEnabled(currentStatus.enabled);
    } catch (err) {
      logger.error('Failed to load analytics status:', { error: err });
    }
  };

  const handleToggle = async () => {
    setLoading(true);
    setError(null);

    try {
      if (enabled) {
        const result = await analytics.disable();
        if (result.success) {
          setEnabled(false);
          await loadStatus();
          onSettingsChange?.(false);
        } else {
          setError(result.error || 'Failed to disable analytics');
        }
      } else {
        const result = await analytics.enable();
        if (result.success) {
          setEnabled(true);
          await loadStatus();
          onSettingsChange?.(true);
        } else {
          setError(result.error || 'Failed to enable analytics');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="analytics-settings">
      <div className="flex items-center justify-between">
        <div className="flex-1">
          <h3 className="text-lg font-medium">Product Analytics</h3>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            We&apos;ll use this data to provide insights into your communication patterns and help optimize your outreach efforts.
          </p>
        </div>
        
        <div className="flex items-center">
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={handleToggle}
              disabled={loading}
              className="sr-only"
            />
            <div className={`w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer ${
              enabled ? 'bg-blue-600' : 'bg-gray-200'
            } ${loading ? 'opacity-50' : ''}`}>
              <div className={`w-5 h-5 bg-white rounded-full shadow transform transition-transform ${
                enabled ? 'translate-x-5' : 'translate-x-0'
              }`}></div>
            </div>
          </label>
        </div>
      </div>

      {error && (
        <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {enabled && (
        <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-md">
          <h4 className="text-sm font-medium text-blue-800 mb-2">Analytics Active</h4>
          <div className="text-xs text-blue-600 space-y-1">
            <p><strong>User ID:</strong> {status.userId ? `${status.userId.substring(0, 8)}...` : 'Anonymous'}</p>
            <p><strong>Session:</strong> {status.sessionId.substring(0, 8)}...</p>
          </div>
          <div className="mt-3 text-xs text-blue-700">
            <p><strong>What we collect:</strong></p>
            <ul className="list-disc list-inside ml-2 space-y-1">
              <li>Page views and navigation patterns</li>
              <li>Feature usage (which features you use)</li>
              <li>Error reports for debugging</li>
              <li>Performance metrics</li>
            </ul>
            <p className="mt-2"><strong>What we DON&apos;T collect:</strong></p>
            <ul className="list-disc list-inside ml-2 space-y-1">
              <li>Personal contact information</li>
              <li>Email content or calendar data</li>
              <li>API keys or passwords</li>
              <li>Any sensitive business data</li>
            </ul>
          </div>
        </div>
      )}

      {!enabled && (
        <div className="mt-4 p-4 bg-gray-50 border border-gray-200 rounded-md">
          <h4 className="text-sm font-medium text-gray-800 mb-2">Analytics Disabled</h4>
          <p className="text-xs text-gray-600">
            No usage data or error reports are being collected. Enable analytics to help us improve PersonalFlow 
            while keeping your personal data completely private.
          </p>
        </div>
      )}

      <div className="mt-4 text-xs text-gray-500">
        <p>
          Analytics data is processed using PostHog with strong privacy controls. 
          You can change this setting at any time.
        </p>
      </div>
    </div>
  );
};

export default AnalyticsSettings;