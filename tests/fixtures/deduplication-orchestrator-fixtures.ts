/**
 * Test fixtures for DeduplicationOrchestrator integration tests
 *
 * Provides comprehensive real-world test data covering:
 * - Clean duplicates (exact matches)
 * - Fuzzy duplicates (typos, variations)
 * - Transitive duplicates (A=B, B=C chains)
 * - Near-misses (just below threshold)
 * - International data (Unicode, non-US phones)
 * - Edge cases (empty fields, null values, special characters)
 * - Company duplicates
 * - Large datasets for performance testing
 */

import type { Entity } from '../../src/types/kg';

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Create a Contact entity with default values
 */
export function createContact(
  id: string,
  overrides: Partial<Entity> = {}
): Entity {
  const now = new Date().toISOString();
  return {
    id,
    type: 'Contact',
    name: null,
    properties: {},
    confidence: 1.0,
    is_current: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides,
  };
}

/**
 * Create a Company entity with default values
 */
export function createCompany(
  id: string,
  overrides: Partial<Entity> = {}
): Entity {
  const now = new Date().toISOString();
  return {
    id,
    type: 'Company',
    name: null,
    properties: {},
    confidence: 1.0,
    is_current: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides,
  };
}

// ============================================================================
// SCENARIO 1: CLEAN DUPLICATES (Exact Matches)
// ============================================================================

/**
 * Exact duplicates - same email, name, phone
 * Expected: Should be merged into single cluster
 */
export const exactDuplicates: Entity[] = [
  createContact('contact-1-exact', {
    properties: {
      email: 'john.doe@example.com',
      first_name: 'John',
      last_name: 'Doe',
      phone: '+1-555-0100',
    },
  }),
  createContact('contact-2-exact', {
    properties: {
      email: 'john.doe@example.com',
      first_name: 'John',
      last_name: 'Doe',
      phone: '+1-555-0100',
    },
  }),
  createContact('contact-3-exact', {
    properties: {
      email: 'john.doe@example.com',
      first_name: 'John',
      last_name: 'Doe',
      phone: '+1-555-0100',
    },
  }),
];

/**
 * Email duplicates - same email, different other fields
 * Expected: Should be identified as duplicates (email match is strong)
 */
export const emailDuplicates: Entity[] = [
  createContact('contact-1-email', {
    properties: {
      email: 'alice.smith@company.com',
      first_name: 'Alice',
      last_name: 'Smith',
    },
  }),
  createContact('contact-2-email', {
    properties: {
      email: 'alice.smith@company.com',
      first_name: 'Alice',
      last_name: 'Smith-Jones', // Different last name
    },
  }),
];

/**
 * Phone duplicates - same phone, different email
 * Expected: May or may not be duplicates depending on other fields
 */
export const phoneDuplicates: Entity[] = [
  createContact('contact-1-phone', {
    properties: {
      email: 'bob@example.com',
      first_name: 'Bob',
      last_name: 'Johnson',
      phone: '+1-555-9999',
    },
  }),
  createContact('contact-2-phone', {
    properties: {
      email: 'robert.johnson@work.com',
      first_name: 'Robert',
      last_name: 'Johnson',
      phone: '+1-555-9999',
    },
  }),
];

// ============================================================================
// SCENARIO 2: FUZZY DUPLICATES (Typos and Variations)
// ============================================================================

/**
 * Name typos and variations
 * Expected: Should be detected with good similarity strategy
 */
export const fuzzyNameDuplicates: Entity[] = [
  createContact('contact-1-fuzzy', {
    properties: {
      email: 'catherine.miller@example.com',
      first_name: 'Catherine',
      last_name: 'Miller',
    },
  }),
  createContact('contact-2-fuzzy', {
    properties: {
      email: 'catherine.miller@example.com',
      first_name: 'Cathrine', // Typo: missing 'e'
      last_name: 'Miller',
    },
  }),
  createContact('contact-3-fuzzy', {
    properties: {
      email: 'cathy.miller@example.com', // Nickname
      first_name: 'Cathy',
      last_name: 'Miller',
    },
  }),
];

