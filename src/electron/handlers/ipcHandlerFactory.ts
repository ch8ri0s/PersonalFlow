// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Handler Factory for PersonalFlow CRM
 * Centralizes IPC handling with validation, rate limiting, and error handling
 * Eliminates code duplication across handlers
 */

import { ipcMain, app, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { z } from 'zod';
import { createRequestContext } from '../../utils/requestContext';
import { UserSessionManager } from '../../utils/userSessionManager';
import {
  bindServiceRequirement,
  type Requirements,
  type RequiringHandler,
} from './serviceRequirement';

export {
  allServices,
  bindServiceRequirement,
  type Requirements,
  type ServiceRequirement,
} from './serviceRequirement';

// Import metrics and logging
import { trackIPCRequest } from '../../utils/metrics';
import { logIPC, structuredLogger } from '../../utils/logging';

// Import security configuration
import {
  defaultIPCSecurityConfig,
  isChannelWhitelisted,
  calculatePayloadSize,
  requiresAudit,
  IPCSecurityConfig,
} from './securityConfig';

export interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
}

export interface IPCHandlerConfig<
  TParams,
  TResult,
  TReq extends Requirements = never,
> {
  channel: string;
  schema?: z.ZodSchema<TParams>;
  requireAuth?: boolean;
  rateLimit?: RateLimitConfig;
  /** Service(s) the handler needs; see `ServiceRequirement`. */
  requires?: TReq;
  handler: RequiringHandler<TParams, TResult, TReq>;
}

interface RateLimitEntry {
  calls: number;
  resetTime: number;
}

export class IPCHandlerFactory {
  private readonly handlers = new Map<
    string,
    IPCHandlerConfig<any, any, any>
  >();
  private readonly rateLimits = new Map<string, Map<string, RateLimitEntry>>();
  private readonly registeredChannels = new Set<string>();
  private readonly userSessionManager: UserSessionManager;
  private securityConfig: IPCSecurityConfig;
  // Channel names are fixed at register() time, so the whitelist decision is
  // computed once per channel instead of per invocation; cleared whenever the
  // security config (and thus the whitelist) changes.
  private readonly whitelistDecisions = new Map<string, boolean>();

  constructor(
    userSessionManager: UserSessionManager,
    securityConfig?: IPCSecurityConfig
  ) {
    this.userSessionManager = userSessionManager;
    this.securityConfig = securityConfig || defaultIPCSecurityConfig;
  }

  /**
   * Update security configuration
   */
  public setSecurityConfig(config: Partial<IPCSecurityConfig>): void {
    this.securityConfig = { ...this.securityConfig, ...config };
    this.whitelistDecisions.clear();
    logger.info('IPC security configuration updated', { config });
  }

