// SPDX-License-Identifier: EUPL-1.2
/**
 * Phone match-normalization. Converts to E.164 format, Swiss-default.
 *
 * **Match-side, NOT validation-side.** For acceptable-to-store checks, use
 * `src/shared/validation/field/Phone.ts` — different concerns, must not unify.
 *
 * @module shared/matching/normalize
 * @see FR-028: Contact normalization - phones
 */

/**
 * Configuration options for PhoneNormalizer
 */
export interface PhoneNormalizerOptions {
  /**
   * Default country code to use when not specified
   * @default '+41' (Switzerland)
   */
  defaultCountryCode?: string;

  /**
   * Strip extensions from phone numbers
   * @default true
   */
  stripExtensions?: boolean;
}

/**
 * Parsed phone number components
 */
export interface ParsedPhone {
  /** Country code with + prefix */
  countryCode: string;

  /** National number without leading zero */
  nationalNumber: string;

  /** Extension if present */
  extension?: string;

  /** Whether the phone number is valid */
  isValid: boolean;
}

/**
 * Phone normalizer for deduplication
 *
 * @example
 * ```typescript
 * const normalizer = new PhoneNormalizer();
 * normalizer.normalize('+41 79 123 45 67'); // '+41791234567'
 * normalizer.normalize('079 123 45 67');    // '+41791234567'
 * ```
 */
export class PhoneNormalizer {
  private readonly defaultCountryCode: string;
  private readonly stripExtensions: boolean;

  /** Common Swiss country code variations */
  private static readonly SWISS_COUNTRY_CODES = ['+41', '0041', '41'];

  /** Common European country codes */
  private static readonly COUNTRY_CODES: Record<string, string> = {
    '0041': '+41', // Switzerland
    '0049': '+49', // Germany
    '0033': '+33', // France
    '0039': '+39', // Italy
    '0043': '+43', // Austria
    '00423': '+423', // Liechtenstein
    '0044': '+44', // UK
    '001': '+1', // USA/Canada
  };

  /** Extension indicators */
  private static readonly EXTENSION_PATTERNS = [
    /\s*ext\.?\s*/i,
    /\s*extension\s*/i,
    /\s*x\s*/,
    /\s*#\s*/,
    /\s*poste\s*/i,
  ];

  /** Minimum digits for a valid phone number */
  private static readonly MIN_DIGITS = 7;

  /** Maximum digits for a valid phone number */
  private static readonly MAX_DIGITS = 15;

  /**
   * Creates a new PhoneNormalizer
   *
   * @param options - Configuration options
   */
  constructor(options: PhoneNormalizerOptions = {}) {
    this.defaultCountryCode = options.defaultCountryCode ?? '+41';
    this.stripExtensions = options.stripExtensions ?? true;
  }

