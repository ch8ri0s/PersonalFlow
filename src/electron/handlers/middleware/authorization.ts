/**
 * Authorization middleware for IPC handlers
 * Validates user context and permissions for each IPC call
 */

import { ipcMain, BrowserWindow } from 'electron';
import * as crypto from 'crypto';

interface UserContext {
  userId: string;
  username: string;
  role: 'admin' | 'user' | 'readonly';
  sessionToken: string;
  permissions: string[];
  expiresAt: number;
}

interface AuthorizationConfig {
  requireAuth: boolean;
  requiredRole?: 'admin' | 'user' | 'readonly';
  requiredPermissions?: string[];
  allowAnonymous?: boolean;
}

class AuthorizationManager {
  private sessions = new Map<string, UserContext>();
  private windowSessions = new Map<number, string>(); // Window ID to session token
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    // Clean up expired sessions every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanupExpiredSessions();
    }, 300000);
  }

  /**
   * Create a new user session
   */
  createSession(user: Omit<UserContext, 'sessionToken' | 'expiresAt'>): string {
    const sessionToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + (24 * 60 * 60 * 1000); // 24 hours

    const context: UserContext = {
      ...user,
      sessionToken,
      expiresAt
    };

    this.sessions.set(sessionToken, context);
    return sessionToken;
  }

  /**
   * Associate a session with a browser window
   */
  associateWindowWithSession(windowId: number, sessionToken: string): void {
    if (this.sessions.has(sessionToken)) {
      this.windowSessions.set(windowId, sessionToken);
    }
  }

  /**
   * Get user context from event
   */
  getUserContext(event: Electron.IpcMainInvokeEvent): UserContext | null {
    // Try to get session from window
    const windowId = BrowserWindow.fromWebContents(event.sender)?.id;
    if (!windowId) return null;

    const sessionToken = this.windowSessions.get(windowId);
    if (!sessionToken) return null;

    const context = this.sessions.get(sessionToken);
    if (!context) return null;

    // Check if session is expired
    if (Date.now() > context.expiresAt) {
      this.sessions.delete(sessionToken);
      this.windowSessions.delete(windowId);
      return null;
    }

    return context;
  }

  /**
   * Validate authorization for a request
   */
  isAuthorized(
    context: UserContext | null,
    config: AuthorizationConfig
  ): { authorized: boolean; reason?: string } {
    // Allow anonymous if configured
    if (config.allowAnonymous && !context) {
      return { authorized: true };
    }

    // Require authentication
    if (config.requireAuth && !context) {
      return {
        authorized: false,
        reason: 'Authentication required. Please login first.'
      };
    }

    // Check role requirements
    if (config.requiredRole && context) {
      const roleHierarchy = { admin: 3, user: 2, readonly: 1 };
      const userLevel = roleHierarchy[context.role];
      const requiredLevel = roleHierarchy[config.requiredRole];

      if (userLevel < requiredLevel) {
        return {
          authorized: false,
          reason: `Insufficient privileges. Required role: ${config.requiredRole}`
        };
      }
    }

    // Check specific permissions
    if (config.requiredPermissions && context) {
      const missingPermissions = config.requiredPermissions.filter(
        perm => !context.permissions.includes(perm)
      );

      if (missingPermissions.length > 0) {
        return {
          authorized: false,
          reason: `Missing required permissions: ${missingPermissions.join(', ')}`
        };
      }
    }

    return { authorized: true };
  }

  /**
   * Invalidate a session
   */
  invalidateSession(sessionToken: string): void {
    this.sessions.delete(sessionToken);

    // Remove window associations
    for (const [windowId, token] of this.windowSessions.entries()) {
      if (token === sessionToken) {
        this.windowSessions.delete(windowId);
      }
    }
  }

  /**
   * Clean up expired sessions
   */
  private cleanupExpiredSessions(): void {
    const now = Date.now();

    for (const [token, context] of this.sessions.entries()) {
      if (now > context.expiresAt) {
        this.invalidateSession(token);
      }
    }
  }

  /**
   * Clean up when window closes
   */
  cleanupWindow(windowId: number): void {
    this.windowSessions.delete(windowId);
  }

  /**
   * Destroy authorization manager
   */
  destroy(): void {
    clearInterval(this.cleanupInterval);
    this.sessions.clear();
    this.windowSessions.clear();
  }
}