  /**
   * Register a type-safe IPC handler with automatic error handling
   */
  // eslint-disable-next-line max-lines-per-function -- Handler registration requires comprehensive error handling and validation
  register<TParams, TResult, const TReq extends Requirements = never>(
    config: IPCHandlerConfig<TParams, TResult, TReq>
  ): void {
    const { channel, schema, requireAuth, rateLimit } = config;
    const handler = bindServiceRequirement(config);

    // Prevent duplicate registration within the factory
    if (this.registeredChannels.has(channel)) {
      logger.warn(`Handler already registered for channel: ${channel}`);
      return;
    }

    // Remove any early/bootstrap handler registered outside the factory
    // (e.g. the early onboarding handler registered before full service init)
    try {
      ipcMain.removeHandler(channel);
    } catch {
      // No-op if channel wasn't registered
    }

    this.handlers.set(channel, config);
    this.registeredChannels.add(channel);

    // Initialize rate limit tracking for this channel
    if (rateLimit) {
      this.rateLimits.set(channel, new Map());
    }

    // Per-handler logging at debug level to avoid flooding during startup
    logger.debug(`IPC handler registered: ${channel}`, {
      channel,
      hasSchema: !!schema,
      requireAuth: !!requireAuth,
      hasRateLimit: !!rateLimit,
      requiresService: !!config.requires,
      rateLimit: rateLimit
        ? {
            maxRequests: rateLimit.maxRequests,
            windowMs: rateLimit.windowMs,
          }
        : undefined,
      totalHandlers: this.handlers.size,
    });

    ipcMain.handle(
      channel,
      // eslint-disable-next-line max-lines-per-function, sonarjs/cognitive-complexity, complexity -- IPC handler requires comprehensive validation, rate limiting, error handling, and logging
      async (event: IpcMainInvokeEvent, rawParams: unknown) => {
        // Normalize undefined/null params to empty object for no-arg handlers
        const params = rawParams ?? {};
        const startTime = Date.now();

        // Create request context with full tracing information
        const requestContext = createRequestContext(
          `ipc:${channel}`,
          this.userSessionManager.getCurrentUserId() // Extract userId from session
        );

        // Log IPC request
        logIPC.request('IPC request received', requestContext, {
          channel,
          params: { hasParams: !!params },
        });

        try {
          // 1. Channel whitelist validation (decision cached per channel)
          let channelAllowed = this.whitelistDecisions.get(channel);
          if (channelAllowed === undefined) {
            channelAllowed = isChannelWhitelisted(
              channel,
              this.securityConfig.channelWhitelist
            );
            this.whitelistDecisions.set(channel, channelAllowed);
          }
          if (!channelAllowed) {
            logger.warn(`Blocked non-whitelisted IPC channel: ${channel}`, {
              requestId: requestContext.requestId,
              correlationId: requestContext.correlationId,
            });
            return {
              success: false,
              error: 'Access denied: Invalid channel',
              code: 'FORBIDDEN',
              correlationId: requestContext.correlationId,
              requestId: requestContext.requestId,
            };
          }

          // 2. Payload size validation
          const payloadSize = calculatePayloadSize(params);
          if (payloadSize > this.securityConfig.maxPayloadSize) {
            logger.warn(`Payload size limit exceeded for ${channel}`, {
              requestId: requestContext.requestId,
              correlationId: requestContext.correlationId,
              payloadSize,
              maxSize: this.securityConfig.maxPayloadSize,
            });
            return {
              success: false,
              error: `Payload too large: ${Math.round(payloadSize / 1024)}KB exceeds ${Math.round(this.securityConfig.maxPayloadSize / 1024)}KB limit`,
              code: 'PAYLOAD_TOO_LARGE',
              correlationId: requestContext.correlationId,
              requestId: requestContext.requestId,
            };
          }

          // 3. Audit logging for sensitive operations
          if (
            requiresAudit(channel, this.securityConfig.auditSensitiveChannels)
          ) {
            logger.info(`[AUDIT] Sensitive operation: ${channel}`, {
              requestId: requestContext.requestId,
              correlationId: requestContext.correlationId,
              userId: requestContext.userId,
              timestamp: requestContext.timestamp,
              params: this.sanitizeParams(params),
            });
          }

          // 4. Rate limiting
          if (rateLimit) {
            const rateLimitResult = this.checkRateLimit(
              channel,
              event,
              rateLimit
            );
            if (!rateLimitResult.allowed) {
              return {
                success: false,
                error: 'Rate limit exceeded. Please try again later.',
                code: 'RATE_LIMITED',
                correlationId: requestContext.correlationId,
                requestId: requestContext.requestId,
                retryAfter: rateLimitResult.retryAfter,
              };
            }
          }

          // 5. Authentication check
          if (requireAuth && !this.isAuthenticated(event)) {
            logger.warn(`Unauthorized access attempt to ${channel}`, {
              requestId: requestContext.requestId,
              correlationId: requestContext.correlationId,
            });
            return {
              success: false,
              error: 'Authentication required',
              code: 'UNAUTHORIZED',
              correlationId: requestContext.correlationId,
              requestId: requestContext.requestId,
            };
          }

          // 3. Input validation
          let validatedParams: TParams;
          if (schema) {
            const validation = schema.safeParse(params);
            if (!validation.success) {
              const validationDetails = this.formatValidationErrors(
                validation.error.issues
              );
              logger.warn(`Invalid parameters for ${channel}`, {
                requestId: requestContext.requestId,
                correlationId: requestContext.correlationId,
                errors: validation.error.issues,
                // Redacted like every other log line: a rejected vCard import
                // would otherwise write whole address books at warn level.
                params: this.sanitizeParams(params),
              });
              return {
                success: false,
                error: `Invalid request parameters: ${validationDetails.join(', ')}`,
                code: 'VALIDATION_ERROR',
                details: validationDetails,
                correlationId: requestContext.correlationId,
                requestId: requestContext.requestId,
              };
            }
            validatedParams = validation.data;
          } else {
            validatedParams = params as TParams;
          }

          // 4. Execute handler with request context
          const rawResult = await handler(
            validatedParams,
            event,
            requestContext
          );

          const duration = Date.now() - startTime;

          // 5. Synthesize an error envelope if the handler returned a
          // non-object value (undefined / null / primitive). Downstream
          // metrics + logging + the return path all assume a ServiceResult
          // shape; without this guard, any handler that forgets to return
          // crashes the factory with `Cannot read properties of undefined`.
          // The original tracker for this was the `error-scenarios` test
          // 'should handle undefined service result'.
          const result =
            rawResult && typeof rawResult === 'object'
              ? (rawResult as any)
              : {
                  success: false,
                  error: `Handler for ${channel} returned no result`,
                  code: 'HANDLER_NO_RESULT',
                };

          (result as any).correlationId = requestContext.correlationId;
          (result as any).requestId = requestContext.requestId;
          (result as any).duration = duration;

          // 6. Track IPC metrics
          trackIPCRequest(
            channel,
            duration,
            result.success ? 'success' : 'error'
          );

          // 7. Log successful operations
          logIPC.response('IPC request completed', requestContext, {
            channel,
            result: { success: result.success },
            performance: { duration },
          });

          // Legacy debug logging (can be removed once structured logging is adopted)
          logger.debug(`IPC handler completed`, {
            channel,
            requestId: requestContext.requestId,
            correlationId: requestContext.correlationId,
            duration,
            success: result.success,
          });

          return result;
        } catch (error) {
          // Centralized error handling for all IPC calls
          const duration = Date.now() - startTime;

          // Track error metrics
          trackIPCRequest(channel, duration, 'error');

          // Log structured error
          logIPC.error('IPC request failed', requestContext, {
            channel,
          });

          structuredLogger.error('IPC handler error', requestContext, {
            error: error as Error,
            service: 'IPCHandler',
            operation: channel,
            context: {
              duration,
              params: this.sanitizeParams(params),
            },
          });

          // Legacy error logging (can be removed once structured logging is adopted)
          logger.error('IPC handler error', {
            channel,
            requestId: requestContext.requestId,
            correlationId: requestContext.correlationId,
            duration,
            error:
              error instanceof Error
                ? {
                    message: error.message,
                    stack: error.stack,
                  }
                : error,
            params: this.sanitizeParams(params),
          });

          return {
            success: false,
            error: this.sanitizeErrorForClient(error),
            code: 'INTERNAL_ERROR',
            correlationId: requestContext.correlationId,
            requestId: requestContext.requestId,
          };
        }
      }
    );
  }

