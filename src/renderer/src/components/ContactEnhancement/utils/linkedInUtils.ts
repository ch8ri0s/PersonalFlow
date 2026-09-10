// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../../utils/logger';
import { linkedinClient } from '../../../ipc/clients';

export async function clearLinkedInCredentials() {
  try {
    await linkedinClient.clearCredentials();
    logger.info('LinkedIn credentials cleared');
  } catch (error) {
    logger.error('Failed to clear LinkedIn credentials:', { error });
  }
}

export async function handleManualLogin() {
  try {
    await linkedinClient['manual-login']();
  } catch (error) {
    logger.error('Manual login failed:', { error });
  }
}

export async function testBrowserVisibility(
  onProgress: (progress: any) => void,
  onDebugInfo: (info: any) => void
) {
  try {
    // Handler returns a raw boolean, which the typed client would wrap
    // as INVALID_RESPONSE. Keep invoke until that channel is ServiceResult.
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): linkedin:test-browser-visibility is not a ServiceResult
    const isVisible = await window.kg.invoke(
      'linkedin:test-browser-visibility'
    );

    onProgress({
      step: 'test',
      message: `Browser visibility test: ${isVisible ? 'VISIBLE' : 'NOT VISIBLE'}`,
      progress: isVisible ? 100 : 0,
      detail: isVisible
        ? 'Browser window is properly visible'
        : 'Browser window may be hidden or minimized',
      timestamp: Date.now(),
    });

    onDebugInfo({
      browserVisibilityTest: {
        result: isVisible,
        timestamp: Date.now(),
        message: isVisible
          ? 'Browser is visible and accessible'
          : 'Browser visibility issue detected',
      },
    });

    logger.info(`Browser visibility test result: ${isVisible}`);
  } catch (error) {
    logger.error('Browser visibility test failed:', { error });

    onProgress({
      step: 'test_error',
      message: `Browser test failed: ${error instanceof Error ? error.message : String(error)}`,
      progress: 0,
      timestamp: Date.now(),
    });
  }
}

export function exportDebugInfo(
  scrapingProgress: any[],
  debugInfo: any,
  contactId: string
) {
  const debugData = {
    scrapingProgress,
    debugInfo,
    timestamp: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(debugData, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `linkedin-debug-${contactId}-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function copyDebugInfo(scrapingProgress: any[], debugInfo: any) {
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
}