// Authorization configurations per handler
export const AuthorizationConfigs: Record<string, AuthorizationConfig> = {
  // Public endpoints - no auth required
  'user:login': { requireAuth: false, allowAnonymous: true },
  'user:register': { requireAuth: false, allowAnonymous: true },
  'settings:get-public': { requireAuth: false, allowAnonymous: true },

  // User management - admin only
  'user:create': { requireAuth: true, requiredRole: 'admin' },
  'user:delete': { requireAuth: true, requiredRole: 'admin' },
  'user:update-role': { requireAuth: true, requiredRole: 'admin' },
  'user:list': { requireAuth: true, requiredRole: 'admin' },

  // Entity operations - user level
  'entity:create': { requireAuth: true, requiredRole: 'user' },
  'entity:update': { requireAuth: true, requiredRole: 'user' },
  'entity:delete': { requireAuth: true, requiredRole: 'user' },
  'entity:get': { requireAuth: true, requiredRole: 'readonly' },

  // Search operations - readonly access
  'search:semantic': { requireAuth: true, requiredRole: 'readonly' },
  'search:entities': { requireAuth: true, requiredRole: 'readonly' },
  'search:duplicates': { requireAuth: true, requiredRole: 'readonly' },

  // Settings operations
  'settings:get': { requireAuth: true, requiredRole: 'readonly' },
  'settings:set': { requireAuth: true, requiredRole: 'user' },
  'settings:delete': { requireAuth: true, requiredRole: 'admin' },

  // Workflow operations - user level
  'workflow:create-contact': { requireAuth: true, requiredRole: 'user' },
  'workflow:merge-entities': { requireAuth: true, requiredRole: 'user' },
  'workflow:bulk-import': { requireAuth: true, requiredRole: 'user' },

  // Intelligence operations - user level with specific permissions
  'intelligence:analyze': {
    requireAuth: true,
    requiredRole: 'user',
    requiredPermissions: ['ai:analyze']
  },
  'intelligence:suggest': {
    requireAuth: true,
    requiredRole: 'user',
    requiredPermissions: ['ai:suggest']
  },

  // Default - require authentication
  default: { requireAuth: true, requiredRole: 'readonly' }
};

// Singleton instance
const authManager = new AuthorizationManager();

/**
 * Authorization middleware for IPC handlers
 */
export function authorize(
  channel: string,
  event: Electron.IpcMainInvokeEvent,
  customConfig?: AuthorizationConfig
): { authorized: boolean; context?: UserContext; reason?: string } {
  const config = customConfig || AuthorizationConfigs[channel] || AuthorizationConfigs.default;
  const context = authManager.getUserContext(event);
  const { authorized, reason } = authManager.isAuthorized(context, config);

  return {
    authorized,
    context: authorized ? context || undefined : undefined,
    reason
  };
}

/**
 * Authorization middleware wrapper for IPC handlers
 */
export function withAuthorization(customConfig?: AuthorizationConfig) {
  return (channel: string, handler: Function) => {
    return async (event: Electron.IpcMainInvokeEvent, ...args: any[]) => {
      const { authorized, context, reason } = authorize(channel, event, customConfig);

      if (!authorized) {
        throw new Error(`Authorization failed: ${reason}`);
      }

      // Pass user context as first argument to handler
      return handler(event, context, ...args);
    };
  };
}

/**
 * Setup window cleanup on close
 */
export function setupWindowCleanup(window: BrowserWindow): void {
  window.on('closed', () => {
    authManager.cleanupWindow(window.id);
  });
}

export { authManager, UserContext, AuthorizationConfig };