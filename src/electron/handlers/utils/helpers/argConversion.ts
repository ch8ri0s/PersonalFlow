// SPDX-License-Identifier: EUPL-1.2
/**
 * Argument conversion helpers for validation
 * Extracted from ValidationUtils to reduce complexity
 */

/**
 * Convert handler arguments to object for validation
 * Handles three cases:
 * 1. Single object parameter
 * 2. Array as first argument
 * 3. Multiple parameters mapped by position
 */
export function convertArgsToObject(
  args: any[],
  requiredParams: string[]
): Record<string, any> {
  // Single object parameter
  if (
    args.length === 1 &&
    typeof args[0] === 'object' &&
    args[0] !== null &&
    !Array.isArray(args[0])
  ) {
    return args[0];
  }

  // Array as first argument
  if (args.length === 1 && Array.isArray(args[0])) {
    const dataObj: Record<string, any> = {};
    requiredParams.forEach((param) => {
      dataObj[param] = args[0];
    });
    return dataObj;
  }

  // Multiple parameters - map to object by position
  const dataObj: Record<string, any> = {};
  requiredParams.forEach((param, index) => {
    dataObj[param] = args[index];
  });
  return dataObj;
}
