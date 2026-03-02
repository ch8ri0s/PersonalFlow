// SPDX-License-Identifier: EUPL-1.2
/**
 * JSON parsing helper functions for StructuredOutputValidator
 * Extracted to reduce complexity and improve maintainability
 */

/**
 * Extract JSON from string that might contain extra content
 */
export function extractJSON(jsonString: string): any {
  try {
    return JSON.parse(jsonString);
  } catch {
    // Try to extract JSON from text that might contain extra content
    const jsonMatch =
      jsonString.match(/\{.*\}/s) || jsonString.match(/\[.*\]/s);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    throw new Error(
      `Could not extract valid JSON from: ${jsonString.substring(0, 100)}...`
    );
  }
}
