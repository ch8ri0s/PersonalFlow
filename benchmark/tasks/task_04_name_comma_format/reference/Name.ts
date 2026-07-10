// SPDX-License-Identifier: EUPL-1.2
/**
 * Name match-normalization. NFD accent stripping, title removal, phonetic codes.
 *
 * **Match-side, NOT validation-side.** For acceptable-to-store checks, use
 * `src/shared/validation/field/ContactName.ts` — different concerns, must not unify.
 *
 * @module shared/matching/normalize
 * @see FR-028: Contact normalization - names
 */

/**
 * Configuration options for NameNormalizer
 */
export interface NameNormalizerOptions {
  /**
   * Use NFD decomposition to strip accents (é → e)
   * @default true
   */
  useNFD?: boolean;

  /**
   * Strip common titles (Dr., Mr., Prof., etc.)
   * @default true
   */
  stripTitles?: boolean;
}

/**
 * Parsed name components
 */
export interface ParsedName {
  firstName: string;
  lastName: string;
  middleNames: string[];
}

/**
 * Name normalizer for deduplication
 *
 * @example
 * ```typescript
 * const normalizer = new NameNormalizer();
 * normalizer.normalize('Dr. José GARCÍA'); // 'jose garcia'
 * normalizer.areEqual('José', 'Jose'); // true
 * ```
 */
export class NameNormalizer {
  private readonly useNFD: boolean;
  private readonly stripTitles: boolean;

  /** Common titles to strip from names */
  private static readonly TITLES = [
    // Prefix titles
    'dr\\.?',
    'mr\\.?',
    'mrs\\.?',
    'ms\\.?',
    'miss',
    'prof\\.?',
    'professor',
    'rev\\.?',
    'reverend',
    'sir',
    'dame',
    'lord',
    'lady',
    // Swiss/German titles
    'ing\\.?',
    'lic\\.?',
    'mag\\.?',
    'dipl\\.-ing\\.?',
    'dipl\\.ing\\.?',
    // Suffix titles
    'jr\\.?',
    'sr\\.?',
    'ii',
    'iii',
    'iv',
    'phd',
    'md',
    'esq\\.?',
  ];

  /** Numeric suffixes to strip (1st, 2nd, 3rd, etc.) */
  private static readonly NUMERIC_SUFFIX_REGEX = /\s+\d+(st|nd|rd|th)?\.?$/i;

  /** Last name prefixes that should stay with the surname */
  private static readonly LAST_NAME_PREFIXES = [
    'von',
    'van',
    'de',
    'del',
    'della',
    'di',
    'da',
    'du',
    "d'",
    "l'",
    'la',
    'le',
    'los',
    'las',
    'mc',
    'mac',
    "o'",
  ];

  /** Double Metaphone consonant mapping */
  private static readonly METAPHONE_MAP: Record<string, string> = {
    b: 'P',
    c: 'K',
    d: 'T',
    f: 'F',
    g: 'K',
    h: '',
    j: 'J',
    k: 'K',
    l: 'L',
    m: 'M',
    n: 'N',
    p: 'P',
    q: 'K',
    r: 'R',
    s: 'S',
    t: 'T',
    v: 'F',
    w: '',
    x: 'KS',
    y: '',
    z: 'S',
  };

  /**
   * Creates a new NameNormalizer
   *
   * @param options - Configuration options
   */
  constructor(options: NameNormalizerOptions = {}) {
    this.useNFD = options.useNFD ?? true;
    this.stripTitles = options.stripTitles ?? true;
  }

  /**
   * Normalizes a name for comparison
   *
   * @param name - Name to normalize
   * @returns Normalized name
   */
  normalize(name: string): string {
    if (!name || typeof name !== 'string') {
      return '';
    }

    let normalized = name.trim();

    if (!normalized) {
      return '';
    }

    // Strip titles if enabled
    if (this.stripTitles) {
      normalized = this.removeTitles(normalized);
    }

    // Strip numeric suffixes (3rd, 4th, etc.)
    normalized = normalized.replace(NameNormalizer.NUMERIC_SUFFIX_REGEX, '');

    // Lowercase
    normalized = normalized.toLowerCase();

    // NFD decomposition to strip accents
    if (this.useNFD) {
      normalized = this.stripAccents(normalized);
    }

    // Normalize whitespace
    normalized = normalized.replace(/\s+/g, ' ').trim();

    return normalized;
  }