/**
 * Email variations (work vs personal)
 * Expected: Name similarity should catch these
 */
export const emailVariations: Entity[] = [
  createContact('contact-1-email-var', {
    properties: {
      email: 'david.chen@company.com',
      first_name: 'David',
      last_name: 'Chen',
      company: 'Company Inc',
    },
  }),
  createContact('contact-2-email-var', {
    properties: {
      email: 'david.chen@gmail.com', // Personal email
      first_name: 'David',
      last_name: 'Chen',
      company: 'Company Inc',
    },
  }),
];

/**
 * Phone formatting variations
 * Expected: Should normalize and match
 */
export const phoneFormatVariations: Entity[] = [
  createContact('contact-1-phone-fmt', {
    properties: {
      email: 'sarah.wilson@test.com',
      first_name: 'Sarah',
      last_name: 'Wilson',
      phone: '+1-555-1234',
    },
  }),
  createContact('contact-2-phone-fmt', {
    properties: {
      email: 'sarah.wilson@test.com',
      first_name: 'Sarah',
      last_name: 'Wilson',
      phone: '(555) 1234', // Different format
    },
  }),
  createContact('contact-3-phone-fmt', {
    properties: {
      email: 'sarah.wilson@test.com',
      first_name: 'Sarah',
      last_name: 'Wilson',
      phone: '555.1234', // Another format
    },
  }),
];

// ============================================================================
// SCENARIO 3: TRANSITIVE DUPLICATES (Chains)
// ============================================================================

/**
 * Simple transitive chain: A=B, B=C → A=B=C
 * Expected: All three should be in one cluster
 */
export const simpleTransitiveChain: Entity[] = [
  createContact('contact-A', {
    properties: {
      email: 'michael.brown@example.com',
      first_name: 'Michael',
      last_name: 'Brown',
    },
  }),
  createContact('contact-B', {
    properties: {
      email: 'michael.brown@example.com', // Matches A
      first_name: 'Michael',
      last_name: 'Brown',
      phone: '+1-555-7777',
    },
  }),
  createContact('contact-C', {
    properties: {
      email: 'm.brown@work.com', // Different email
      first_name: 'Michael',
      last_name: 'Brown',
      phone: '+1-555-7777', // Matches B
    },
  }),
];

/**
 * Complex transitive chain: A=B, B=C, C=D, D=E
 * Expected: All five should be in one cluster
 */
export const complexTransitiveChain: Entity[] = [
  createContact('contact-chain-1', {
    properties: {
      email: 'emily.davis@example.com',
      first_name: 'Emily',
      last_name: 'Davis',
    },
  }),
  createContact('contact-chain-2', {
    properties: {
      email: 'emily.davis@example.com', // Matches 1
      first_name: 'Emily',
      last_name: 'Davis',
      phone: '+1-555-2222',
    },
  }),
  createContact('contact-chain-3', {
    properties: {
      email: 'e.davis@company.com',
      first_name: 'Emily',
      last_name: 'Davis',
      phone: '+1-555-2222', // Matches 2
    },
  }),
  createContact('contact-chain-4', {
    properties: {
      email: 'e.davis@company.com', // Matches 3
      first_name: 'Emily',
      last_name: 'Davis-Smith', // Married name
    },
  }),
  createContact('contact-chain-5', {
    properties: {
      email: 'emily.smith@personal.com',
      first_name: 'Emily',
      last_name: 'Davis-Smith', // Matches 4
      phone: '+1-555-9876',
    },
  }),
];

/**
 * Multiple separate chains in same dataset
 * Expected: Two clusters, not one
 */
export const multipleSeparateChains: Entity[] = [
  // Chain 1: Alice
  createContact('alice-1', {
    properties: {
      email: 'alice@example.com',
      first_name: 'Alice',
      last_name: 'Anderson',
    },
  }),
  createContact('alice-2', {
    properties: {
      email: 'alice@example.com',
      first_name: 'Alice',
      last_name: 'Anderson',
    },
  }),
  // Chain 2: Bob
  createContact('bob-1', {
    properties: {
      email: 'bob@example.com',
      first_name: 'Bob',
      last_name: 'Bennett',
    },
  }),
  createContact('bob-2', {
    properties: {
      email: 'bob@example.com',
      first_name: 'Bob',
      last_name: 'Bennett',
    },
  }),
];

