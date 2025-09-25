/**
 * Simplified middleware integration for single-user desktop CRM
 */

export {
  simpleAuthorize,
  withSimpleAuth,
  withRateLimit,
  withSecurityMiddleware,
  initializeSecurityMiddleware,
  SimpleAuthConfigs,
  type SimpleAuthConfig
} from './simpleAuthorization';

import { logger } from '../../../utils/logger';

/**
 * Security audit logger for single-user app
 */
export function auditLog(action: string, details: any = {}) {
  logger.info('[SECURITY AUDIT]', {
    action,
    timestamp: new Date().toISOString(),
    ...details,
  });
}