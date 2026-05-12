// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail scan handlers and suggestion creation logic, extracted from gmailHandlers.ts
 * to keep the main handler registration function within the max-lines lint limit.
 *
 * Story 5.7: Enhanced with smart scoring, name parsing, and contact classification.
 */
import { IPCHandlerFactory } from '../../../electron/handlers/ipcHandlerFactory';
import type { GmailHandlerServices } from './handler-services.types';
import { schemas } from '../../../electron/validation/schemas';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../../electron/windowManager';
import type { ScanProgress } from '../services/GmailScanService.types';
import {
  ContactSuggestionPipeline,
  type SuggestionCreationResult,
} from '../../../services/kg/integrations/ContactSuggestionPipeline';

const DEFAULT_SCAN_STATUS = {
  status: 'idle' as const,
  total_emails: 0,
  scanned_emails: 0,
  discovered_contacts: 0,
  duplicates_skipped: 0,
  started_at: '',
};

// Singleton pipeline instance
const pipeline = new ContactSuggestionPipeline();

/** Create contact suggestions from the most recent Gmail scan results. */
export async function createSuggestionsFromScan(
  gmailScanService: NonNullable<GmailHandlerServices['gmailScanService']>,
  suggestionRepo: NonNullable<GmailHandlerServices['suggestionRepository']>
): Promise<SuggestionCreationResult> {
  const contactsResult = gmailScanService.getDiscoveredContacts();
  logger.info('createSuggestionsFromScan', {
    success: contactsResult.success,
    count: contactsResult.data?.length ?? 0,
  });
  if (!contactsResult.success || !contactsResult.data) {
    return { success: false, error: 'No discovered contacts available' };
  }

  return pipeline.processDiscoveredContacts(
    contactsResult.data,
    suggestionRepo,
    'gmail_scan'
  );
}

/**
 * Set up the progress callback for a scan, including auto-suggestion creation on completion.
 * Uses a guard flag to prevent duplicate suggestion creation if the completed event
 * is somehow emitted more than once for the same scan.
 */
function setupScanProgressListener(
  gmailScanService: NonNullable<GmailHandlerServices['gmailScanService']>,
  services: GmailHandlerServices
): void {
  const mainWindow = getMainWindow();
  if (!mainWindow || mainWindow.isDestroyed()) return;

  let suggestions_created_for_scan = false;

  gmailScanService.onProgress((progress: ScanProgress) => {
    if (mainWindow.isDestroyed()) return;

    mainWindow.webContents.send('gmail:scan:progress', progress);

    // Auto-create suggestions when scan completes (with guard against duplicates)
    if (
      progress.status === 'completed' &&
      services.suggestionRepository &&
      !suggestions_created_for_scan
    ) {
      suggestions_created_for_scan = true;
      createSuggestionsFromScan(gmailScanService, services.suggestionRepository)
        .then((result) => {
          if (result.success && result.data && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send(
              'gmail:scan:suggestionsCreated',
              result.data
            );
            // Send updated progress with suggestion stats
            mainWindow.webContents.send('gmail:scan:progress', {
              ...progress,
              suggestions_created: result.data.suggestions_created,
              noise_filtered: result.data.noise_filtered,
            });
          }
        })
        .catch((err) => logger.warn('Auto-create suggestions failed:', err));
    }
  });
}

/** Register Gmail scan-related IPC handlers (extracted from registerGmailHandlers). */
export function registerGmailScanHandlers(
  factory: IPCHandlerFactory,
  services: GmailHandlerServices
): string[] {
  // Story 15.3: Wire activity registry into suggestion pipeline
  if (services.activityRegistryService) {
    pipeline.setActivityRegistry(services.activityRegistryService);
  }
  factory.register({
    channel: 'gmail:scan:start',
    schema: schemas.gmail.scanStart,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }

      setupScanProgressListener(gmailScanService, services);

      return await gmailScanService.startScan({
        incremental: params.incremental,
        max_emails: params.max_emails,
        since: params.since,
        max_unique_senders: params.max_unique_senders,
      });
    },
  });

  factory.register({
    channel: 'gmail:scan:progress',
    schema: schemas.gmail.scanProgress,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }
      return gmailScanService.getProgress();
    },
  });

  factory.register({
    channel: 'gmail:scan:cancel',
    schema: schemas.gmail.scanCancel,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }
      return gmailScanService.cancelScan();
    },
  });

  factory.register({
    channel: 'gmail:scan:status',
    schema: schemas.gmail.scanStatus,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: true, data: DEFAULT_SCAN_STATUS };
      }
      return gmailScanService.getProgress();
    },
  });

  factory.register({
    channel: 'gmail:scan:createSuggestions',
    schema: schemas.gmail.scanCreateSuggestions,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;
      const suggestionRepo = services.suggestionRepository;
      if (!gmailScanService || !suggestionRepo) {
        return { success: false, error: 'Required services not available' };
      }
      return createSuggestionsFromScan(gmailScanService, suggestionRepo);
    },
  });

  factory.register({
    channel: 'gmail:refresh',
    schema: schemas.gmail.refresh,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      logger.info('gmail:refresh handler called', {
        force: params.force,
        max_emails: params.max_emails,
      });

      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        logger.warn('gmail:refresh: gmailScanService is null');
        return { success: false, error: 'Gmail scan service not available' };
      }

      if (gmailScanService.setDuplicateDetectionDeps) {
        gmailScanService.setDuplicateDetectionDeps({
          suggestionRepository: services.suggestionRepository ?? undefined,
          dbService: services.db ?? undefined,
        });
      }

      setupScanProgressListener(gmailScanService, services);

      const result = await gmailScanService.startScan({
        incremental: !params.force,
        max_emails: params.max_emails ?? (params.force ? 500 : undefined),
      });

      logger.info('gmail:refresh startScan result', {
        success: result.success,
        error: result.error,
      });

      return result;
    },
  });

  factory.register({
    channel: 'gmail:scan:last-timestamp',
    schema: schemas.gmail.scanLastTimestamp,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async () => {
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: true, data: { last_scan_at: null } };
      }
      const timestamp = await gmailScanService.getLastScanTimestamp();
      return { success: true, data: { last_scan_at: timestamp } };
    },
  });

  return [
    'gmail:scan:start',
    'gmail:scan:progress',
    'gmail:scan:cancel',
    'gmail:scan:status',
    'gmail:scan:createSuggestions',
    'gmail:refresh',
    'gmail:scan:last-timestamp',
  ];
}