// ============================================================================
// SCENARIO 4: NEAR-MISSES (Just Below Threshold)
// ============================================================================

/**
 * High similarity but not quite duplicates
 * Expected: Should NOT be merged (below threshold)
 */
export const nearMisses: Entity[] = [
  createContact('near-miss-1', {
    properties: {
      email: 'james.smith@example.com',
      first_name: 'James',
      last_name: 'Smith',
      company: 'Company A',
    },
  }),
  createContact('near-miss-2', {
    properties: {
      email: 'james.jones@example.com', // Different last name in email
      first_name: 'James',
      last_name: 'Jones', // Different last name
      company: 'Company A',
    },
  }),
];

/**
 * Threshold boundary cases
 * Expected: Scores exactly at or near threshold
 */
export const thresholdBoundary: Entity[] = [
  createContact('threshold-1', {
    properties: {
      email: 'laura.white@example.com',
      first_name: 'Laura',
      last_name: 'White',
      phone: '+1-555-3333',
    },
  }),
  createContact('threshold-2', {
    properties: {
      email: 'laura.white@other.com', // Same name, different email
      first_name: 'Laura',
      last_name: 'White',
      phone: '+1-555-4444', // Different phone
    },
  }),
];

// ============================================================================
// SCENARIO 5: INTERNATIONAL DATA
// ============================================================================

/**
 * Unicode names (non-ASCII characters)
 * Expected: Should handle Unicode normalization
 */
export const unicodeNames: Entity[] = [
  createContact('unicode-1', {
    properties: {
      email: 'jose.garcia@example.com',
      first_name: 'José',
      last_name: 'García',
    },
  }),
  createContact('unicode-2', {
    properties: {
      email: 'jose.garcia@example.com',
      first_name: 'Jose', // Without accent
      last_name: 'Garcia', // Without accent
    },
  }),
];

/**
 * International phone numbers
 * Expected: Should normalize and compare correctly
 */
export const internationalPhones: Entity[] = [
  createContact('intl-phone-1', {
    properties: {
      email: 'maria.rodriguez@example.com',
      first_name: 'María',
      last_name: 'Rodríguez',
      phone: '+34-91-123-4567', // Spain
    },
  }),
  createContact('intl-phone-2', {
    properties: {
      email: 'maria.rodriguez@example.com',
      first_name: 'Maria',
      last_name: 'Rodriguez',
      phone: '+34911234567', // Same number, different format
    },
  }),
];

/**
 * Mixed international data
 */
export const mixedInternational: Entity[] = [
  createContact('intl-1', {
    properties: {
      email: 'yuki.tanaka@example.jp',
      first_name: '田中',
      last_name: '雪',
      phone: '+81-3-1234-5678', // Japan
    },
  }),
  createContact('intl-2', {
    properties: {
      email: 'yuki.tanaka@example.jp',
      first_name: 'Yuki',
      last_name: 'Tanaka',
      phone: '+81-3-1234-5678',
    },
  }),
];

// ============================================================================
// SCENARIO 6: EDGE CASES
// ============================================================================

/**
 * Empty and null fields
 * Expected: Should handle gracefully without crashing
 */
export const emptyFields: Entity[] = [
  createContact('empty-1', {
    properties: {
      email: '',
      first_name: '',
      last_name: '',
    },
  }),
  createContact('empty-2', {
    properties: {
      email: null,
      first_name: null,
      last_name: null,
    },
  }),
  createContact('empty-3', {
    properties: {}, // No fields at all
  }),
];

/**
 * Special characters in names
 * Expected: Should normalize and compare correctly
 */
export const specialCharacters: Entity[] = [
  createContact('special-1', {
    properties: {
      email: 'patrick.ohara@example.com',
      first_name: "Patrick",
      last_name: "O'Hara", // Apostrophe
    },
  }),
  createContact('special-2', {
    properties: {
      email: 'patrick.ohara@example.com',
      first_name: 'Patrick',
      last_name: 'OHara', // No apostrophe
    },
  }),
];