  /**
   * Normalizes a phone number to E.164 format
   *
   * @param phone - Phone number to normalize
   * @returns Normalized phone number in E.164 format
   *
   * Note: Complex method handling many phone format variations
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  normalize(phone: string): string {
    if (!phone || typeof phone !== 'string') {
      return '';
    }

    let normalized = phone.trim();

    if (!normalized) {
      return '';
    }

    // Extract extension if needed (strip it from the normalized number)
    if (this.stripExtensions) {
      const extResult = this.extractExtension(normalized);
      normalized = extResult.number;
    }

    // Remove all non-digit characters except leading +
    const hasPlus = normalized.startsWith('+');
    normalized = normalized.replace(/[^\d]/g, '');

    if (!normalized) {
      return '';
    }

    // Handle international prefixes
    let countryCode = '';
    let nationalNumber = normalized;

    if (hasPlus) {
      // Already has + prefix, extract country code
      const parsed = this.parseWithPlusPrefix(normalized);
      countryCode = parsed.countryCode;
      nationalNumber = parsed.nationalNumber;
    } else {
      // Check for 00 prefix
      for (const [prefix, code] of Object.entries(
        PhoneNormalizer.COUNTRY_CODES
      )) {
        if (normalized.startsWith(prefix.replace(/^0+/, ''))) {
          // Check if starts with prefix without leading zeros
          const prefixDigits = prefix.replace(/^0+/, '');
          if (normalized.startsWith(prefix)) {
            countryCode = code;
            nationalNumber = normalized.substring(prefix.length);
            break;
          } else if (
            normalized.startsWith('00') &&
            normalized.substring(2).startsWith(prefixDigits)
          ) {
            countryCode = code;
            nationalNumber = normalized.substring(2 + prefixDigits.length);
            break;
          }
        }
      }

      // Check for 00 international prefix (handles 0041, 0049, etc.)
      if (!countryCode && normalized.startsWith('00')) {
        const afterPrefix = normalized.substring(2);

        // Check for known country codes after 00 prefix
        const knownPrefixes = [
          { code: '+41', prefix: '41' }, // Switzerland: 0041
          { code: '+49', prefix: '49' }, // Germany: 0049
          { code: '+33', prefix: '33' }, // France: 0033
          { code: '+39', prefix: '39' }, // Italy: 0039
          { code: '+423', prefix: '423' }, // Liechtenstein: 00423 (before +43)
          { code: '+43', prefix: '43' }, // Austria: 0043
          { code: '+44', prefix: '44' }, // UK: 0044
          { code: '+1', prefix: '1' }, // USA: 001
        ];

        for (const { code, prefix } of knownPrefixes) {
          if (afterPrefix.startsWith(prefix)) {
            countryCode = code;
            nationalNumber = afterPrefix.substring(prefix.length);
            break;
          }
        }

        if (!countryCode) {
          // Unknown country, assume first 2 digits are country code
          countryCode = '+' + afterPrefix.substring(0, 2);
          nationalNumber = afterPrefix.substring(2);
        }
      }

      // Check for single 0 prefix (national format)
      if (!countryCode && normalized.startsWith('0') && normalized.length > 1) {
        countryCode = this.defaultCountryCode;
        nationalNumber = normalized.substring(1);
      }

      // No prefix, assume default country
      if (!countryCode) {
        countryCode = this.defaultCountryCode;
        nationalNumber = normalized;
      }
    }

    // Remove any leading zeros from national number
    nationalNumber = nationalNumber.replace(/^0+/, '');

    // Validate length
    const totalDigits =
      countryCode.replace(/\D/g, '').length + nationalNumber.length;
    if (
      totalDigits < PhoneNormalizer.MIN_DIGITS ||
      totalDigits > PhoneNormalizer.MAX_DIGITS
    ) {
      // Return cleaned number even if invalid
      return countryCode + nationalNumber;
    }

    return countryCode + nationalNumber;
  }

  /**
   * Normalizes an array of phone numbers
   *
   * @param phones - Array of phone numbers
   * @returns Array of normalized phone numbers
   */
  normalizeAll(phones: string[]): string[] {
    return phones.map((phone) => this.normalize(phone));
  }

  /**
   * Normalizes and deduplicates an array of phone numbers
   *
   * @param phones - Array of phone numbers
   * @returns Array of unique normalized phone numbers
   */
  normalizeAllUnique(phones: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];

