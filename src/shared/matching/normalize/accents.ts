// SPDX-License-Identifier: EUPL-1.2
/**
 * Accent folding shared by name normalisation (`Name.ts`) and the agent
 * company-identity key (Story 72.5, D7). Moved verbatim from `Name.ts`.
 */

/**
 * Strips accents from a string using NFD decomposition, then folds the
 * letters NFD does not decompose (ø, æ, œ, ß, ð, đ, ł).
 */
export function stripAccents(text: string): string {
  // NFD decomposition separates base characters from combining marks
  // Then we remove the combining marks (diacritical marks)
  return text
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .replaceAll('ø', 'o')
    .replaceAll('Ø', 'O')
    .replaceAll('æ', 'ae')
    .replaceAll('Æ', 'AE')
    .replaceAll('œ', 'oe')
    .replaceAll('Œ', 'OE')
    .replaceAll('ß', 'ss')
    .replaceAll('ð', 'd')
    .replaceAll('Ð', 'D')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D')
    .replaceAll('ł', 'l')
    .replaceAll('Ł', 'L');
}
