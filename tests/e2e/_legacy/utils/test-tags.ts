/**
 * Test Tagging System for PersonalFlow E2E Tests
 *
 * This module provides a standardized tagging system for filtering E2E tests
 * in CI/CD pipelines and local development.
 *
 * Usage in test files:
 * ```typescript
 * import { Tags, tagged } from './utils/test-tags';
 *
 * test.describe(`Contact CRUD ${Tags.SMOKE} ${Tags.CONTACT}`, () => {
 *   test(`should create a contact ${Tags.SMOKE}`, async () => {
 *     // ...
 *   });
 * });
 *
 * // Or using the helper function:
 * test.describe(tagged('Contact CRUD', Tags.SMOKE, Tags.CONTACT), () => {
 *   // ...
 * });
 * ```
 *
 * Running tagged tests:
 * ```bash
 * # Run only smoke tests
 * npm run test:e2e:smoke
 * # OR
 * npm run test:e2e -- --grep @smoke
 *
 * # Run regression excluding slow tests
 * npm run test:e2e:regression
 * # OR
 * npm run test:e2e -- --grep @regression --grep-invert @slow
 *
 * # Run contact-related smoke tests
 * npm run test:e2e -- --grep "@smoke.*@contact|@contact.*@smoke"
 *
 * # Using environment variables
 * TEST_TAGS="@smoke" npm run test:e2e
 * TEST_TAGS_EXCLUDE="@slow" npm run test:e2e
 * ```
 */

/**
 * Standard test tags for filtering E2E tests
 */
export const Tags = {
  /**
   * Critical path tests that run on every PR (target: < 5 minutes total)
   * Use for: login, basic CRUD, navigation, essential workflows
   */
  SMOKE: '@smoke',

  /**
   * Full regression suite, typically run nightly or before releases
   * Use for: comprehensive coverage, edge cases, complex workflows
   */
  REGRESSION: '@regression',

  /**
   * Marker for all E2E tests (default category)
   * Use for: general E2E test identification
   */
  E2E: '@e2e',

  /**
   * Contact-related tests (CRUD, deduplication, enhancement, etc.)
   * Use for: filtering tests related to contact functionality
   */
  CONTACT: '@contact',

  /**
   * Company-related tests (CRUD, enrichment, associations)
   * Use for: filtering tests related to company functionality
   */
  COMPANY: '@company',

  /**
   * Tests that take > 30 seconds to complete
   * Use for: excluding slow tests from quick CI runs
   * Should be combined with other tags (e.g., @regression @slow)
   */
  SLOW: '@slow',

  /**
   * Settings and configuration tests
   * Use for: preferences, integrations, privacy settings
   */
  SETTINGS: '@settings',

  /**
   * Integration tests with external services
   * Use for: Gmail, Apple Contacts, AI providers
   */
  INTEGRATION: '@integration',

  /**
   * Import/export workflow tests
   * Use for: CSV import, bulk operations, data migration
   */
  IMPORT: '@import',

  /**
   * Search and filter functionality tests
   * Use for: semantic search, filtering, sorting
   */
  SEARCH: '@search',

  /**
   * Network/relationship graph tests
   * Use for: relationship visualization, graph operations
   */
  NETWORK: '@network',

  /**
   * AI/Intelligence feature tests
   * Use for: duplicate detection, enrichment, recommendations
   */
  INTELLIGENCE: '@intelligence',

  /**
   * Performance-sensitive tests
   * Use for: tests that validate performance requirements
   */
  PERFORMANCE: '@performance',

  /**
   * Tests that require specific environment setup
   * Use for: tests needing special database state or external services
   */
  SETUP_REQUIRED: '@setup-required',
} as const;

/**
 * Type representing all available tag values
 */
export type TestTag = (typeof Tags)[keyof typeof Tags];

/**
 * Helper function to create a tagged test name
 *
 * @param name - The base test name
 * @param tags - One or more tags to append to the name
 * @returns The test name with tags appended
 *
 * @example
 * ```typescript
 * test.describe(tagged('Contact CRUD', Tags.SMOKE, Tags.CONTACT), () => {
 *   test(tagged('should create contact', Tags.SMOKE), async () => {
 *     // ...
 *   });
 * });
 * ```
 */
export function tagged(name: string, ...tags: TestTag[]): string {
  if (tags.length === 0) {
    return name;
  }
  return `${name} ${tags.join(' ')}`;
}

/**
 * Helper function to check if a tag matches the current filter
 * Useful for conditional test setup/teardown
 *
 * @param tag - The tag to check
 * @returns true if the tag is included in the current TEST_TAGS filter
 */
export function isTagActive(tag: TestTag): boolean {
  const testTags = process.env.TEST_TAGS;
  if (!testTags) {
    return true; // No filter means all tags are active
  }
  return new RegExp(tag).test(testTags);
}

/**
 * Helper function to check if a tag is excluded
 *
 * @param tag - The tag to check
 * @returns true if the tag is in the TEST_TAGS_EXCLUDE filter
 */
export function isTagExcluded(tag: TestTag): boolean {
  const excludeTags = process.env.TEST_TAGS_EXCLUDE;
  if (!excludeTags) {
    return false; // No exclusion filter
  }
  return new RegExp(tag).test(excludeTags);
}

/**
 * Recommended tag combinations for common scenarios
 */
export const TagCombinations = {
  /** Quick CI checks - smoke tests only */
  CI_QUICK: [Tags.SMOKE],

  /** PR validation - smoke + contact + company basics */
  PR_VALIDATION: [Tags.SMOKE, Tags.CONTACT, Tags.COMPANY],

  /** Nightly regression - everything except slow */
  NIGHTLY: [Tags.REGRESSION],
  NIGHTLY_EXCLUDE: [Tags.SLOW],

  /** Full regression - absolutely everything */
  FULL_REGRESSION: [Tags.REGRESSION, Tags.SLOW],

  /** Contact feature tests */
  CONTACT_SUITE: [Tags.CONTACT, Tags.INTELLIGENCE],

  /** Company feature tests */
  COMPANY_SUITE: [Tags.COMPANY],

  /** Integration tests (may need external services) */
  INTEGRATION_SUITE: [Tags.INTEGRATION],
} as const;

/**
 * Documentation for CI/CD integration
 *
 * GitHub Actions example:
 * ```yaml
 * jobs:
 *   smoke-tests:
 *     runs-on: ubuntu-latest
 *     steps:
 *       - uses: actions/checkout@v4
 *       - name: Run smoke tests
 *         run: npm run test:e2e:smoke
 *
 *   regression-tests:
 *     runs-on: ubuntu-latest
 *     if: github.event_name == 'schedule'
 *     steps:
 *       - uses: actions/checkout@v4
 *       - name: Run regression tests
 *         run: npm run test:e2e:regression
 * ```
 *
 * GitLab CI example:
 * ```yaml
 * smoke-tests:
 *   stage: test
 *   script:
 *     - npm run test:e2e:smoke
 *   rules:
 *     - if: $CI_PIPELINE_SOURCE == "merge_request_event"
 *
 * regression-tests:
 *   stage: test
 *   script:
 *     - npm run test:e2e:regression
 *   rules:
 *     - if: $CI_PIPELINE_SOURCE == "schedule"
 * ```
 */
