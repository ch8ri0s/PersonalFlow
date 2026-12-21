// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle, XCircle } from 'lucide-react';
import { logger } from '../utils/logger';
import { gmailClient } from '../ipc/clients';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useUIStore } from '../stores/uiStore';

const SETTINGS_PATH = '/settings';

export const OAuthCallback: React.FC = () => {
  const [searchParams] = useSearchParams();
  // Every exit goes to Settings in Classic mode (Story 86.7): a stored Graph
  // mode would otherwise show the graph over the Settings route.
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>(
    'processing'
  );
  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    const toSettings = () => navigateClassic(SETTINGS_PATH);
    const handleCallback = async () => {
      try {
        // Extract OAuth parameters from URL
        const code = searchParams.get('code');
        const state = searchParams.get('state');
        const error = searchParams.get('error');

        // Check for OAuth error
        if (error) {
          logger.error('OAuth error:', { error });
          setStatus('error');
          setErrorMessage(`Authentication failed: ${error}`);
          setTimeout(toSettings, 3000);
          return;
        }

        // Validate required parameters
        if (!code || !state) {
          logger.error('Missing OAuth parameters', {
            code: !!code,
            state: !!state,
          });
          setStatus('error');
          setErrorMessage('Invalid OAuth callback - missing parameters');
          setTimeout(toSettings, 3000);
          return;
        }

        logger.info('Processing OAuth callback', {
          hasCode: !!code,
          hasState: !!state,
        });

        // Complete OAuth flow via IPC
        const result = await gmailClient.completeOAuth({
          code,
          state,
        });

        if (result.success) {
          logger.info('Gmail OAuth completed successfully');
          setStatus('success');
          setTimeout(toSettings, 2000);
        } else {
          logger.error('Gmail OAuth completion failed:', {
            error: result.error,
          });
          setStatus('error');
          setErrorMessage(result.error || 'Failed to complete authentication');
          setTimeout(toSettings, 3000);
        }
      } catch (err) {
        logger.error('OAuth callback error:', err as Record<string, any>);
        setStatus('error');
        setErrorMessage('An unexpected error occurred');
        setTimeout(toSettings, 3000);
      }
    };

    handleCallback();
  }, [searchParams, navigateClassic]);

  return (
    <div
      className="flex items-center justify-center min-h-screen bg-background"
      data-testid="page-oauth-callback"
    >
      <div className="max-w-md w-full p-8 text-center">
        {status === 'processing' && (
          <div data-testid="page-oauth-callback-processing">
            <LoadingSpinner
              size="xl"
              centered={false}
              className="mx-auto mb-4"
            />
            <h2 className="text-2xl font-semibold mb-2">Connecting to Gmail</h2>
            <p className="text-muted-foreground">
              Please wait while we complete the authentication...
            </p>
          </div>
        )}

        {status === 'success' && (
          <div data-testid="page-oauth-callback-success">
            <CheckCircle className="w-16 h-16 mx-auto mb-4 text-success-600" />
            <h2 className="text-2xl font-semibold mb-2">
              Successfully Connected!
            </h2>
            <p className="text-muted-foreground">
              Your Gmail account has been connected. Redirecting to settings...
            </p>
          </div>
        )}

        {status === 'error' && (
          <div data-testid="page-oauth-callback-error">
            <XCircle className="w-16 h-16 mx-auto mb-4 text-error-600" />
            <h2 className="text-2xl font-semibold mb-2">Connection Failed</h2>
            <p className="text-muted-foreground mb-4">{errorMessage}</p>
            <p className="text-sm text-muted-foreground">
              Redirecting to settings in a few seconds...
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default OAuthCallback;
