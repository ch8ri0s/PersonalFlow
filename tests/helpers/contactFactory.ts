/**
 * Test Data Factory for Contact Creation Workflow
 * Provides factory functions for creating test data with sensible defaults
 */

export interface ContactInput {
  firstName: string;
  lastName: string;
  emails: Array<{ value: string; isPrimary: boolean }>;
  phones: Array<{ value: string; isPrimary: boolean }>;
  company?: string;
  jobTitle?: string;
  notes?: string;
}

export interface DuplicateContact {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  confidence: number;
  matchReason: string;
  analysisMethod: 'vector' | 'fuzzy' | 'llm' | 'exact';
}

/**
 * Creates a contact input object with sensible defaults
 */
export const createContactInput = (overrides?: Partial<ContactInput>): ContactInput => ({
  firstName: 'John',
  lastName: 'Doe',
  emails: [{ value: 'john.doe@example.com', isPrimary: true }],
  phones: [{ value: '+15551234567', isPrimary: true }],
  company: 'Acme Corp',
  jobTitle: 'Engineer',
  notes: '',
  ...overrides
});

/**
 * Creates a duplicate contact with specified confidence level
 */
export const createDuplicateContact = (confidence: number, overrides?: Partial<DuplicateContact>): DuplicateContact => ({
  id: `contact-${crypto.randomUUID()}`,
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+15551234567',
  company: 'Acme Corp',
  jobTitle: 'Engineer',
  confidence,
  matchReason: confidence >= 95 ? 'exact_match' : confidence >= 70 ? 'email_match' : 'name_similarity',
  analysisMethod: confidence >= 95 ? 'exact' : confidence >= 70 ? 'vector' : 'fuzzy',
  ...overrides
});

/**
 * Creates a contact with Unicode name variations
 */
export const createUnicodeContact = (nameType: 'spanish' | 'chinese' | 'arabic' | 'mixed'): ContactInput => {
  const names = {
    spanish: { firstName: 'José', lastName: 'García' },
    chinese: { firstName: '李', lastName: '明' },
    arabic: { firstName: 'محمد', lastName: 'أحمد' },
    mixed: { firstName: 'José', lastName: '李明-García' }
  };

  return createContactInput({
    ...names[nameType],
    emails: [{ value: `${nameType}@example.com`, isPrimary: true }]
  });
};

/**
 * Creates a contact with special characters in name
 */
export const createSpecialCharContact = (variation: 'apostrophe' | 'hyphen' | 'space'): ContactInput => {
  const names = {
    apostrophe: { firstName: "O'Brien", lastName: "D'Angelo" },
    hyphen: { firstName: 'Mary-Jane', lastName: 'Smith-Jones' },
    space: { firstName: 'Jean Claude', lastName: 'Van Damme' }
  };

  return createContactInput(names[variation]);
};

/**
 * Creates a contact with email variations
 */
export const createEmailVariationContact = (variation: 'dots' | 'plus' | 'subdomain'): ContactInput => {
  const emails = {
    dots: [{ value: 'john.doe@example.com', isPrimary: true }],
    plus: [{ value: 'john.doe+work@example.com', isPrimary: true }],
    subdomain: [{ value: 'john.doe@mail.example.com', isPrimary: true }]
  };

  return createContactInput({ emails: emails[variation] });
};

/**
 * Creates a contact with multiple emails/phones
 */
export const createMultiContactMethodContact = (): ContactInput => {
  return createContactInput({
    emails: [
      { value: 'john.doe@work.com', isPrimary: true },
      { value: 'john.doe@personal.com', isPrimary: false },
      { value: 'jdoe@example.com', isPrimary: false }
    ],
    phones: [
      { value: '+15551234567', isPrimary: true },
      { value: '+15559876543', isPrimary: false }
    ]
  });
};

/**
 * Creates a minimal contact (only required fields)
 */
export const createMinimalContact = (): ContactInput => ({
  firstName: 'Jane',
  lastName: 'Smith',
  emails: [],
  phones: []
});

