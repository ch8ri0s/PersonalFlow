// SPDX-License-Identifier: EUPL-1.2
/**
 * Connector Type Guard Utilities
 *
 * Type-safe runtime type checking for connector configurations
 */

import type { ConnectorConfig } from './types';

/**
 * Type guard to check if a value is a valid ConnectorConfig
 *
 * @param value - Value to check
 * @returns True if value is a ConnectorConfig
 *
 * @example
 * if (isValidConnectorConfig(config)) {
 *   // TypeScript now knows config is ConnectorConfig
 *   const result = await connectorRegistry.validateConfig(config);
 * }
 */
export function isValidConnectorConfig(
  value: unknown
): value is ConnectorConfig {
  if (!value || typeof value !== 'object') return false;

  const config = value as any;

  if (!isValidRequiredFields(config)) {
    return false;
  }

  if (!isValidCredentials(config.credentials)) {
    return false;
  }

  if (!isValidOptionalFields(config)) {
    return false;
  }

  return true;
}

/**
 * Validate required fields
 */
function isValidRequiredFields(config: any): boolean {
  if (
    typeof config.connectorName !== 'string' ||
    config.connectorName.length === 0
  ) {
    return false;
  }

  if (!config.credentials || typeof config.credentials !== 'object') {
    return false;
  }

  return true;
}

/**
 * Validate credentials are all strings
 */
function isValidCredentials(credentials: any): boolean {
  for (const key in credentials) {
    if (typeof credentials[key] !== 'string') {
      return false;
    }
  }
  return true;
}

/**
 * Validate optional fields
 */
function isValidOptionalFields(config: any): boolean {
  if (config.settings !== undefined && typeof config.settings !== 'object') {
    return false;
  }

  if (
    config.integrationId !== undefined &&
    typeof config.integrationId !== 'string'
  ) {
    return false;
  }

  return true;
}

/**
 * Assert that a value is a ConnectorConfig, throwing if it's not
 *
 * @param value - Value to check
 * @param message - Optional error message
 * @throws Error if value is not a ConnectorConfig
 */
export function assertValidConnectorConfig(
  value: unknown,
  message = 'Invalid ConnectorConfig'
): asserts value is ConnectorConfig {
  if (!isValidConnectorConfig(value)) {
    throw new Error(message);
  }
}

/**
 * Convert Zod-validated config to ConnectorConfig safely
 *
 * This function validates and converts a Zod schema result to ConnectorConfig
 * without using 'as any as ConnectorConfig' double assertion.
 *
 * @param zodResult - Result from Zod schema validation
 * @returns ConnectorConfig if valid
 * @throws Error if conversion fails
 */
export function toConnectorConfig(zodResult: unknown): ConnectorConfig {
  if (!isValidConnectorConfig(zodResult)) {
    throw new Error(
      'Failed to convert Zod result to ConnectorConfig: validation failed'
    );
  }

  return zodResult;
}
