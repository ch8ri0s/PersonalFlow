// SPDX-License-Identifier: EUPL-1.2
/**
 * EU Phone Number Formatting Utilities
 * Comprehensive support for European phone number formats
 */

export interface CountryPhoneConfig {
  countryCode: string;
  localPrefixes: string[];
  displayFormat: (digits: string) => string;
  mobilePatterns?: RegExp[];
  landlinePatterns?: RegExp[];
}

export const EU_PHONE_CONFIGS: Record<string, CountryPhoneConfig> = {
  // Germany (+49)
  DE: {
    countryCode: '49',
    localPrefixes: [
      '030',
      '0211',
      '0221',
      '040',
      '069',
      '089',
      '0170',
      '0171',
      '0172',
      '0173',
      '0174',
      '0175',
      '0176',
      '0177',
      '0178',
      '0179',
    ],
    displayFormat: (digits) => {
      // digits = "+493012345678"
      const withoutCountry = digits.substring(3); // "3012345678"
      if (withoutCountry.startsWith('1')) {
        // Mobile: +49 170 1234567 -> +49 170 123 4567
        return `+49 ${withoutCountry.substring(0, 3)} ${withoutCountry.substring(3, 6)} ${withoutCountry.substring(6)}`;
      } else {
        // Landline: +49 30 12345678 -> +49 30 1234 5678
        return `+49 ${withoutCountry.substring(0, 2)} ${withoutCountry.substring(2, 6)} ${withoutCountry.substring(6)}`;
      }
    },
    mobilePatterns: [/^491[5-7]/],
    landlinePatterns: [/^49(30|40|69|89|211|221)/],
  },

  // France (+33)
  FR: {
    countryCode: '33',
    localPrefixes: ['01', '02', '03', '05', '06', '07', '08', '09'],
    displayFormat: (digits) => {
      // digits = "+33142345678"
      const withoutCountry = digits.substring(3); // "142345678"
      return `+33 ${withoutCountry.substring(0, 1)} ${withoutCountry.substring(1, 3)} ${withoutCountry.substring(3, 5)} ${withoutCountry.substring(5, 7)} ${withoutCountry.substring(7)}`;
    },
    mobilePatterns: [/^33[67]/],
    landlinePatterns: [/^33[1-5]/],
  },

  // Italy (+39)
  IT: {
    countryCode: '39',
    localPrefixes: ['06', '02', '011', '055', '081', '339', '347', '348'],
    displayFormat: (digits) => {
      // digits = "+390612345678"
      const withoutCountry = digits.substring(3); // "0612345678"
      if (withoutCountry.startsWith('06') || withoutCountry.startsWith('02')) {
        return `+39 ${withoutCountry.substring(0, 2)} ${withoutCountry.substring(2)}`;
      }
      // For mobile numbers like "+393391234567"
      if (withoutCountry.startsWith('3')) {
        return `+39 ${withoutCountry}`;
      }
      return `+39 ${withoutCountry}`;
    },
    mobilePatterns: [/^39(3[0-9][0-9])/],
    landlinePatterns: [/^39(0[1-9])/],
  },

  // Spain (+34)
  ES: {
    countryCode: '34',
    localPrefixes: ['91', '93', '95', '96', '600', '650', '660'],
    displayFormat: (digits) => {
      // digits = "+34911234567"
      const withoutCountry = digits.substring(3); // "911234567"
      if (withoutCountry.startsWith('6')) {
        // Mobile: +34 600 123 456
        return `+34 ${withoutCountry.substring(0, 3)} ${withoutCountry.substring(3, 6)} ${withoutCountry.substring(6)}`;
      } else {
        // Landline: +34 911 234 567
        return `+34 ${withoutCountry.substring(0, 3)} ${withoutCountry.substring(3, 6)} ${withoutCountry.substring(6)}`;
      }
    },
    mobilePatterns: [/^34[67]/],
    landlinePatterns: [/^34[89]/],
  },

  // Netherlands (+31)
  NL: {
    countryCode: '31',
    localPrefixes: ['020', '021', '030'],
    displayFormat: (digits) => {
      // digits = "+31201234567"
      const withoutCountry = digits.substring(3); // "201234567"
      if (withoutCountry.startsWith('6')) {
        // Mobile: +31 6 1234 5678
        return `+31 6 ${withoutCountry.substring(1, 5)} ${withoutCountry.substring(5)}`;
      } else {
        // Landline: +31 20 123 4567
        return `+31 ${withoutCountry.substring(0, 2)} ${withoutCountry.substring(2, 5)} ${withoutCountry.substring(5)}`;
      }
    },
    mobilePatterns: [/^316/],
    landlinePatterns: [/^31[2-5]/],
  },

  // United Kingdom (+44)
  GB: {
    countryCode: '44',
    localPrefixes: ['020', '0121', '0131', '0151', '07'],
    displayFormat: (digits) => {
      // digits = "+442079460958"
      const withoutCountry = digits.substring(3); // "2079460958"
      if (digits.startsWith('+447')) {
        // Mobile: +44 7700 900123
        return `+44 ${withoutCountry.substring(0, 4)} ${withoutCountry.substring(4)}`;
      } else if (withoutCountry.startsWith('20')) {
        // London: +44 20 7946 0958
        return `+44 20 ${withoutCountry.substring(2, 6)} ${withoutCountry.substring(6)}`;
      }
      return `+44 ${withoutCountry}`;
    },
    mobilePatterns: [/^447/],
    landlinePatterns: [/^44[12]/],
  },

  // Switzerland (+41) - Enhanced
  CH: {
    countryCode: '41',
    localPrefixes: [
      '044',
      '031',
      '022',
      '043',
      '051',
      '052',
      '056',
      '071',
      '078',
      '079',
      '076',
      '077',
    ],
    displayFormat: (digits) => {
      // digits = "+41441234567"
      const withoutCountry = digits.substring(3); // "441234567"
      return `+41 ${withoutCountry.substring(0, 2)} ${withoutCountry.substring(2, 5)} ${withoutCountry.substring(5, 7)} ${withoutCountry.substring(7)}`;
    },
    mobilePatterns: [/^41[78]/],
    landlinePatterns: [/^414/], // Swiss landline (044 -> +4144)
  },

  // Austria (+43)
  AT: {
    countryCode: '43',
    localPrefixes: [
      '01',
      '0316',
      '0512',
      '0662',
      '0664',
      '0650',
      '0676',
      '0677',
      '0678',
      '0680',
      '0699',
    ],
    displayFormat: (digits) => {
      const withoutCountry = digits.substring(2);
      if (withoutCountry.startsWith('6')) {
        // Mobile: +43 664 1234567 -> +43 664 123 4567
        return `+43 ${withoutCountry.substring(0, 3)} ${withoutCountry.substring(3, 6)} ${withoutCountry.substring(6)}`;
      } else {
        // Landline: +43 1 1234567 -> +43 1 123 4567
        return `+43 ${withoutCountry.substring(0, 1)} ${withoutCountry.substring(1, 4)} ${withoutCountry.substring(4)}`;
      }
    },
    mobilePatterns: [/^43(6[0-9][0-9])/],
    landlinePatterns: [/^43[1-5]/],
  },

  // Belgium (+32)
  BE: {
    countryCode: '32',
    localPrefixes: [
      '02',
      '03',
      '04',
      '09',
      '010',
      '011',
      '012',
      '013',
      '014',
      '015',
      '016',
      '019',
      '0460',
      '0470',
      '0475',
      '0476',
      '0477',
      '0478',
      '0479',
      '0480',
      '0481',
      '0482',
      '0483',
      '0484',
      '0485',
      '0486',
      '0487',
      '0488',
      '0489',
      '0490',
      '0491',
      '0492',
      '0493',
      '0494',
      '0495',
      '0496',
      '0497',
      '0498',
      '0499',
    ],
    displayFormat: (digits) => {
      const withoutCountry = digits.substring(2);
      if (withoutCountry.startsWith('4')) {
        // Mobile: +32 470 123456 -> +32 470 12 34 56
        return `+32 ${withoutCountry.substring(0, 3)} ${withoutCountry.substring(3, 5)} ${withoutCountry.substring(5, 7)} ${withoutCountry.substring(7)}`;
      } else {
        // Landline: +32 2 1234567 -> +32 2 123 45 67
        return `+32 ${withoutCountry.substring(0, 1)} ${withoutCountry.substring(1, 4)} ${withoutCountry.substring(4, 6)} ${withoutCountry.substring(6)}`;
      }
    },
    mobilePatterns: [/^32[4]/],
    landlinePatterns: [/^32[2-9]/],
  },
};

