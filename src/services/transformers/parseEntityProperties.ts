// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared parser for entity.properties (string JSON or object).
 */

import { logger } from '../../utils/logger';

export function parseEntityProperties(
  properties: unknown
): Record<string, any> {
  if (typeof properties === 'string') {
    try {
      const parsed = JSON.parse(properties);
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, any>)
        : {};
    } catch (error) {
      logger.error('Failed to parse entity properties:', error as Error);
      return {};
    }
  }
  if (properties && typeof properties === 'object') {
    return properties as Record<string, any>;
  }
  return {};
}
