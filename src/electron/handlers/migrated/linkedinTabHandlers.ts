// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn Tab IPC Handlers (Story 44.1)
 *
 * Provides the `kg:linkedin-tab:*` channels that drive the embedded
 * LinkedIn `WebContentsView` from the renderer. Intentionally NOT part
 * of the LinkedIn plugin (Epic 35) — this is a user-facing browser
 * surface, not a data integration. See the story spec's Architecture
 * Decision section for rationale.
 */
import type { BrowserWindow, Rectangle } from 'electron';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { LinkedInTabBrowserService } from '../../services/linkedinTabBrowserService';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

/**
 * Renderer-bound event channel: notifies the renderer that a sign-in was
 * detected (so it can swap from the empty state to the connected state
 * and write the `linkedin_session_connected_at` setting).
 */
const SIGN_IN_DETECTED_EVENT = 'linkedin-tab:sign-in-detected';

/**
 * Register `kg:linkedin-tab:*` handlers. The service is owned by the
 * caller; this function only wires IPC channels and forwards events.
 */
export function registerLinkedInTabHandlers(
  factory: IPCHandlerFactory,
  service: LinkedInTabBrowserService,
  mainWindow: BrowserWindow
): void {
  // Forward sign-in detections from the service to the renderer.
  service.on('sign-in-detected', ({ url }) => {
    if (mainWindow.isDestroyed()) {
      return;
    }
    try {
      mainWindow.webContents.send(SIGN_IN_DETECTED_EVENT, { url });
    } catch (error) {
      logger.warn('linkedin-tab: failed to forward sign-in event', {
        error: (error as Error).message,
      });
    }
  });

  // ===== kg:linkedin-tab:attach =====
  factory.register<
    { contactId: string; bounds: Rectangle },
    { isSignedIn: boolean; currentUrl: string | null }
  >({
    channel: 'kg:linkedin-tab:attach',
    schema: schemas.linkedInTab.attach,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async (params) => {
      try {
        await service.attach(mainWindow, params.bounds);
        const isSignedIn = await service.isSignedIn();
        const currentUrl = service.getCurrentUrl();

        // If already signed in on attach, notify the renderer so the
        // empty state is bypassed (AC3 / AC6).
        if (isSignedIn && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send(SIGN_IN_DETECTED_EVENT, {
              url: currentUrl ?? '',
            });
          } catch (error) {
            // Non-fatal — renderer will reconcile via the status check.
            logger.debug('linkedin-tab: attach-time sign-in dispatch failed', {
              error: (error as Error).message,
            });
          }
        }

        return { success: true, data: { isSignedIn, currentUrl } };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to attach';
        logger.error('kg:linkedin-tab:attach failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:detach =====
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:detach',
    schema: schemas.linkedInTab.detach,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async () => {
      try {
        service.detach();
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to detach';
        logger.error('kg:linkedin-tab:detach failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:destroy =====
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:destroy',
    schema: schemas.linkedInTab.destroy,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async () => {
      try {
        service.destroy();
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to destroy';
        logger.error('kg:linkedin-tab:destroy failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:status =====
  factory.register<
    Record<string, never>,
    { isSignedIn: boolean; currentUrl: string | null }
  >({
    channel: 'kg:linkedin-tab:status',
    schema: schemas.linkedInTab.status,
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
    handler: async () => {
      try {
        const isSignedIn = await service.isSignedIn();
        const currentUrl = service.getCurrentUrl();
        return { success: true, data: { isSignedIn, currentUrl } };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to read status';
        logger.error('kg:linkedin-tab:status failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:sign-out =====
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:sign-out',
    schema: schemas.linkedInTab.signOut,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async () => {
      try {
        await service.signOut();
        // Per story spec: removal of `linkedin_session_connected_at`
        // is the renderer's responsibility (loose coupling — keeps
        // settings writes flowing through the existing
        // `kg:settings:set` channel rather than reaching into another
        // service from here).
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to sign out';
        logger.error('kg:linkedin-tab:sign-out failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:resize =====
  factory.register<{ bounds: Rectangle }, null>({
    channel: 'kg:linkedin-tab:resize',
    schema: schemas.linkedInTab.resize,
    rateLimit: { maxRequests: 240, windowMs: 60_000 },
    handler: async (params) => {
      try {
        service.setBounds(params.bounds);
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to resize';
        logger.error('kg:linkedin-tab:resize failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  logger.info('LinkedIn tab handlers registered with factory pattern');
}
