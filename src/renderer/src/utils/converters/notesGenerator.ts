// SPDX-License-Identifier: EUPL-1.2
/**
 * Notes generation utilities for suggestion data
 */

import { extractField } from './fieldExtractor';

/**
 * Generate context note based on suggestion metadata
 */
function generateContextNote(
  source: string,
  frequency: any,
  lastContact: any,
  confidence: number,
  notePrefix?: string
): string {
  let contextNote = notePrefix || `Contact suggestion from ${source}`;

  if (frequency) {
    contextNote += ` - ${frequency} interactions`;
  }

  if (lastContact) {
    const date = new Date(lastContact);
    if (!isNaN(date.getTime())) {
      contextNote += `, last contact: ${date.toLocaleDateString()}`;
    }
  }

  if (confidence && confidence < 1) {
    contextNote += ` (confidence: ${Math.round(confidence * 100)}%)`;
  }

  return contextNote;
}

/**
 * Extract and generate notes from suggestion data
 */
export function extractNotes(
  suggestionData: any,
  source: string,
  confidence: number,
  includeNotes: boolean,
  notePrefix?: string
): string {
  const notes: string[] = [];

  // Add any existing notes
  const existingNotes = extractField(suggestionData, [
    'notes',
    'description',
    'bio',
    'summary',
    'comments',
  ]);

  if (existingNotes) {
    notes.push(existingNotes);
  }

  // Add suggestion context if enabled
  if (includeNotes) {
    const frequency = extractField(suggestionData, [
      'frequency',
      'interactionCount',
      'contactCount',
    ]);
    const lastContact = extractField(suggestionData, [
      'lastContact',
      'lastInteraction',
      'lastSeen',
    ]);

    const contextNote = generateContextNote(
      source,
      frequency,
      lastContact,
      confidence,
      notePrefix
    );
    notes.push(contextNote);
  }

  return notes.join('\n\n');
}
