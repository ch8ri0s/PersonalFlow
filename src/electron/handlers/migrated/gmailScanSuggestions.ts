/**
 * Gmail scan handlers and suggestion creation logic, extracted from gmailHandlers.ts
 * to keep the main handler registration function within the max-lines lint limit.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../windowManager';
import type { ScanProgress } from '../../../services/kg/integrations/GmailScanService.types';

const DEFAULT_SCAN_STATUS = {
  status: 'idle' as const,
  total_emails: 0,
  scanned_emails: 0,
  discovered_contacts: 0,
};

/** Create contact suggestions from the most recent Gmail scan results. */
async function createSuggestionsFromScan(
  gmailScanService: NonNullable<Services['gmailScanService']>,
  suggestionRepo: NonNullable<Services['suggestionRepository']>
): Promise<any> {
  const contactsResult = gmailScanService.getDiscoveredContacts();
  if (!contactsResult.success || !contactsResult.data) {
    return { success: false, error: 'No discovered contacts available' };
  }

  const contacts = contactsResult.data;
  let created = 0;
  let skippedDuplicates = 0;
  const BATCH_SIZE = 50;
  const CONFIDENCE_NORMALIZATION_FACTOR = 10;

  const existingPending = new Set<string>();
  try {
    const pending = await suggestionRepo.findWithOptions({
      status: 'pending',
      suggestionType: 'contact',
      sourceContext: 'gmail_scan',
      limit: 10000,
    });
    for (const s of pending) {
      const email = (s.payload as any)?.email;
      if (email && typeof email === 'string') {
        existingPending.add(email.toLowerCase());
      }
    }
  } catch {
    // Non-fatal: proceed without dedup guard
  }

  for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
    const batch = contacts.slice(i, i + BATCH_SIZE)
      .filter((c) => {
        if (existingPending.has(c.email.toLowerCase())) {
          skippedDuplicates++;
          return false;
        }
        return true;
      });
    if (batch.length === 0) continue;
    const results = await Promise.allSettled(
      batch.map((contact) =>
        suggestionRepo.create({
          suggestionType: 'contact',
          payload: {
            email: contact.email,
            name: contact.name || null,
            first_seen_at: contact.first_seen_at,
            last_seen_at: contact.last_seen_at,
            occurrence_count: contact.occurrence_count,
          },
          confidence: Math.min(contact.occurrence_count / CONFIDENCE_NORMALIZATION_FACTOR, 1.0),
          sourceContext: 'gmail_scan',
        })
      )
    );

    for (let j = 0; j < results.length; j++) {
      if (results[j].status === 'fulfilled') {
        created++;
      } else {
        const rejected = results[j] as { status: 'rejected'; reason: unknown };
        const errorMessage = rejected.reason instanceof Error
          ? rejected.reason.message
          : String(rejected.reason);
        logger.debug('Failed to create suggestion for contact:', {
          email: batch[j].email,
          error: errorMessage,
        });
      }
    }
  }

  logger.info(`Created ${created} contact suggestions from Gmail scan`, { skippedDuplicates });

  return {
    success: true,
    data: {
      total_discovered: contacts.length,
      suggestions_created: created,
      duplicates_skipped: skippedDuplicates,
    },
  };
}

/** Register Gmail scan-related IPC handlers (extracted from registerGmailHandlers). */
export function registerGmailScanHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register({
    channel: 'gmail:scan:start',
    schema: schemas.gmail.scanStart,
    rateLimit: { maxRequests: 2, windowMs: 60000 },
    handler: async (params) => {
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }

      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        gmailScanService.onProgress((progress) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('gmail:scan:progress', progress);
          }
        });
      }

      return await gmailScanService.startScan({
        incremental: params.incremental,
        max_emails: params.max_emails,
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
      const gmailScanService = services.gmailScanService;
      if (!gmailScanService) {
        return { success: false, error: 'Gmail scan service not available' };
      }

      if (gmailScanService.setDuplicateDetectionDeps) {
        gmailScanService.setDuplicateDetectionDeps({
          suggestionRepository: services.suggestionRepository ?? undefined,
          dbService: services.db ?? undefined,
        });
      }

      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        gmailScanService.onProgress((progress: ScanProgress) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('gmail:scan:progress', progress);
          }
        });
      }

      return await gmailScanService.startScan({
        incremental: true,
        max_emails: params.max_emails,
      });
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
}
