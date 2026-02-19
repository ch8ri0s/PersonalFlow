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
import type { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { getMainWindow } from '../../windowManager';
import type { ActivityProgressEvent, WorkflowActivity } from '../../../services/kg/orchestration/ActivityRegistry.types';

/** Transform snake_case ActivityProgressEvent to camelCase for renderer */
function transformProgressEvent(event: ActivityProgressEvent): Record<string, unknown> {
  return {
    activityId: event.activity_id,
    workflowType: event.workflow_type,
    status: event.status,
    title: event.title,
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
function transformActivity(activity: WorkflowActivity): Record<string, unknown> {
  return {
    id: activity.id,
    workflowType: activity.workflow_type,
    status: activity.status,
    title: activity.title,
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
function setupActivityProgressListener(services: Services): void {
  const registry = services.activityRegistryService;
  if (!registry) return;

  registry.addListener((event: ActivityProgressEvent) => {
    const mainWindow = getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send('activity:progress', transformProgressEvent(event));
  });
}

export function registerActivityHandlers(
  factory: IPCHandlerFactory,
  services: Services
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
        throw new Error('Activity registry service not available');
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
        throw new Error('Activity registry service not available');
      }
      const activities = registry.getRecentActivities(params?.limit ?? 10).map(transformActivity);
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
        throw new Error('Activity registry service not available');
      }
      const cancelled = registry.cancelActivity(params.activity_id);
      return { success: true, data: { cancelled } };
    },
  });

  logger.info('Activity handlers registered with factory');
}