  /**
   * Normalizes an array of names
   *
   * @param names - Array of names
   * @returns Array of normalized names
   */
  normalizeAll(names: string[]): string[] {
    return names.map((name) => this.normalize(name));
  }

  /**
   * Parses a full name into components
   *
   * @param fullName - Full name to parse
   * @returns Parsed name components
   */
  parseFullName(fullName: string): ParsedName {
    // "Lastname, Firstname [Middle...]" comma format takes precedence.
    if (fullName && typeof fullName === 'string' && fullName.includes(',')) {
      const commaResult = this.parseCommaFormat(fullName);
      if (commaResult) {
        return commaResult;
      }
    }

    // Normalize first
    const normalized = this.normalize(fullName);

    if (!normalized) {
      return { firstName: '', lastName: '', middleNames: [] };
    }

    const parts = normalized.split(' ').filter((p) => p.length > 0);

    if (parts.length === 0) {
      return { firstName: '', lastName: '', middleNames: [] };
    }

    if (parts.length === 1) {
      return { firstName: parts[0], lastName: '', middleNames: [] };
    }

    // Check for last name prefixes
    let lastNameStartIndex = parts.length - 1;
    for (let i = parts.length - 2; i >= 1; i--) {
      // eslint-disable-next-line security/detect-object-injection -- loop index into local string[]
      const lowerPart = parts[i].toLowerCase();
      if (
        NameNormalizer.LAST_NAME_PREFIXES.some(
          (prefix) => prefix === lowerPart || prefix === lowerPart + "'"
        )
      ) {
        lastNameStartIndex = i;
      } else {
        break;
      }
    }

    const firstName = parts[0];
    const lastName = parts.slice(lastNameStartIndex).join(' ');
    const middleNames = parts.slice(1, lastNameStartIndex);

    return { firstName, lastName, middleNames };
  }

  /**
   * Checks if two names are equal after normalization
   *
   * @param name1 - First name
   * @param name2 - Second name
   * @returns True if names are equal after normalization
   */
  areEqual(name1: string, name2: string): boolean {
    return this.normalize(name1) === this.normalize(name2);
  }

  /**
   * Generates initials from a name
   *
   * @param name - Full name
   * @returns Initials (uppercase)
   */
  getInitials(name: string): string {
    const normalized = this.normalize(name);
    if (!normalized) {
      return '';
    }

    const parts = normalized.split(' ').filter((p) => p.length > 0);
    return parts.map((p) => p[0].toUpperCase()).join('');
  }