  /**
   * Unregister a handler
   */
  unregister(channel: string): void {
    if (this.registeredChannels.has(channel)) {
      ipcMain.removeHandler(channel);
      this.handlers.delete(channel);
      this.registeredChannels.delete(channel);
      this.rateLimits.delete(channel);
      logger.debug(`Handler unregistered: ${channel}`);
    }
  }

  /**
   * Unregister all handlers
   */
  unregisterAll(): void {
    for (const channel of this.registeredChannels) {
      ipcMain.removeHandler(channel);
    }
    this.handlers.clear();
    this.registeredChannels.clear();
    this.rateLimits.clear();
    logger.info('All IPC handlers unregistered');
  }

  /**
   * Clear accumulated rate-limit counters for every channel WITHOUT
   * unregistering the handlers themselves. The per-channel maps are retained
   * (kept empty) so registered channels keep their rate-limit config.
   *
   * Used by the test-only `kg:system:resetTestState` handler: a worker-scoped
   * e2e run reuses one Electron process across many tests, so per-test seeding
   * would otherwise trip rate limits that a per-test relaunch used to reset.
   */
  clearRateLimits(): void {
    for (const channelMap of this.rateLimits.values()) {
      channelMap.clear();
    }
  }

  /**
   * Check rate limiting
   */
  private checkRateLimit(
    channel: string,
    event: IpcMainInvokeEvent,
    config: RateLimitConfig
  ): { allowed: boolean; retryAfter?: number } {
    const clientId = this.getClientId(event);
    const channelLimits = this.rateLimits.get(channel);

    if (!channelLimits) {
      return { allowed: true };
    }

    const now = Date.now();
    let clientLimit = channelLimits.get(clientId);

    // Initialize or reset if window expired
    if (!clientLimit || now > clientLimit.resetTime) {
      clientLimit = {
        calls: 0,
        resetTime: now + config.windowMs,
      };
      channelLimits.set(clientId, clientLimit);
    }

    // Check if limit exceeded
    if (clientLimit.calls >= config.maxRequests) {
      const retryAfter = Math.ceil((clientLimit.resetTime - now) / 1000);
      return { allowed: false, retryAfter };
    }

    // Increment call count
    clientLimit.calls++;
    return { allowed: true };
  }