/**
 * Very long field values
 * Expected: Should handle without performance issues
 */
export const longFields: Entity[] = [
  createContact('long-1', {
    properties: {
      email: 'a'.repeat(100) + '@example.com',
      first_name: 'A'.repeat(200),
      last_name: 'B'.repeat(200),
      bio: 'Lorem ipsum '.repeat(1000), // Very long bio
    },
  }),
  createContact('long-2', {
    properties: {
      email: 'a'.repeat(100) + '@example.com',
      first_name: 'A'.repeat(200),
      last_name: 'B'.repeat(200),
      bio: 'Lorem ipsum '.repeat(1000),
    },
  }),
];

/**
 * Single entity (no pairs possible)
 */
export const singleEntity: Entity[] = [
  createContact('single-1', {
    properties: {
      email: 'lonely@example.com',
      first_name: 'Lonely',
      last_name: 'Contact',
    },
  }),
];

/**
 * All unique entities (no duplicates)
 */
export const allUnique: Entity[] = Array.from({ length: 10 }, (_, i) =>
  createContact(`unique-${i}`, {
    properties: {
      email: `user${i}@example.com`,
      first_name: `User${i}`,
      last_name: `Last${i}`,
    },
  })
);

/**
 * All duplicates (every entity is a duplicate of every other)
 */
export const allDuplicates: Entity[] = Array.from({ length: 5 }, (_, i) =>
  createContact(`duplicate-${i}`, {
    properties: {
      email: 'shared@example.com',
      first_name: 'Shared',
      last_name: 'Contact',
    },
  })
);

// ============================================================================
// SCENARIO 7: COMPANY DUPLICATES
// ============================================================================

/**
 * Company name variations
 * Expected: Should match on domain and name similarity
 */
export const companyNameVariations: Entity[] = [
  createCompany('company-1', {
    properties: {
      name: 'Acme Corporation',
      domain: 'acme.com',
      industry: 'Technology',
    },
  }),
  createCompany('company-2', {
    properties: {
      name: 'Acme Corp',
      domain: 'acme.com',
      industry: 'Technology',
    },
  }),
  createCompany('company-3', {
    properties: {
      name: 'Acme Inc.',
      domain: 'acme.com',
      industry: 'Technology',
    },
  }),
];

/**
 * Company domain duplicates
 * Expected: Domain is strong signal for companies
 */
export const companyDomainDuplicates: Entity[] = [
  createCompany('company-domain-1', {
    properties: {
      name: 'Google LLC',
      domain: 'google.com',
    },
  }),
  createCompany('company-domain-2', {
    properties: {
      name: 'Google Inc.',
      domain: 'google.com',
    },
  }),
];

/**
 * Company subsidiaries (should NOT be duplicates)
 * Expected: Different domains = different companies
 */
export const companySubsidiaries: Entity[] = [
  createCompany('parent-company', {
    properties: {
      name: 'BigCorp',
      domain: 'bigcorp.com',
    },
  }),
  createCompany('subsidiary-company', {
    properties: {
      name: 'BigCorp Subsidiary',
      domain: 'subsidiary.bigcorp.com', // Different domain
    },
  }),
];

// ============================================================================
// SCENARIO 8: PERFORMANCE TESTING
// ============================================================================

/**
 * Generate large dataset for performance testing
 */
export function generateLargeDataset(
  size: number,
  duplicateRate: number = 0.3
): Entity[] {
  const entities: Entity[] = [];
  const numDuplicates = Math.floor(size * duplicateRate);
  const numUnique = size - numDuplicates;

  // Generate unique entities
  for (let i = 0; i < numUnique; i++) {
    entities.push(
      createContact(`perf-unique-${i}`, {
        properties: {
          email: `user${i}@example.com`,
          first_name: `FirstName${i}`,
          last_name: `LastName${i}`,
          phone: `+1-555-${String(i).padStart(4, '0')}`,
        },
      })
    );
  }

  // Generate duplicates (pairs)
  for (let i = 0; i < numDuplicates / 2; i++) {
    const email = `duplicate${i}@example.com`;
    entities.push(
      createContact(`perf-dup-${i}-a`, {
        properties: {
          email,
          first_name: `Duplicate${i}`,
          last_name: 'User',
        },
      })
    );
    entities.push(
      createContact(`perf-dup-${i}-b`, {
        properties: {
          email,
          first_name: `Duplicate${i}`,
          last_name: 'User',
        },
      })
    );
  }

  return entities;
}

