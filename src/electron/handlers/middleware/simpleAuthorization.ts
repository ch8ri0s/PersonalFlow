/**
 * Simplified Authorization Middleware for Single-User Desktop CRM
 *
 * Replaces complex RBAC with simple app-level security appropriate for single-user apps:
 * - App lock/unlock state validation
 * - Activity tracking for auto-lock
 * - No complex user sessions or roles
 */

import { ipcMain, BrowserWindow } from 'electron';
import { AppSecurityService } from '../../../services/security/AppSecurityService';
import { logger } from '../../../utils/logger';

export interface SimpleAuthConfig {
  requireUnlock: boolean;
  allowIfLocked?: boolean; // For login/unlock operations
  updateActivity?: boolean; // Default true
}

// Authorization configurations for single-user app
export const SimpleAuthConfigs: Record<string, SimpleAuthConfig> = {
  // App control operations - allowed even when locked
  'app:unlock': { requireUnlock: false, allowIfLocked: true, updateActivity: false },
  'app:lock': { requireUnlock: false, allowIfLocked: true, updateActivity: false },
  'app:status': { requireUnlock: false, allowIfLocked: true, updateActivity: false },
  'app:configure-security': { requireUnlock: true, updateActivity: true },

  // Core data operations - require app to be unlocked
  'entity:create': { requireUnlock: true, updateActivity: true },
  'entity:get': { requireUnlock: true, updateActivity: true },
  'entity:update': { requireUnlock: true, updateActivity: true },
  'entity:delete': { requireUnlock: true, updateActivity: true },

  // Relationship operations
  'relation:create': { requireUnlock: true, updateActivity: true },
  'relation:get': { requireUnlock: true, updateActivity: true },
  'relation:update': { requireUnlock: true, updateActivity: true },
  'relation:delete': { requireUnlock: true, updateActivity: true },

  // Search operations - read-only but still require unlock
  'search:semantic': { requireUnlock: true, updateActivity: true },
  'search:entities': { requireUnlock: true, updateActivity: true },
  'search:duplicates': { requireUnlock: true, updateActivity: true },

  // Workflow operations
  'workflow:create-contact': { requireUnlock: true, updateActivity: true },
  'workflow:merge-entities': { requireUnlock: true, updateActivity: true },
  'workflow:bulk-import': { requireUnlock: true, updateActivity: true },

  // Intelligence operations
  'intelligence:analyze': { requireUnlock: true, updateActivity: true },
  'intelligence:suggest': { requireUnlock: true, updateActivity: true },

  // Settings - some require unlock, others don't
  'settings:get': { requireUnlock: true, updateActivity: true },
  'settings:set': { requireUnlock: true, updateActivity: true },
  'settings:get-public': { requireUnlock: false, allowIfLocked: true, updateActivity: false },

  // Default - require unlock
  default: { requireUnlock: true, updateActivity: true }
};

/**
 * Simple authorization check for single-user desktop app
 */
export function simpleAuthorize(
  channel: string,
  event: Electron.IpcMainInvokeEvent,
  customConfig?: SimpleAuthConfig
): { authorized: boolean; reason?: string } {
  try {
    const appSecurity = AppSecurityService.getInstance();
    const config = customConfig || SimpleAuthConfigs[channel] || SimpleAuthConfigs.default;

    // Check app lock state
    const authResult = appSecurity.authorize(config.requireUnlock);

    if (!authResult.authorized) {
      logger.warn('Authorization failed for channel', {
        channel,
        reason: authResult.reason,
        config
      });

      return {
        authorized: false,
        reason: authResult.reason || 'App is locked'
      };
    }

    // Update activity if configured to do so
    if (config.updateActivity !== false) {
      appSecurity.updateActivity();
    }

    return { authorized: true };
  } catch (error: any) {
    const errorMessage = error.message || String(error);
    logger.error('Authorization error:', { channel, error: errorMessage });

    return {
      authorized: false,
      reason: `Authorization system error: ${errorMessage}`
    };
  }
}

/**
 * Simple authorization middleware wrapper for IPC handlers
 */
export function withSimpleAuth(customConfig?: SimpleAuthConfig) {
  return (channel: string, handler: Function) => {
    return async (event: Electron.IpcMainInvokeEvent, ...args: any[]) => {
      const { authorized, reason } = simpleAuthorize(channel, event, customConfig);

      if (!authorized) {
        const error = new Error(`Access denied: ${reason}`);
        (error as any).code = 'AUTH_REQUIRED';
        throw error;
      }

      // Call original handler without injecting user context (single user app)
      return handler(event, ...args);
    };
  };
}

/**
 * Rate limiting for single-user app (prevent abuse/DOS)
 * Simple in-memory rate limiting per channel
 */
class SimpleRateLimit {
  private requests = new Map<string, number[]>();
  private readonly windowMs = 60000; // 1 minute
  private readonly maxRequests = 100; // requests per minute

  isAllowed(channel: string): boolean {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    // Get existing requests for this channel
    const existing = this.requests.get(channel) || [];

    // Filter out expired requests
    const recent = existing.filter(timestamp => timestamp > windowStart);

    // Check if under limit
    if (recent.length >= this.maxRequests) {
      return false;
    }

    // Add current request
    recent.push(now);
    this.requests.set(channel, recent);

    return true;
  }

  // Cleanup old entries periodically
  cleanup(): void {
    const now = Date.now();
    const windowStart = now - this.windowMs;

    for (const [channel, timestamps] of this.requests.entries()) {
      const recent = timestamps.filter(timestamp => timestamp > windowStart);
      if (recent.length === 0) {
        this.requests.delete(channel);
      } else {
        this.requests.set(channel, recent);
      }
    }
  }
}

const rateLimiter = new SimpleRateLimit();

// Cleanup rate limiter every 5 minutes
setInterval(() => {
  rateLimiter.cleanup();
}, 5 * 60 * 1000);

/**
 * Rate limiting middleware for IPC handlers
 */
export function withRateLimit() {
  return (channel: string, handler: Function) => {
    return async (event: Electron.IpcMainInvokeEvent, ...args: any[]) => {
      if (!rateLimiter.isAllowed(channel)) {
        const error = new Error(`Rate limit exceeded for ${channel}`);
        (error as any).code = 'RATE_LIMITED';
        throw error;
      }

      return handler(event, ...args);
    };
  };
}

/**
 * Combined middleware: rate limiting + simple auth
 */
export function withSecurityMiddleware(customConfig?: SimpleAuthConfig) {
  return (channel: string, handler: Function) => {
    // Apply rate limiting first, then auth
    const rateLimitedHandler = withRateLimit()(channel, handler);
    const secureHandler = withSimpleAuth(customConfig)(channel, rateLimitedHandler);
    return secureHandler;
  };
}

/**
 * Initialize security middleware - sets up app security service
 */
export async function initializeSecurityMiddleware(): Promise<void> {
  try {
    const appSecurity = AppSecurityService.getInstance();
    await appSecurity.initialize();

    logger.info('Security middleware initialized successfully');
  } catch (error: any) {
    logger.error('Failed to initialize security middleware:', { error: error.message });
    throw error;
  }
}