    for (const phone of phones) {
      const normalized = this.normalize(phone);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        result.push(normalized);
      }
    }

    return result;
  }

  /**
   * Checks if two phone numbers are equal after normalization
   *
   * @param phone1 - First phone number
   * @param phone2 - Second phone number
   * @returns True if phone numbers are equal after normalization
   */
  areEqual(phone1: string, phone2: string): boolean {
    return this.normalize(phone1) === this.normalize(phone2);
  }

  /**
   * Validates phone number format
   *
   * @param phone - Phone number to validate
   * @returns True if phone number has valid format
   */
  isValid(phone: string): boolean {
    if (!phone || typeof phone !== 'string') {
      return false;
    }

    const normalized = this.normalize(phone);
    if (!normalized) {
      return false;
    }

    const digits = normalized.replace(/\D/g, '');
    return (
      digits.length >= PhoneNormalizer.MIN_DIGITS &&
      digits.length <= PhoneNormalizer.MAX_DIGITS
    );
  }

  /**
   * Parses a phone number into components
   *
   * @param phone - Phone number to parse
   * @returns Parsed phone components
   */
  parse(phone: string): ParsedPhone {
    if (!phone || typeof phone !== 'string') {
      return {
        countryCode: '',
        nationalNumber: '',
        isValid: false,
      };
    }

    const extResult = this.extractExtension(phone);
    const normalized = this.normalize(extResult.number);

    if (!normalized) {
      return {
        countryCode: '',
        nationalNumber: '',
        extension: extResult.extension || undefined,
        isValid: false,
      };
    }

    // Extract country code from normalized E.164
    // Use known country codes for accurate parsing
    const digits = normalized.replace(/^\+/, '');
    let countryCode = '';
    let nationalNumber = digits;

    // Check against known country codes (longest first for proper matching)
    const knownCodes = [
      { code: '+41', prefix: '41' }, // Switzerland
      { code: '+49', prefix: '49' }, // Germany
      { code: '+33', prefix: '33' }, // France
      { code: '+39', prefix: '39' }, // Italy
      { code: '+423', prefix: '423' }, // Liechtenstein (before +43)
      { code: '+43', prefix: '43' }, // Austria
      { code: '+44', prefix: '44' }, // UK
      { code: '+1', prefix: '1' }, // USA/Canada
    ];

    for (const { code, prefix } of knownCodes) {
      if (digits.startsWith(prefix)) {
        countryCode = code;
        nationalNumber = digits.substring(prefix.length);
        break;
      }
    }

    // If no known code matched, assume first 2 digits are country code
    if (!countryCode && digits.length > 2) {
      countryCode = '+' + digits.substring(0, 2);
      nationalNumber = digits.substring(2);
    }

    if (!countryCode) {
      return {
        countryCode: '',
        nationalNumber: digits,
        extension: extResult.extension || undefined,
        isValid: false,
      };
    }

    return {
      countryCode,
      nationalNumber,
      extension: extResult.extension || undefined,
      isValid: this.isValid(phone),
    };
  }

  /**
   * Extracts country code from phone number
   *
   * @param phone - Phone number
   * @returns Country code with + prefix or empty string
   */
  extractCountryCode(phone: string): string {
    const parsed = this.parse(phone);
    return parsed.countryCode;
  }

  /**
   * Formats phone number for display
   *
   * @param phone - Phone number to format
   * @param format - Format style ('international' | 'national' | 'e164')
   * @returns Formatted phone number
   */
  format(
    phone: string,
    format: 'international' | 'national' | 'e164' = 'international'
  ): string {
    const normalized = this.normalize(phone);
    if (!normalized) {
      return phone;
    }

    const parsed = this.parse(phone);
    if (!parsed.isValid) {
      return normalized;
    }

    switch (format) {
      case 'e164':
        return normalized;

      case 'national':
        // Swiss format: 079 123 45 67
        if (parsed.countryCode === '+41') {
          const nat = '0' + parsed.nationalNumber;
          return this.formatSwissNational(nat);
        }
        return parsed.nationalNumber;

      case 'international':
      default:
        // International format: +41 79 123 45 67
        if (parsed.countryCode === '+41') {
          return `${parsed.countryCode} ${this.formatSwissNational(parsed.nationalNumber).substring(1)}`;
        }
        return normalized;
    }
  }

  /**
   * Parses phone with + prefix
   */
  private parseWithPlusPrefix(digits: string): {
    countryCode: string;
    nationalNumber: string;
  } {
    // Liechtenstein (3-digit code, must be checked before Austria +43)
    if (digits.startsWith('423')) {
      return {
        countryCode: '+423',
        nationalNumber: digits.substring(3),
      };
    }

    // Switzerland
    if (digits.startsWith('41')) {
      return {
        countryCode: '+41',
        nationalNumber: digits.substring(2),
      };
    }

    // Germany
    if (digits.startsWith('49')) {
      return {
        countryCode: '+49',
        nationalNumber: digits.substring(2),
      };
    }

    // France
    if (digits.startsWith('33')) {
      return {
        countryCode: '+33',
        nationalNumber: digits.substring(2),
      };
    }

    // Italy
    if (digits.startsWith('39')) {
      return {
        countryCode: '+39',
        nationalNumber: digits.substring(2),
      };
    }

    // Austria
    if (digits.startsWith('43')) {
      return {
        countryCode: '+43',
        nationalNumber: digits.substring(2),
      };
    }

    // UK
    if (digits.startsWith('44')) {
      return {
        countryCode: '+44',
        nationalNumber: digits.substring(2),
      };
    }

    // USA/Canada
    if (digits.startsWith('1')) {
      return {
        countryCode: '+1',
        nationalNumber: digits.substring(1),
      };
    }

    // Default: assume first 2 digits are country code
    if (digits.length > 2) {
      return {
        countryCode: '+' + digits.substring(0, 2),
        nationalNumber: digits.substring(2),
      };
    }

    return {
      countryCode: '+' + digits,
      nationalNumber: '',
    };
  }

  /**
   * Extracts extension from phone number
   */
  private extractExtension(phone: string): {
    number: string;
    extension: string;
  } {
    for (const pattern of PhoneNormalizer.EXTENSION_PATTERNS) {
      const match = phone.split(pattern);
      if (match.length > 1) {
        return {
          number: match[0].trim(),
          extension: match.slice(1).join('').trim(),
        };
      }
    }

    return { number: phone, extension: '' };
  }

  /**
   * Formats Swiss national number
   */
  private formatSwissNational(number: string): string {
    // Expected format: 0XX XXX XX XX
    const digits = number.replace(/\D/g, '');
    if (digits.length === 10 && digits.startsWith('0')) {
      return `${digits.substring(0, 3)} ${digits.substring(3, 6)} ${digits.substring(6, 8)} ${digits.substring(8, 10)}`;
    }
    if (digits.length === 9) {
      return `0${digits.substring(0, 2)} ${digits.substring(2, 5)} ${digits.substring(5, 7)} ${digits.substring(7, 9)}`;
    }
    return number;
  }
}
