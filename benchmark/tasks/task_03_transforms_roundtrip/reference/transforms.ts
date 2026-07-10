// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Key Transformation Utilities
 *
 * Shared camelCase ↔ snake_case deep-transform functions used by both
 * the invoke client (createIPCClient) and the event client (createIPCEventClient).
 */

/**
 * Transform camelCase string to snake_case
 */
export const camelToSnake = (str: string): string => {
  return str.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
};

/**
 * Deep transform object keys from camelCase to snake_case
 */
export const deepTransformKeysToSnake = <T>(input: T): T => {
  if (Array.isArray(input)) {
    return input.map(deepTransformKeysToSnake) as T;
  }

  if (input !== null && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>
    )) {
      result[camelToSnake(key)] = deepTransformKeysToSnake(value);
    }
    return result as T;
  }

  return input;
};

/**
 * Transform snake_case string to camelCase
 */
export const snakeToCamel = (str: string): string => {
  return str.replaceAll(/_([a-z])/g, (_, letter: string) =>
    letter.toUpperCase()
  );
};

/**
 * Deep transform object keys from snake_case to camelCase
 */
export const deepTransformKeysToCamel = <T>(input: T): T => {
  if (Array.isArray(input)) {
    return input.map(deepTransformKeysToCamel) as T;
  }

  if (input !== null && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>
    )) {
      result[snakeToCamel(key)] = deepTransformKeysToCamel(value);
    }
    return result as T;
  }

  return input;
};