/**
 * Small dataset (10 entities)
 */
export const smallDataset = generateLargeDataset(10, 0.4);

/**
 * Medium dataset (100 entities)
 */
export const mediumDataset = generateLargeDataset(100, 0.3);

/**
 * Large dataset (1000 entities) - for stress testing
 */
export const largeDataset = generateLargeDataset(1000, 0.2);

// ============================================================================
// SCENARIO 9: BLOCKING KEY COLLISIONS
// ============================================================================

/**
 * Same blocking key but not duplicates
 * Expected: Should be compared but not matched
 */
export const blockingKeyCollisions: Entity[] = [
  createContact('collision-1', {
    properties: {
      email: 'john@example.com',
      first_name: 'John',
      last_name: 'Smith',
    },
  }),
  createContact('collision-2', {
    properties: {
      email: 'jane@example.com', // Same domain
      first_name: 'Jane',
      last_name: 'Doe', // Different name
    },
  }),
];

// ============================================================================
// SCENARIO 10: COMPLEX REAL-WORLD SCENARIO
// ============================================================================

/**
 * Complex real-world scenario with multiple duplicate groups
 * Expected: Multiple separate clusters
 */
export const complexRealWorldScenario: Entity[] = [
  // Group 1: John Smith (3 duplicates)
  createContact('john-1', {
    properties: {
      email: 'john.smith@company.com',
      first_name: 'John',
      last_name: 'Smith',
      company: 'Company Inc',
    },
  }),
  createContact('john-2', {
    properties: {
      email: 'john.smith@company.com',
      first_name: 'John',
      last_name: 'Smith',
      company: 'Company Inc',
      phone: '+1-555-1111',
    },
  }),
  createContact('john-3', {
    properties: {
      email: 'j.smith@company.com',
      first_name: 'John',
      last_name: 'Smith',
      company: 'Company Inc',
      phone: '+1-555-1111',
    },
  }),
  // Group 2: Sarah Johnson (2 duplicates)
  createContact('sarah-1', {
    properties: {
      email: 'sarah.johnson@test.com',
      first_name: 'Sarah',
      last_name: 'Johnson',
    },
  }),
  createContact('sarah-2', {
    properties: {
      email: 'sarah.johnson@test.com',
      first_name: 'Sarah',
      last_name: 'Johnson',
    },
  }),
  // Unique contacts (not duplicates)
  createContact('unique-a', {
    properties: {
      email: 'alice@other.com',
      first_name: 'Alice',
      last_name: 'Williams',
    },
  }),
  createContact('unique-b', {
    properties: {
      email: 'bob@other.com',
      first_name: 'Bob',
      last_name: 'Taylor',
    },
  }),
];

// ============================================================================
// EXPORT ALL SCENARIOS
// ============================================================================

export const allScenarios = {
  // Clean duplicates
  exactDuplicates,
  emailDuplicates,
  phoneDuplicates,

  // Fuzzy duplicates
  fuzzyNameDuplicates,
  emailVariations,
  phoneFormatVariations,

  // Transitive duplicates
  simpleTransitiveChain,
  complexTransitiveChain,
  multipleSeparateChains,

  // Near-misses
  nearMisses,
  thresholdBoundary,

  // International
  unicodeNames,
  internationalPhones,
  mixedInternational,

  // Edge cases
  emptyFields,
  specialCharacters,
  longFields,
  singleEntity,
  allUnique,
  allDuplicates,

  // Companies
  companyNameVariations,
  companyDomainDuplicates,
  companySubsidiaries,

  // Performance
  smallDataset,
  mediumDataset,
  largeDataset,

  // Blocking
  blockingKeyCollisions,

  // Complex
  complexRealWorldScenario,
};