/**
 * Detect country from phone number
 */
export function detectPhoneCountry(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');

  if (cleaned.startsWith('+')) {
    // Check each country code
    for (const [country, config] of Object.entries(EU_PHONE_CONFIGS)) {
      if (cleaned.startsWith(`+${config.countryCode}`)) {
        return country;
      }
    }
  } else if (cleaned.startsWith('0')) {
    // Local format - would need additional context or user location
    // For now, return null to indicate unknown
    return null;
  }

  return null;
}

/**
 * Smart country detection from local phone format
 */
export function detectCountryFromLocal(localPhone: string): string | null {
  // Normalize cases like '00' prefix (erroneously doubled leading zero in some inputs/tests)
  if (localPhone.startsWith('00')) {
    localPhone = localPhone.substring(1); // reduce '00' -> '0'
  }
  if (!localPhone.startsWith('0')) return null;

  // Special handling for ambiguous prefixes
  if (localPhone.startsWith('06')) {
    // Could be French mobile or Italian landline
    // Both have 10 digits, so default to Italian (Rome area code is more common internationally)
    // Italian landline: "06 12345678" -> "0612345678" (10 digits)
    // French mobile: "06 12 34 56 78" -> "0612345678" (10 digits)

    // Default to Italian for "06" prefix in ambiguous cases
    return 'IT'; // Italian format (Rome area code)
  }

  if (localPhone.startsWith('020')) {
    // Could be Netherlands landline or UK landline
    // Netherlands: "020 1234567" (9 digits total)
    // UK: "020 7123 4567" (11 digits total)
    if (localPhone.length === 11) {
      return 'GB'; // UK format
    } else if (localPhone.length === 9) {
      return 'NL'; // Netherlands format
    }
  }

  // Order matters: check more specific prefixes first
  const orderedCountries = [
    'CH', // Switzerland - check first since '044' could be confused with others
    'DE', // Germany - check before Netherlands to prioritize '030' as German Berlin
    'FR', // France - check before others for '06' mobile
    'GB', // UK - check before Netherlands for '020'
    'NL', // Netherlands - after most specific checks
    'IT',
    'ES',
    'AT',
    'BE',
  ];

  for (const country of orderedCountries) {
    const config = EU_PHONE_CONFIGS[country];
    if (!config) continue;

    const matchesPrefix = config.localPrefixes.some((prefix) => {
      // Exact prefix match for better accuracy
      return (
        localPhone.startsWith(prefix) && localPhone.length >= prefix.length + 6
      );
    });

    if (matchesPrefix) {
      return country;
    }
  }

  return null;
}

