/**
 * Unit tests for Activity IPC Handlers
 * Story 15.1: Activity Registry & First Integration
 * Story 15.3: Activity Retry
 *
 * Covers all 4 channels:
 *   - activity:getActive
 *   - activity:getRecent
 *   - activity:cancel
 *   - activity:retry (including reinvokeWorkflow branches)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerActivityHandlers } from '../../../../src/electron/handlers/migrated/activityHandlers';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../../src/types/serviceManager';
import type {
  WorkflowActivity,
  ActivityProgressEvent,
} from '../../../../src/services/kg/orchestration/ActivityRegistry.types';
import { logger } from '../../../../src/utils/logger';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';
import {
  CONSENT_REQUIRED_CODE,
  ConsentGatedError,
} from '../../../../src/services/kg/privacy/consentInterlock';

// Mock logger before any imports that use it
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock windowManager — needed by setupActivityProgressListener
const mockWebContentsSend = vi.fn();
const mockIsDestroyed = vi.fn().mockReturnValue(false);
const mockMainWindow = {
  isDestroyed: mockIsDestroyed,
  webContents: { send: mockWebContentsSend },
};
const mockGetMainWindow = vi.fn().mockReturnValue(mockMainWindow);

vi.mock('../../../../src/electron/windowManager', () => ({
  getMainWindow: () => mockGetMainWindow(),
}));

// ---------------------------------------------------------------------------
// Helpers — build typed mocks
// ---------------------------------------------------------------------------

function buildActivity(
  overrides: Partial<WorkflowActivity> = {}
): WorkflowActivity {
  return {
    id: 'act-1',
    workflow_type: 'gmail_scan',
    status: 'running',
    title: 'Gmail Scan',
    notification_tier: 'toast',
    current_stage: 'Fetching emails',
    total_stages: 3,
    completed_stages: 1,
    progress_percent: 33,
    items_total: 100,
    items_processed: 33,
    started_at: '2026-01-01T10:00:00Z',
    completed_at: null,
    estimated_remaining_seconds: 60,
    error_message: null,
    retry_count: 0,
    context: null,
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-01T10:00:30Z',
    ...overrides,
  };
}

function buildProgressEvent(
  overrides: Partial<ActivityProgressEvent> = {}
): ActivityProgressEvent {
  return {
    activity_id: 'act-1',
    workflow_type: 'gmail_scan',
    status: 'running',
    title: 'Gmail Scan',
    notification_tier: 'toast',
    current_stage: 'Fetching emails',
    total_stages: 3,
    completed_stages: 1,
    progress_percent: 33,
    items_total: 100,
    items_processed: 33,
    estimated_remaining_seconds: 60,
    error_message: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

describe('activityHandlers', () => {
  let mockFactory: IPCHandlerFactory;
  let mockServices: Services;
  let mockRegistry: any;
  let mockGmailScanService: any;
  let mockPluginRegistry: any;
  let registeredHandlers: Map<string, any>;
  let capturedProgressListener: ((event: ActivityProgressEvent) => void) | null;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedProgressListener = null;
    registeredHandlers = new Map();

    mockFactory = {
      register: vi.fn().mockImplementation((config) => {
        registeredHandlers.set(config.channel, {
          ...config,
          handler: bindServiceRequirement(config),
        });
      }),
    } as any;

    mockRegistry = {
      addListener: vi.fn().mockImplementation((fn: any) => {
        capturedProgressListener = fn;
      }),
      getActiveActivities: vi.fn().mockReturnValue([]),
      getRecentActivities: vi.fn().mockReturnValue([]),
      cancelActivity: vi.fn().mockReturnValue(true),
      retryActivity: vi.fn().mockReturnValue(null),
      failActivity: vi.fn(),
    };

    mockGmailScanService = {
      startScan: vi.fn().mockResolvedValue(undefined),
    };

    // Gmail is now accessed via PluginRegistry (Story 34.2 / ADR-011 refactor)
    mockPluginRegistry = {
      getPlugin: vi.fn().mockReturnValue({
        status: 'loaded',
        plugin: { scanService: mockGmailScanService },
      }),
    };

    mockMainWindow.isDestroyed.mockReturnValue(false);
    mockGetMainWindow.mockReturnValue(mockMainWindow);

    mockServices = {
      activityRegistryService: mockRegistry,
      pluginRegistry: mockPluginRegistry,
    } as any;

    registerActivityHandlers(mockFactory, mockServices);
  });

  // -------------------------------------------------------------------------
  // Handler registration
  // -------------------------------------------------------------------------

  describe('handler registration', () => {
    it('should register all 4 activity handlers', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(4);
      expect(registeredHandlers.has('activity:getActive')).toBe(true);
      expect(registeredHandlers.has('activity:getRecent')).toBe(true);
      expect(registeredHandlers.has('activity:cancel')).toBe(true);
      expect(registeredHandlers.has('activity:retry')).toBe(true);
    });

    it('should register activity:getActive with correct rate limit', () => {
      const config = registeredHandlers.get('activity:getActive');
      expect(config.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });
    });

    it('should register activity:getRecent with correct rate limit', () => {
      const config = registeredHandlers.get('activity:getRecent');
      expect(config.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });
    });

    it('should register activity:cancel with correct rate limit', () => {
      const config = registeredHandlers.get('activity:cancel');
      expect(config.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
    });

    it('should register activity:retry with strict rate limit', () => {
      const config = registeredHandlers.get('activity:retry');
      expect(config.rateLimit).toEqual({ maxRequests: 10, windowMs: 60000 });
    });

    it('should register all handlers with a Zod schema', () => {
      for (const channel of [
        'activity:getActive',
        'activity:getRecent',
        'activity:cancel',
        'activity:retry',
      ]) {
        const config = registeredHandlers.get(channel);
        expect(config.schema, `${channel} schema`).toBeDefined();
      }
    });

    it('should wire the progress listener during registration', () => {
      expect(mockRegistry.addListener).toHaveBeenCalledTimes(1);
      expect(capturedProgressListener).toBeTypeOf('function');
    });

    it('should skip listener setup when activityRegistryService is absent', () => {
      registeredHandlers.clear();
      const servicesWithoutRegistry = {
        pluginRegistry: mockPluginRegistry,
      } as any;
      registerActivityHandlers(mockFactory, servicesWithoutRegistry);
      // addListener should not have been called again (still 1 from beforeEach)
      expect(mockRegistry.addListener).toHaveBeenCalledTimes(1);
    });
  });

  // -------------------------------------------------------------------------
  // Progress listener / IPC forwarding
  // -------------------------------------------------------------------------

  describe('activity progress listener', () => {
    it('should forward a progress event to renderer via webContents.send', () => {
      const event = buildProgressEvent();
      capturedProgressListener!(event);

      expect(mockWebContentsSend).toHaveBeenCalledWith('activity:progress', {
        activityId: 'act-1',
        workflowType: 'gmail_scan',
        status: 'running',
        title: 'Gmail Scan',
        notificationTier: 'toast',
        currentStage: 'Fetching emails',
        totalStages: 3,
        completedStages: 1,
        progressPercent: 33,
        itemsTotal: 100,
        itemsProcessed: 33,
        estimatedRemainingSeconds: 60,
        errorMessage: null,
        errorCode: null,
      });
    });

    // DW-280 — the failure code reaches the renderer on the live event.
    it('should forward error_code as errorCode', () => {
      const event = buildProgressEvent({
        status: 'failed',
        error_message: 'Consent for Gmail is missing or has been withdrawn',
        error_code: 'CONSENT_REQUIRED',
      });
      capturedProgressListener!(event);

      const sent = mockWebContentsSend.mock.calls[0][1] as Record<
        string,
        unknown
      >;
      expect(sent.errorCode).toBe('CONSENT_REQUIRED');
    });

    it('should transform snake_case event fields to camelCase', () => {
      const event = buildProgressEvent({
        activity_id: 'act-42',
        workflow_type: 'deduplication',
        status: 'completed',
        notification_tier: 'persistent',
        current_stage: null,
        estimated_remaining_seconds: null,
        error_message: 'Something went wrong',
      });
      capturedProgressListener!(event);

      const sent = mockWebContentsSend.mock.calls[0][1] as Record<
        string,
        unknown
      >;
      expect(sent.activityId).toBe('act-42');
      expect(sent.workflowType).toBe('deduplication');
      expect(sent.status).toBe('completed');
      expect(sent.notificationTier).toBe('persistent');
      expect(sent.currentStage).toBeNull();
      expect(sent.estimatedRemainingSeconds).toBeNull();
      expect(sent.errorMessage).toBe('Something went wrong');
    });

    it('should not send when main window is null', () => {
      mockGetMainWindow.mockReturnValue(null);
      capturedProgressListener!(buildProgressEvent());
      expect(mockWebContentsSend).not.toHaveBeenCalled();
    });

    it('should not send when main window has been destroyed', () => {
      mockIsDestroyed.mockReturnValue(true);
      capturedProgressListener!(buildProgressEvent());
      expect(mockWebContentsSend).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // activity:getActive
  // -------------------------------------------------------------------------

  describe('activity:getActive', () => {
    it('should return empty array when no active activities', async () => {
      const handler = registeredHandlers.get('activity:getActive');
      mockRegistry.getActiveActivities.mockReturnValue([]);

      const result = await handler.handler(undefined);

      expect(result).toEqual({ success: true, data: [] });
    });

    it('should return transformed camelCase activities', async () => {
      const handler = registeredHandlers.get('activity:getActive');
      const activity = buildActivity();
      mockRegistry.getActiveActivities.mockReturnValue([activity]);

      const result = await handler.handler(undefined);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toEqual({
        id: 'act-1',
        workflowType: 'gmail_scan',
        status: 'running',
        title: 'Gmail Scan',
        notificationTier: 'toast',
        currentStage: 'Fetching emails',
        totalStages: 3,
        completedStages: 1,
        progressPercent: 33,
        itemsTotal: 100,
        itemsProcessed: 33,
        startedAt: '2026-01-01T10:00:00Z',
        completedAt: null,
        estimatedRemainingSeconds: 60,
        errorMessage: null,
        retryCount: 0,
        context: null,
        createdAt: '2026-01-01T10:00:00Z',
        updatedAt: '2026-01-01T10:00:30Z',
      });
    });

    it('should return multiple active activities', async () => {
      const handler = registeredHandlers.get('activity:getActive');
      mockRegistry.getActiveActivities.mockReturnValue([
        buildActivity({ id: 'act-1' }),
        buildActivity({ id: 'act-2', workflow_type: 'deduplication' }),
      ]);

      const result = await handler.handler(undefined);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[1].workflowType).toBe('deduplication');
    });

    it('should return SERVICE_UNAVAILABLE when activityRegistryService is not available', async () => {
      registeredHandlers.clear();
      registerActivityHandlers(mockFactory, {
        pluginRegistry: mockPluginRegistry,
      } as any);
      const handler = registeredHandlers.get('activity:getActive');

      const result = await handler.handler(undefined);
      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  // -------------------------------------------------------------------------
  // activity:getRecent
  // -------------------------------------------------------------------------

  describe('activity:getRecent', () => {
    it('should default to limit 10 when no params provided', async () => {
      const handler = registeredHandlers.get('activity:getRecent');
      mockRegistry.getRecentActivities.mockReturnValue([]);

      await handler.handler(undefined);

      expect(mockRegistry.getRecentActivities).toHaveBeenCalledWith(10);
    });

    it('should use provided limit', async () => {
      const handler = registeredHandlers.get('activity:getRecent');
      mockRegistry.getRecentActivities.mockReturnValue([]);

      await handler.handler({ limit: 25 });

      expect(mockRegistry.getRecentActivities).toHaveBeenCalledWith(25);
    });

    it('should default to limit 10 when limit is not in params', async () => {
      const handler = registeredHandlers.get('activity:getRecent');
      mockRegistry.getRecentActivities.mockReturnValue([]);

      await handler.handler({});

      expect(mockRegistry.getRecentActivities).toHaveBeenCalledWith(10);
    });

    it('should return transformed recent activities', async () => {
      const handler = registeredHandlers.get('activity:getRecent');
      const completed = buildActivity({
        id: 'act-done',
        status: 'completed',
        completed_at: '2026-01-01T10:05:00Z',
        progress_percent: 100,
      });
      mockRegistry.getRecentActivities.mockReturnValue([completed]);

      const result = await handler.handler({ limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data[0].id).toBe('act-done');
      expect(result.data[0].status).toBe('completed');
      expect(result.data[0].completedAt).toBe('2026-01-01T10:05:00Z');
      expect(result.data[0].progressPercent).toBe(100);
    });

    it('should return empty array when no recent activities', async () => {
      const handler = registeredHandlers.get('activity:getRecent');
      mockRegistry.getRecentActivities.mockReturnValue([]);

      const result = await handler.handler({ limit: 10 });

      expect(result).toEqual({ success: true, data: [] });
    });

    it('should return SERVICE_UNAVAILABLE when activityRegistryService is not available', async () => {
      registeredHandlers.clear();
      registerActivityHandlers(mockFactory, {} as any);
      const handler = registeredHandlers.get('activity:getRecent');

      const result = await handler.handler({});
      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  // -------------------------------------------------------------------------
  // activity:cancel
  // -------------------------------------------------------------------------

  describe('activity:cancel', () => {
    it('should return cancelled: true when cancel succeeds', async () => {
      const handler = registeredHandlers.get('activity:cancel');
      mockRegistry.cancelActivity.mockReturnValue(true);

      const result = await handler.handler({ activity_id: 'act-1' });

      expect(result).toEqual({ success: true, data: { cancelled: true } });
      expect(mockRegistry.cancelActivity).toHaveBeenCalledWith('act-1');
    });

    it('should return cancelled: false when activity could not be cancelled', async () => {
      const handler = registeredHandlers.get('activity:cancel');
      mockRegistry.cancelActivity.mockReturnValue(false);

      const result = await handler.handler({ activity_id: 'act-unknown' });

      expect(result).toEqual({ success: true, data: { cancelled: false } });
    });

    it('should pass the correct activity_id to the registry', async () => {
      const handler = registeredHandlers.get('activity:cancel');
      mockRegistry.cancelActivity.mockReturnValue(true);

      await handler.handler({ activity_id: 'specific-id-xyz' });

      expect(mockRegistry.cancelActivity).toHaveBeenCalledWith(
        'specific-id-xyz'
      );
    });

    it('should return SERVICE_UNAVAILABLE when activityRegistryService is not available', async () => {
      registeredHandlers.clear();
      registerActivityHandlers(mockFactory, {} as any);
      const handler = registeredHandlers.get('activity:cancel');

      const result = await handler.handler({ activity_id: 'act-1' });
      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  // -------------------------------------------------------------------------
  // activity:retry
  // -------------------------------------------------------------------------

  describe('activity:retry', () => {
    it('should return failure response when activity is not found or not failed', async () => {
      const handler = registeredHandlers.get('activity:retry');
      mockRegistry.retryActivity.mockReturnValue(null);

      const result = await handler.handler({ activity_id: 'act-missing' });

      expect(result).toEqual({
        success: false,
        error: 'Activity not found or not in failed state',
      });
    });

    it('should return transformed new activity on successful retry', async () => {
      const handler = registeredHandlers.get('activity:retry');
      const newActivity = buildActivity({
        id: 'act-2',
        status: 'pending',
        retry_count: 1,
      });
      mockRegistry.retryActivity.mockReturnValue(newActivity);

      const result = await handler.handler({ activity_id: 'act-1' });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('act-2');
      expect(result.data.retryCount).toBe(1);
      expect(result.data.status).toBe('pending');
    });

    it('should call retryActivity with the correct activity_id', async () => {
      const handler = registeredHandlers.get('activity:retry');
      mockRegistry.retryActivity.mockReturnValue(
        buildActivity({ id: 'act-new' })
      );

      await handler.handler({ activity_id: 'act-original' });

      expect(mockRegistry.retryActivity).toHaveBeenCalledWith('act-original');
    });

    it('should return SERVICE_UNAVAILABLE when activityRegistryService is not available', async () => {
      registeredHandlers.clear();
      registerActivityHandlers(mockFactory, {} as any);
      const handler = registeredHandlers.get('activity:retry');

      const result = await handler.handler({ activity_id: 'act-1' });
      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    // -----------------------------------------------------------------------
    // reinvokeWorkflow branches
    // -----------------------------------------------------------------------

    describe('reinvokeWorkflow — gmail_scan', () => {
      it('should call gmailScanService.startScan for gmail_scan via plugin registry', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({ workflow_type: 'gmail_scan' });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        // Allow the fire-and-forget promise to settle
        await vi.runAllTimersAsync().catch(() => {});
        await new Promise((r) => setTimeout(r, 0));

        expect(mockPluginRegistry.getPlugin).toHaveBeenCalledWith('gmail');
        expect(mockGmailScanService.startScan).toHaveBeenCalledTimes(1);
      });

      it('should call failActivity when gmailScanService.startScan rejects', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({
          id: 'act-new',
          workflow_type: 'gmail_scan',
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);
        mockGmailScanService.startScan.mockRejectedValue(
          new Error('Network error')
        );

        await handler.handler({ activity_id: 'act-1' });
        // Let the fire-and-forget .catch() run
        await new Promise((r) => setTimeout(r, 0));

        expect(mockRegistry.failActivity).toHaveBeenCalledWith(
          'act-new',
          'Network error',
          undefined
        );
      });

      // DW-280 — a retried scan stopped by consent keeps its code.
      it('passes the consent code to failActivity when the retry is refused', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({
          id: 'act-new',
          workflow_type: 'gmail_scan',
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);
        mockGmailScanService.startScan.mockRejectedValue(
          new ConsentGatedError(CONSENT_REQUIRED_CODE, 'Consent required')
        );

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(mockRegistry.failActivity).toHaveBeenCalledWith(
          'act-new',
          'Consent required',
          CONSENT_REQUIRED_CODE
        );
      });

      it('should handle non-Error rejection from gmailScanService', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({
          id: 'act-new',
          workflow_type: 'gmail_scan',
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);
        mockGmailScanService.startScan.mockRejectedValue('raw string error');

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(mockRegistry.failActivity).toHaveBeenCalledWith(
          'act-new',
          'Retry re-invocation failed',
          undefined
        );
      });

      it('should fail when plugin registry is missing for gmail_scan', async () => {
        registeredHandlers.clear();
        const servicesWithoutPluginRegistry = {
          activityRegistryService: mockRegistry,
        } as any;
        registerActivityHandlers(mockFactory, servicesWithoutPluginRegistry);
        const handler = registeredHandlers.get('activity:retry');

        const newActivity = buildActivity({
          id: 'act-new',
          workflow_type: 'gmail_scan',
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(mockRegistry.failActivity).toHaveBeenCalledWith(
          'act-new',
          'Gmail plugin not available',
          undefined
        );
      });

      it('should fail when gmail plugin is not available in registry', async () => {
        mockPluginRegistry.getPlugin.mockReturnValue({
          status: 'error',
          reason: 'disabled',
        });
        const handler = registeredHandlers.get('activity:retry');

        const newActivity = buildActivity({
          id: 'act-new',
          workflow_type: 'gmail_scan',
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(mockRegistry.failActivity).toHaveBeenCalledWith(
          'act-new',
          'Gmail plugin not available',
          undefined
        );
      });

      it('should fail when gmail plugin has no scanService', async () => {
        mockPluginRegistry.getPlugin.mockReturnValue({
          status: 'loaded',
          plugin: { scanService: null },
        });
        const handler = registeredHandlers.get('activity:retry');

        const newActivity = buildActivity({
          id: 'act-new',
          workflow_type: 'gmail_scan',
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(mockRegistry.failActivity).toHaveBeenCalledWith(
          'act-new',
          'Gmail scan not available via plugin',
          undefined
        );
      });
    });

    describe('reinvokeWorkflow — non-reinvocable types', () => {
      it('should log a warning for bulk_import (requires user re-submit)', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({ workflow_type: 'bulk_import' });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining(
            'Bulk import retry requires user to re-submit import data'
          )
        );
        expect(mockRegistry.failActivity).not.toHaveBeenCalled();
      });

      it('should log a warning for deduplication (requires user re-trigger)', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({ workflow_type: 'deduplication' });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining(
            'Deduplication retry requires user to re-trigger scan'
          )
        );
        expect(mockRegistry.failActivity).not.toHaveBeenCalled();
      });

      it.each([
        'embedding_generation',
        'suggestion_pipeline',
        'contact_workflow',
      ] as const)(
        'should log info for background workflow type "%s"',
        async (workflowType) => {
          const handler = registeredHandlers.get('activity:retry');
          const newActivity = buildActivity({ workflow_type: workflowType });
          mockRegistry.retryActivity.mockReturnValue(newActivity);

          await handler.handler({ activity_id: 'act-1' });
          await new Promise((r) => setTimeout(r, 0));

          expect(logger.info).toHaveBeenCalledWith(
            expect.stringContaining('does not support direct re-invocation')
          );
          expect(mockRegistry.failActivity).not.toHaveBeenCalled();
        }
      );

      it('should log a warning for unknown workflow types', async () => {
        const handler = registeredHandlers.get('activity:retry');
        const newActivity = buildActivity({
          workflow_type: 'unknown_type' as any,
        });
        mockRegistry.retryActivity.mockReturnValue(newActivity);

        await handler.handler({ activity_id: 'act-1' });
        await new Promise((r) => setTimeout(r, 0));

        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining(
            'No re-invocation handler for workflow type: unknown_type'
          )
        );
        expect(mockRegistry.failActivity).not.toHaveBeenCalled();
      });
    });
  });

  // -------------------------------------------------------------------------
  // transformActivity — field coverage
  // -------------------------------------------------------------------------

  describe('transformActivity field mapping', () => {
    it('should map all WorkflowActivity fields to camelCase', async () => {
      const handler = registeredHandlers.get('activity:getActive');
      const activity = buildActivity({
        id: 'full-act',
        workflow_type: 'mac_contact_sync',
        status: 'failed',
        title: 'Mac Sync',
        notification_tier: 'silent',
        current_stage: 'Stage A',
        total_stages: 5,
        completed_stages: 2,
        progress_percent: 40,
        items_total: 200,
        items_processed: 80,
        started_at: '2026-01-02T08:00:00Z',
        completed_at: '2026-01-02T08:30:00Z',
        estimated_remaining_seconds: null,
        error_message: 'Sync failed',
        retry_count: 2,
        context: { sourceId: 'abc' },
        created_at: '2026-01-02T07:55:00Z',
        updated_at: '2026-01-02T08:30:00Z',
      });
      mockRegistry.getActiveActivities.mockReturnValue([activity]);

      const result = await handler.handler(undefined);
      const data = result.data[0];

      expect(data.id).toBe('full-act');
      expect(data.workflowType).toBe('mac_contact_sync');
      expect(data.status).toBe('failed');
      expect(data.title).toBe('Mac Sync');
      expect(data.notificationTier).toBe('silent');
      expect(data.currentStage).toBe('Stage A');
      expect(data.totalStages).toBe(5);
      expect(data.completedStages).toBe(2);
      expect(data.progressPercent).toBe(40);
      expect(data.itemsTotal).toBe(200);
      expect(data.itemsProcessed).toBe(80);
      expect(data.startedAt).toBe('2026-01-02T08:00:00Z');
      expect(data.completedAt).toBe('2026-01-02T08:30:00Z');
      expect(data.estimatedRemainingSeconds).toBeNull();
      expect(data.errorMessage).toBe('Sync failed');
      expect(data.retryCount).toBe(2);
      expect(data.context).toEqual({ sourceId: 'abc' });
      expect(data.createdAt).toBe('2026-01-02T07:55:00Z');
      expect(data.updatedAt).toBe('2026-01-02T08:30:00Z');
    });

    it('should not expose any snake_case keys in the transformed output', async () => {
      const handler = registeredHandlers.get('activity:getActive');
      mockRegistry.getActiveActivities.mockReturnValue([buildActivity()]);

      const result = await handler.handler(undefined);
      const keys = Object.keys(result.data[0]);

      const snakeCaseKeys = keys.filter((k) => k.includes('_'));
      expect(snakeCaseKeys).toHaveLength(0);
    });
  });
});