  /**
   * Generates a phonetic code for a name (simplified Double Metaphone)
   *
   * @param name - Name to encode
   * @returns Phonetic code
   *
   * Note: Well-known phonetic algorithm with inherent complexity
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  getPhoneticCode(name: string): string {
    if (!name || typeof name !== 'string') {
      return '';
    }

    // Normalize first
    let normalized = name.toLowerCase().trim();
    normalized = this.stripAccents(normalized);

    // Remove non-alphabetic characters
    normalized = normalized.replace(/[^a-z]/g, '');

    if (!normalized) {
      return '';
    }

    // Apply phonetic transformations
    let code = '';

    // Handle special starting patterns
    if (normalized.startsWith('kn') || normalized.startsWith('gn')) {
      normalized = normalized.substring(1);
    } else if (normalized.startsWith('pn') || normalized.startsWith('ps')) {
      normalized = normalized.substring(1);
    } else if (normalized.startsWith('wr')) {
      normalized = 'r' + normalized.substring(2);
    } else if (normalized.startsWith('wh')) {
      normalized = 'w' + normalized.substring(2);
    }

    // Handle 'ph' → 'f'
    normalized = normalized.replace(/ph/g, 'f');

    // Handle 'x' at start → 's'
    if (normalized.startsWith('x')) {
      normalized = 's' + normalized.substring(1);
    }

    // Handle 'tion' → 'xn'
    normalized = normalized.replace(/tion/g, 'xn');

    // Handle 'sion' → 'xn'
    normalized = normalized.replace(/sion/g, 'xn');

    // Handle 'ck' → 'k'
    normalized = normalized.replace(/ck/g, 'k');

    // Handle 'sc' before e/i → 's'
    normalized = normalized.replace(/sc([ei])/g, 's$1');

    // Handle 'gh' → silent or 'f'
    normalized = normalized.replace(/gh/g, '');

    // Handle double letters
    normalized = normalized.replace(/(.)\1+/g, '$1');

    // Build metaphone code
    let prevCode = '';
    for (const char of normalized) {
      const vowels = 'aeiou';
      if (vowels.includes(char)) {
        // Only add vowel at the beginning
        if (code.length === 0) {
          code += char.toUpperCase();
        }
        prevCode = '';
      } else {
        // eslint-disable-next-line security/detect-object-injection -- char is a single a-z letter, METAPHONE_MAP keys are static
        const mapped = NameNormalizer.METAPHONE_MAP[char] || '';
        if (mapped && mapped !== prevCode) {
          code += mapped;
          prevCode = mapped;
        }
      }
    }

    // Limit to 4 characters like standard Metaphone
    return code.substring(0, 4);
  }

  /**
   * Parses a "Lastname, Firstname [Middle...]" comma-format name.
   *
   * Returns null when either side normalizes to empty, so the caller can fall
   * back to the standard space-delimited parse.
   */
  private parseCommaFormat(fullName: string): ParsedName | null {
    const commaIndex = fullName.indexOf(',');
    const lastName = this.normalize(fullName.substring(0, commaIndex));
    const firstPart = this.normalize(fullName.substring(commaIndex + 1));

    if (!lastName || !firstPart) {
      return null;
    }

    const firstTokens = firstPart.split(' ').filter((p) => p.length > 0);
    const firstName = firstTokens[0] ?? '';
    const middleNames = firstTokens.slice(1);

    return { firstName, lastName, middleNames };
  }

  /**
   * Strips accents from a string using NFD decomposition
   */
  private stripAccents(text: string): string {
    // NFD decomposition separates base characters from combining marks
    // Then we remove the combining marks (diacritical marks)
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ø/g, 'o')
      .replace(/Ø/g, 'O')
      .replace(/æ/g, 'ae')
      .replace(/Æ/g, 'AE')
      .replace(/œ/g, 'oe')
      .replace(/Œ/g, 'OE')
      .replace(/ß/g, 'ss')
      .replace(/ð/g, 'd')
      .replace(/Ð/g, 'D')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/ł/g, 'l')
      .replace(/Ł/g, 'L');
  }

  /**
   * Removes titles from a name
   */
  private removeTitles(name: string): string {
    let result = name;

    // Build regex for prefix titles (at the start)
    const prefixTitles = NameNormalizer.TITLES.filter(
      (t) =>
        ![
          'jr\\.?',
          'sr\\.?',
          'ii',
          'iii',
          'iv',
          'phd',
          'md',
          'esq\\.?',
        ].includes(t)
    );
    const prefixRegex = new RegExp(`^(${prefixTitles.join('|')})\\s+`, 'gi');

    // Build regex for suffix titles (at the end)
    const suffixTitles = [
      'jr\\.?',
      'sr\\.?',
      'ii',
      'iii',
      'iv',
      'phd',
      'md',
      'esq\\.?',
    ];
    const suffixRegex = new RegExp(`\\s+(${suffixTitles.join('|')})$`, 'gi');

    // Apply multiple times to handle "Prof. Dr. John Smith"
    let prev = '';
    while (result !== prev) {
      prev = result;
      result = result.replace(prefixRegex, '');
    }

    // Apply suffix removal
    prev = '';
    while (result !== prev) {
      prev = result;
      result = result.replace(suffixRegex, '');
    }

    return result.trim();
  }
}