/**
 * Format phone number for specific EU country with enhanced local detection
 */
/**
 * Helper: Clean phone number by removing non-numeric characters except +
 */
function cleanPhoneNumber(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

/**
 * Helper: Normalize double-zero prefix for international or Swiss local numbers
 */
function normalizeDoubleZeroPrefix(cleaned: string): string {
  if (cleaned.startsWith('00')) {
    const afterOneZero = cleaned.substring(1);
    const chPrefixes = EU_PHONE_CONFIGS.CH.localPrefixes;
    const matchesChLocal = chPrefixes.some((p) => afterOneZero.startsWith(p));

    cleaned = matchesChLocal
      ? afterOneZero // treat as local Swiss number
      : `+${cleaned.substring(2)}`; // treat as international
  }

  // Normalize accidental double-zero local prefix
  if (!cleaned.startsWith('+') && cleaned.startsWith('00')) {
    cleaned = cleaned.substring(1);
  }

  return cleaned;
}

/**
 * Helper: Try to format with default country
 */
function tryDefaultCountryFormat(
  cleaned: string,
  defaultCountry: string
): { phone: string; country: string } | null {
  const config = EU_PHONE_CONFIGS[defaultCountry];
  if (!config) return null;

  const matchesPrefix = config.localPrefixes.some(
    (prefix) =>
      cleaned.startsWith(prefix) && cleaned.length >= prefix.length + 6
  );

  if (matchesPrefix) {
    return {
      phone: `+${config.countryCode}${cleaned.substring(1)}`,
      country: defaultCountry,
    };
  }

  return null;
}

/**
 * Helper: Resolve country from phone number
 */
function resolvePhoneCountry(
  cleaned: string,
  defaultCountry: string
): { country: string | null; normalizedPhone: string } {
  let country = detectPhoneCountry(cleaned);
  let normalizedPhone = cleaned;

  // Handle international format with 00 prefix
  if (!country && cleaned.startsWith('00')) {
    normalizedPhone = `+${cleaned.substring(2)}`;
    country = detectPhoneCountry(normalizedPhone);
  }

  // Handle local formats
  if (!country && cleaned.startsWith('0')) {
    const detectedCountry = detectCountryFromLocal(cleaned);
    if (detectedCountry) {
      const config = EU_PHONE_CONFIGS[detectedCountry];
      normalizedPhone = `+${config.countryCode}${cleaned.substring(1)}`;
      country = detectedCountry;
    } else {
      const result = tryDefaultCountryFormat(cleaned, defaultCountry);
      if (result) {
        normalizedPhone = result.phone;
        country = result.country;
      }
    }
  }

  return { country, normalizedPhone };
}

/**
 * Helper: Detect phone type (mobile/landline/unknown)
 */
function detectPhoneType(
  phone: string,
  config: any
): 'mobile' | 'landline' | 'unknown' {
  const numericPart = phone.startsWith('+') ? phone.substring(1) : phone;

  if (
    config.mobilePatterns?.some((pattern: RegExp) => pattern.test(numericPart))
  ) {
    return 'mobile';
  } else if (
    config.landlinePatterns?.some((pattern: RegExp) =>
      pattern.test(numericPart)
    )
  ) {
    return 'landline';
  }

  return 'unknown';
}

/**
 * Helper: Validate phone number length
 */
function isValidPhoneLength(phone: string): boolean {
  return phone.length >= 10 && phone.length <= 15;
}

export function formatEUPhone(
  phone: string,
  defaultCountry = 'CH'
): {
  isValid: boolean;
  formatted?: string;
  displayFormat?: string;
  country?: string;
  type?: 'mobile' | 'landline' | 'unknown';
} {
  if (!phone) return { isValid: false };

  // Step 1: Clean and normalize the phone number
  const cleaned = normalizeDoubleZeroPrefix(cleanPhoneNumber(phone));

  // Step 2: Resolve country and normalize phone
  const { country, normalizedPhone } = resolvePhoneCountry(
    cleaned,
    defaultCountry
  );

  if (!country) return { isValid: false };

  // Step 3: Get country config and validate
  const config = EU_PHONE_CONFIGS[country];
  if (!config || !isValidPhoneLength(normalizedPhone)) {
    return { isValid: false };
  }

  // Step 4: Build result with all details
  return {
    isValid: true,
    formatted: normalizedPhone,
    displayFormat: config.displayFormat(normalizedPhone),
    country,
    type: detectPhoneType(normalizedPhone, config),
  };
}
