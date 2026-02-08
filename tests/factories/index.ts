/**
 * Test Factories - Unified Barrel Export
 *
 * Consolidated exports for all test data factories in PersonalFlow.
 * Provides a single import point for test data creation across the test suite.
 *
 * ARCHITECTURE:
 * - Primary Pattern: Use Builder classes for complex, fluent data creation
 * - Quick Factories: Use factory functions for simple, one-off scenarios
 * - Presets: Use preset collections for common test scenarios
 *
 * @example
 * // Import builders for complex scenarios
 * import { ContactBuilder, CompanyBuilder } from './factories';
 * const contact = new ContactBuilder().withName('John', 'Doe').build();
 *
 * @example
 * // Import quick factories for simple cases
 * import { createBasicContact, createContactWithEmail } from './factories';
 * const contact = createBasicContact({ first_name: 'Jane' });
 *
 * @example
 * // Import presets for common scenarios
 * import { ContactPresets } from './factories';
 * const fullContact = ContactPresets.comprehensive();
 */

// ============================================================================
// CONTACT FACTORIES (Primary Module)
// ============================================================================

// Builder (Primary Pattern)
export { ContactBuilder, createTestContact } from './contact';

// Quick Factory Functions
export {
  createBasicContact,
  createContactWithEmail,
  createContactWithPhone,
  createContactWithCompany,
  createFullContact,
  createBulkContacts,
} from './contact';

// Contact Methods
export {
  createContactEmail,
  createContactPhone,
  createContactAddress,
  createContactMeetingId,
  createContactCompany,
} from './contact';

// Frontend/Workflow Factories
export {
  createContactInput,
  createDuplicateContact,
  createContactBatch,
  createDeduplicationResult,
} from './contact';

// Specialized Collections
export {
  ContactPresets,
  SpecialNameContacts,
  EmailVariationContacts,
  InternationalPhoneContacts,
  SecurityTestContacts,
} from './contact';

// Backward Compatibility (Deprecated - use modern patterns above)
export {
  createUnicodeContact,
  createSpecialCharContact,
  createEmailVariationContact,
  createMultiContactMethodContact,
  createMinimalContact,
  createInvalidContact,
  createInternationalPhoneContact,
  createNameVariationContact,
  createCompanyVariationContact,
  createMaliciousContact,
  createLongContact,
} from './contact';

// Type Exports
export type {
  ContactFactoryOptions,
  ContactInput,
  DuplicateContact,
} from './contact';

// ============================================================================
// DUPLICATE DETECTION FACTORIES (Hook Testing)
// ============================================================================

export {
  // Member factories
  createDuplicateMember,
  createRepresentativeMember,
  // Group factories
  createDuplicateGroup,
  createMultipleDuplicateGroups,
  // API response factories
  createDuplicateApiResponse,
  createFailedDuplicateResponse,
  createEmptyDuplicateResponse,
  // Merge response factories
  createMergeResponse,
  createFailedMergeResponse,
  // Preset scenarios
  DuplicateScenarios,
} from './duplicateDetection';

export type {
  DuplicateMember,
  DuplicateGroup,
  DuplicateApiResponse,
} from './duplicateDetection';

// ============================================================================
// OTHER ENTITY BUILDERS (Re-exported from builders/)
// ============================================================================

// Company
export { CompanyBuilder, createTestCompany } from '../builders/CompanyBuilder';

// User
export { UserBuilder, createTestUser } from '../builders/UserBuilder';

// Tags
export {
  TagBuilder,
  createTestTag,
  CommonTestTags,
} from '../builders/TagBuilder';

// Contact Methods (Builders)
export { EmailBuilder, createTestEmail } from '../builders/EmailBuilder';
export { PhoneBuilder, createTestPhone } from '../builders/PhoneBuilder';
export {
  SocialProfileBuilder,
  createTestSocialProfile,
  CommonTestProfiles,
} from '../builders/SocialProfileBuilder';

// Interactions
export { MeetingBuilder, createTestMeeting } from '../builders/MeetingBuilder';
export { NoteBuilder, createTestNote } from '../builders/NoteBuilder';

// Settings
export {
  SettingBuilder,
  createTestSetting,
  CommonTestSettings,
} from '../builders/SettingBuilder';

// Relationships
export {
  RelationBuilder,
  ContactRelationBuilder,
  createContactEmailRelation,
  createContactPhoneRelation,
  createContactCompanyRelation,
  createContactMeetingRelation,
} from '../builders/RelationBuilder';

// Scenario Builder (Complex Workflows)
export {
  TestScenarioBuilder,
  ScenarioPresets,
  type ScenarioEntity,
  type ScenarioRelation,
  type BuiltScenario,
  type MockServiceProvider,
} from '../builders/TestScenarioBuilder';

// ============================================================================
// USAGE GUIDE
// ============================================================================

/**
 * QUICK REFERENCE GUIDE
 *
 * 1. SIMPLE CONTACT CREATION
 *    ```ts
 *    import { createBasicContact } from './factories';
 *    const contact = createBasicContact({ first_name: 'Jane' });
 *    ```
 *
 * 2. BUILDER PATTERN (Complex Scenarios)
 *    ```ts
 *    import { ContactBuilder } from './factories';
 *    const contact = new ContactBuilder()
 *      .withName('John', 'Doe')
 *      .withEmail('john@example.com')
 *      .withCompany(companyId, 'Engineer')
 *      .build();
 *    ```
 *
 * 3. PRESETS (Common Scenarios)
 *    ```ts
 *    import { ContactPresets } from './factories';
 *    const fullContact = ContactPresets.comprehensive();
 *    const minimalContact = ContactPresets.minimal();
 *    ```
 *
 * 4. SPECIALIZED SCENARIOS
 *    ```ts
 *    import { SpecialNameContacts, EmailVariationContacts } from './factories';
 *    const unicodeContact = SpecialNameContacts.unicode.chinese();
 *    const multiEmailContact = EmailVariationContacts.multiple();
 *    ```
 *
 * 5. BULK CREATION
 *    ```ts
 *    import { createBulkContacts } from './factories';
 *    const contacts = createBulkContacts(100, { notes: 'Test data' });
 *    ```
 *
 * 6. DEDUPLICATION TESTING
 *    ```ts
 *    import { createDuplicateContact, createDeduplicationResult } from './factories';
 *    const duplicate = createDuplicateContact(0.95, { email: 'same@email.com' });
 *    const dedupResult = createDeduplicationResult(true, 0.95, [duplicate]);
 *    ```
 *
 * 7. FRONTEND WORKFLOWS
 *    ```ts
 *    import { createContactInput } from './factories';
 *    const input = createContactInput({
 *      firstName: 'Jane',
 *      emails: [{ value: 'jane@example.com', isPrimary: true }]
 *    });
 *    ```
 *
 * 8. SECURITY TESTING
 *    ```ts
 *    import { SecurityTestContacts } from './factories';
 *    const xssContact = SecurityTestContacts.xss.script();
 *    const sqlContact = SecurityTestContacts.sql.dropTable();
 *    ```
 *
 * 9. COMPLEX SCENARIOS (Multiple Entities)
 *    ```ts
 *    import { TestScenarioBuilder, ScenarioPresets } from './factories';
 *    const scenario = ScenarioPresets.contactWithFullGraph();
 *    ```
 */