/**
 * Creates an empty/invalid contact for error testing
 */
export const createInvalidContact = (errorType: 'empty-name' | 'invalid-email' | 'invalid-phone'): Partial<ContactInput> => {
  switch (errorType) {
    case 'empty-name':
      return { firstName: '', lastName: '', emails: [], phones: [] };
    case 'invalid-email':
      return createContactInput({ emails: [{ value: 'not-an-email', isPrimary: true }] });
    case 'invalid-phone':
      return createContactInput({ phones: [{ value: 'abc123', isPrimary: true }] });
    default:
      return {};
  }
};

/**
 * Creates a contact with international phone format
 */
export const createInternationalPhoneContact = (country: 'us' | 'uk' | 'japan' | 'brazil'): ContactInput => {
  const phones = {
    us: '+15551234567',
    uk: '+442012345678',
    japan: '+81312345678',
    brazil: '+5511987654321'
  };

  return createContactInput({
    phones: [{ value: phones[country], isPrimary: true }]
  });
};

/**
 * Creates a contact with name variations (nicknames)
 */
export const createNameVariationContact = (variation: 'bob-robert' | 'liz-elizabeth' | 'jim-james'): ContactInput => {
  const names = {
    'bob-robert': { firstName: 'Bob', lastName: 'Johnson' },
    'liz-elizabeth': { firstName: 'Liz', lastName: 'Taylor' },
    'jim-james': { firstName: 'Jim', lastName: 'Morrison' }
  };

  return createContactInput(names[variation]);
};

/**
 * Creates a contact with company name variations
 */
export const createCompanyVariationContact = (variation: 'acronym' | 'full' | 'informal'): ContactInput => {
  const companies = {
    acronym: 'IBM',
    full: 'International Business Machines',
    informal: 'IBM Corp'
  };

  return createContactInput({ company: companies[variation] });
};

/**
 * Creates a malicious contact input for security testing
 */
export const createMaliciousContact = (attackType: 'xss' | 'sql' | 'path-traversal'): Partial<ContactInput> => {
  const attacks = {
    xss: {
      firstName: '<script>alert("XSS")</script>',
      lastName: '<img src=x onerror=alert(1)>',
      notes: '<svg/onload=alert(1)>'
    },
    sql: {
      firstName: "'; DROP TABLE entities; --",
      lastName: "' UNION SELECT * FROM entities--",
      company: "admin'--"
    },
    'path-traversal': {
      firstName: '../../../etc/passwd',
      lastName: '..\\..\\..\\windows\\system32\\config\\sam',
      notes: '%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd'
    }
  };

  return createContactInput(attacks[attackType] as Partial<ContactInput>);
};

/**
 * Creates a very long contact for boundary testing
 */
export const createLongContact = (): ContactInput => {
  return createContactInput({
    firstName: 'A'.repeat(255),
    lastName: 'B'.repeat(255),
    notes: 'C'.repeat(10000),
    company: 'D'.repeat(500)
  });
};

/**
 * Creates a batch of contacts for concurrent testing
 */
export const createContactBatch = (count: number): ContactInput[] => {
  return Array.from({ length: count }, (_, i) =>
    createContactInput({
      firstName: `User${i}`,
      lastName: `Test${i}`,
      emails: [{ value: `user${i}@example.com`, isPrimary: true }]
    })
  );
};

/**
 * Creates a deduplication result object
 */
export const createDeduplicationResult = (
  hasDuplicates: boolean,
  confidence: number,
  duplicates: DuplicateContact[] = []
) => ({
  hasDuplicates,
  confidence,
  possibleDuplicates: duplicates,
  reasoning: hasDuplicates ? 'Potential duplicate detected based on email match' : 'No duplicates found',
  analysisDetails: {
    emailMatches: duplicates.length,
    nameMatches: duplicates.filter(d => d.confidence >= 70).length,
    phoneMatches: duplicates.filter(d => d.phone).length,
    overallScore: confidence
  }
});