  /**
   * Check if request is authenticated.
   *
   * Validates that the IPC message originates from the app's own renderer
   * process by checking the sender frame URL against known app origins.
   * app:// is used in production builds; file:// covers development mode.
   */
  private isAuthenticated(event: IpcMainInvokeEvent): boolean {
    try {
      const senderUrl = event.senderFrame?.url ?? '';
      if (!senderUrl) {
        logger.warn('IPC auth rejected: empty sender URL');
        return false;
      }
      const parsed = new URL(senderUrl);
      const isDev = !app.isPackaged;
      const is_valid_origin =
        parsed.protocol === 'app:' || (isDev && parsed.protocol === 'file:');
      if (!is_valid_origin) {
        logger.warn('IPC auth rejected: unexpected sender origin', {
          origin: parsed.origin,
          isDev,
        });
      }
      return is_valid_origin;
    } catch {
      logger.warn('IPC auth rejected: failed to parse sender URL');
      return false;
    }
  }

  /**
   * Get client identifier for rate limiting
   */
  private getClientId(event: IpcMainInvokeEvent): string {
    // In Electron, we can use the webContents ID
    return `client-${event.sender.id}`;
  }

  /**
   * Format validation errors for client
   */
  private formatValidationErrors(issues: z.ZodIssue[]): string[] {
    return issues.map((issue) => {
      const path = issue.path.join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    });
  }

  /**
   * Sanitize parameters for logging (remove sensitive data)
   */
  private sanitizeParams(params: unknown): any {
    if (!params || typeof params !== 'object') {
      return params;
    }

    const sanitized = { ...(params as any) };
    const sensitiveKeys = [
      'password',
      'token',
      'secret',
      'apiKey',
      'api_key',
      'client_secret',
      'refresh_token',
      'access_token',
      // Story 90.1: whole vCard files (`bulk-import:import-vcard` is audited)
      'content_base64',
      'contentBase64',
    ];

    for (const key of Object.keys(sanitized)) {
      if (
        sensitiveKeys.some((sensitive) =>
          key.toLowerCase().includes(sensitive.toLowerCase())
        )
      ) {
        sanitized[key] = '[REDACTED]';
      } else if (
        typeof sanitized[key] === 'object' &&
        sanitized[key] !== null
      ) {
        // Recursively sanitize nested objects

        sanitized[key] = this.sanitizeParams(sanitized[key]);
      }
    }

    return sanitized;
  }

  /**
   * Sanitize error messages for client
   */
  private sanitizeErrorForClient(error: unknown): string {
    if (process.env.NODE_ENV !== 'production') {
      // In development, return full error message
      return error instanceof Error ? error.message : String(error);
    }

    // In production, map known errors to user-friendly messages
    const message = error instanceof Error ? error.message : String(error);

    const errorMap: Record<string, string> = {
      SQLITE_CONSTRAINT: 'Data constraint violation. Please check your input.',
      SQLITE_BUSY: 'Database is busy. Please try again.',
      ECONNREFUSED: 'Service temporarily unavailable.',
      ETIMEDOUT: 'Request timed out. Please try again.',
      ENOTFOUND: 'Service not found. Please check your configuration.',
      EACCES: 'Permission denied.',
      ENOENT: 'Resource not found.',
      'UNIQUE constraint failed': 'This item already exists.',
      'FOREIGN KEY constraint failed': 'Related data not found.',
      'NOT NULL constraint failed': 'Required field is missing.',
    };

    // Check if message contains any known error patterns
    for (const [pattern, userMessage] of Object.entries(errorMap)) {
      if (message.includes(pattern)) {
        return userMessage;
      }
    }

    // Generic error message for unknown errors
    return 'An unexpected error occurred. Please try again or contact support.';
  }

  /**
   * Get handler metrics for monitoring
   */
  getMetrics(): Record<string, any> {
    return this.getStatistics();
  }

  /**
   * Get handler statistics
   */
  getStatistics(): Record<string, any> {
    const stats: Record<string, any> = {
      totalHandlers: this.handlers.size,
      registeredChannels: Array.from(this.registeredChannels),
      rateLimitedChannels: Array.from(this.rateLimits.keys()),
    };

    // Add rate limit statistics
    for (const [channel, limits] of this.rateLimits) {
      stats[`rateLimit_${channel}`] = {
        totalClients: limits.size,
        clients: Array.from(limits.entries()).map(([clientId, entry]) => ({
          clientId,
          calls: entry.calls,
          resetTime: new Date(entry.resetTime).toISOString(),
        })),
      };
    }

    return stats;
  }
}

// Export singleton instance (will be initialized with userSessionManager in registerHandlers)
// Note: Import userSessionManager at the top of this file if using directly
import { userSessionManager } from '../../utils/userSessionManager';
export const ipcHandlerFactory = new IPCHandlerFactory(userSessionManager);
