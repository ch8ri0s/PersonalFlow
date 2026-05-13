// SPDX-License-Identifier: EUPL-1.2
/**
 * Activity Registry IPC Handlers using Factory Pattern
 * Story 15.1: Activity Registry & First Integration
 *
 * Provides IPC endpoints for workflow activity tracking:
 * - Get active activities
 * - Get recent activities
 * - Cancel activity
 * - Progress event forwarding via IPC
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ActivityHandlerServices } from './activity-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../windowManager';
import type {
  ActivityProgressEvent,
  WorkflowActivity,
} from '../../../services/kg/orchestration/ActivityRegistry.types';
import type { IScanCapablePlugin } from '../../../plugins/core/types';

/** Transform snake_case ActivityProgressEvent to camelCase for renderer */
function transformProgressEvent(
  event: ActivityProgressEvent
): Record<string, unknown> {
  return {
    activityId: event.activity_id,
    workflowType: event.workflow_type,
    status: event.status,
    title: event.title,
    notificationTier: event.notification_tier,
    currentStage: event.current_stage,
    totalStages: event.total_stages,
    completedStages: event.completed_stages,
    progressPercent: event.progress_percent,
    itemsTotal: event.items_total,
    itemsProcessed: event.items_processed,
    estimatedRemainingSeconds: event.estimated_remaining_seconds,
    errorMessage: event.error_message,
  };
}

/** Transform snake_case WorkflowActivity to camelCase for renderer */
function transformActivity(
  activity: WorkflowActivity
): Record<string, unknown> {
  return {
    id: activity.id,
    workflowType: activity.workflow_type,
    status: activity.status,
    title: activity.title,
    notificationTier: activity.notification_tier,
    currentStage: activity.current_stage,
    totalStages: activity.total_stages,
    completedStages: activity.completed_stages,
    progressPercent: activity.progress_percent,
    itemsTotal: activity.items_total,
    itemsProcessed: activity.items_processed,
    startedAt: activity.started_at,
    completedAt: activity.completed_at,
    estimatedRemainingSeconds: activity.estimated_remaining_seconds,
    errorMessage: activity.error_message,
    retryCount: activity.retry_count,
    context: activity.context,
    createdAt: activity.created_at,
    updatedAt: activity.updated_at,
  };
}

/** Wire ActivityRegistryService listener to forward progress via IPC */
function setupActivityProgressListener(
  services: ActivityHandlerServices
): void {
  const registry = services.activityRegistryService;
  if (!registry) return;

  registry.addListener((event: ActivityProgressEvent) => {
    const mainWindow = getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send(
      'activity:progress',
      transformProgressEvent(event)
    );
  });
}

/** Re-invoke a workflow by type after retry creates a new pending activity */
async function reinvokeWorkflow(
  workflowType: string,
  services: ActivityHandlerServices
): Promise<void> {
  switch (workflowType) {
    case 'gmail_scan': {
      // Gmail is managed by GmailPlugin — route through PluginRegistry
      const gmailResult = services.pluginRegistry?.getConnector('gmail');
      if (!gmailResult || !gmailResult.available) {
        throw new Error('Gmail plugin not available');
      }
      // Access scan service exposed via the plugin's IScanCapablePlugin getter
      const plugin = gmailResult.connector as IScanCapablePlugin;
      if (!plugin.scanService?.startScan) {
        throw new Error('Gmail scan not available via plugin');
      }
      await plugin.scanService.startScan();
      break;
    }
    case 'bulk_import':
      // Bulk import requires user-provided data — cannot be re-invoked automatically
      logger.warn('Bulk import retry requires user to re-submit import data');
      break;
    case 'deduplication':
      // Deduplication requires entity set — cannot be re-invoked without original parameters
      logger.warn('Deduplication retry requires user to re-trigger scan');
      break;
    case 'embedding_generation':
    case 'suggestion_pipeline':
    case 'contact_workflow':
      // Background/silent workflows — triggered by other events, not user-retryable
      logger.info(
        `Workflow type '${workflowType}' does not support direct re-invocation`
      );
      break;
    default:
      logger.warn(
        `No re-invocation handler for workflow type: ${workflowType}`
      );
      break;
  }
}

export function registerActivityHandlers(
  factory: IPCHandlerFactory,
  services: ActivityHandlerServices
): void {
  // Wire progress listener to IPC
  setupActivityProgressListener(services);

  // Get Active Activities
  factory.register({
    channel: 'activity:getActive',
    schema: schemas.activity.getActive,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const registry = services.activityRegistryService;
      if (!registry) {
        return {
          success: false,
          error: 'Activity registry service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const activities = registry.getActiveActivities().map(transformActivity);
      return { success: true, data: activities };
    },
  });

  // Get Recent Activities
  factory.register({
    channel: 'activity:getRecent',
    schema: schemas.activity.getRecent,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async (params) => {
      const registry = services.activityRegistryService;
      if (!registry) {
        return {
          success: false,
          error: 'Activity registry service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const activities = registry
        .getRecentActivities(params?.limit ?? 10)
        .map(transformActivity);
      return { success: true, data: activities };
    },
  });

  // Cancel Activity
  factory.register({
    channel: 'activity:cancel',
    schema: schemas.activity.cancel,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      const registry = services.activityRegistryService;
      if (!registry) {
        return {
          success: false,
          error: 'Activity registry service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const cancelled = registry.cancelActivity(params.activity_id);
      return { success: true, data: { cancelled } };
    },
  });

  // Retry Activity (Story 15.3)
  factory.register({
    channel: 'activity:retry',
    schema: schemas.activity.retry,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const registry = services.activityRegistryService;
      if (!registry) {
        return {
          success: false,
          error: 'Activity registry service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }
      const newActivity = registry.retryActivity(params.activity_id);
      if (!newActivity) {
        return {
          success: false,
          error: 'Activity not found or not in failed state',
        };
      }

      // Re-invoke the workflow in the background (fire-and-forget)
      reinvokeWorkflow(newActivity.workflow_type, services).catch((err) => {
        logger.error('Failed to re-invoke workflow on retry', {
          workflowType: newActivity.workflow_type,
          activityId: newActivity.id,
          error: err instanceof Error ? err.message : String(err),
        });
        registry.failActivity(
          newActivity.id,
          err instanceof Error ? err.message : 'Retry re-invocation failed'
        );
      });

      return { success: true, data: transformActivity(newActivity) };
    },
  });

  logger.info('Activity handlers registered with factory');
}
