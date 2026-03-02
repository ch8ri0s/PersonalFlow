// SPDX-License-Identifier: EUPL-1.2
/**
 * JSON formatting utilities for TiptapEditor
 * Extracted to reduce file complexity
 */

const tryFormatJSONObject = (
  text: string,
  regex: RegExp
): { success: boolean; formatted: string } => {
  let hasChanges = false;
  let formattedText = text;
  let match;

  while ((match = regex.exec(text)) !== null) {
    try {
      const jsonStr = match[0];
      const parsed = JSON.parse(jsonStr);
      const formatted = JSON.stringify(parsed, null, 2);
      if (formatted !== jsonStr) {
        formattedText = formattedText.replace(jsonStr, formatted);
        hasChanges = true;
      }
    } catch {
      continue;
    }
  }

  return { success: hasChanges, formatted: formattedText };
};

/**
 * Enhanced JSON formatting utility that handles embedded JSON
 */
export const formatJSON = (text: string): string => {
  try {
    const trimmed = text.trim();
    const isCompleteJSON =
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'));

    if (isCompleteJSON) {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(parsed, null, 2);
    }

    const jsonObjectRegex = /\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g;
    const jsonArrayRegex = /\[[^[\]]*(?:\{[^{}]*\}[^[\]]*)*\]/g;

    let formattedText = text;

    const objectResult = tryFormatJSONObject(text, jsonObjectRegex);
    if (objectResult.success) {
      formattedText = objectResult.formatted;
    }

    const arrayResult = tryFormatJSONObject(formattedText, jsonArrayRegex);
    if (arrayResult.success) {
      formattedText = arrayResult.formatted;
    }

    return formattedText;
  } catch {
    return text;
  }
};

/**
 * Find JSON within text and return count
 */
export const findJSONInText = (
  text: string
): { hasJSON: boolean; jsonCount: number } => {
  try {
    const trimmed = text.trim();
    const isCompleteJSON =
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'));

    if (isCompleteJSON) {
      JSON.parse(trimmed);
      return { hasJSON: true, jsonCount: 1 };
    }

    const jsonObjectRegex = /\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g;
    const jsonArrayRegex = /\[[^[\]]*(?:\{[^{}]*\}[^[\]]*)*\]/g;

    let jsonCount = 0;
    let match;

    while ((match = jsonObjectRegex.exec(text)) !== null) {
      try {
        JSON.parse(match[0]);
        jsonCount++;
      } catch {
        continue;
      }
    }

    while ((match = jsonArrayRegex.exec(text)) !== null) {
      try {
        JSON.parse(match[0]);
        jsonCount++;
      } catch {
        continue;
      }
    }

    return { hasJSON: jsonCount > 0, jsonCount };
  } catch {
    return { hasJSON: false, jsonCount: 0 };
  }
};
