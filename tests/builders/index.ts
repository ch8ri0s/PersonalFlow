/**
 * Test Data Builders - Unified exports
 *
 * This file exports all test data builders for Knowledge Graph entities.
 * Use these builders to create consistent, readable test data.
 *
 * @example
 * import { ContactBuilder, EmailBuilder, RelationBuilder } from '../builders';
 *
 * const contact = new ContactBuilder()
 *   .withName('John', 'Doe')
 *   .withEmail('john@example.com')
 *   .build();
 */

// Core Entity Builders
export { ContactBuilder, createTestContact } from './ContactBuilder';
export { CompanyBuilder, createTestCompany } from './CompanyBuilder';
export { UserBuilder, createTestUser } from './UserBuilder';
export { TagBuilder, createTestTag, CommonTestTags } from './TagBuilder';

// Contact Method Builders
export { EmailBuilder, createTestEmail } from './EmailBuilder';
export { PhoneBuilder, createTestPhone } from './PhoneBuilder';
export { SocialProfileBuilder, createTestSocialProfile, CommonTestProfiles } from './SocialProfileBuilder';

// Interaction Builders
export { MeetingBuilder, createTestMeeting } from './MeetingBuilder';
export { NoteBuilder, createTestNote } from './NoteBuilder';

// Configuration Builders
export { SettingBuilder, createTestSetting, CommonTestSettings } from './SettingBuilder';

// Relationship Builder
export {
  RelationBuilder,
  ContactRelationBuilder,
  createContactEmailRelation,
  createContactPhoneRelation,
  createContactCompanyRelation,
  createContactMeetingRelation,
} from './RelationBuilder';

// Scenario Builder for complex test workflows
export {
  TestScenarioBuilder,
  ScenarioPresets,
  type ScenarioEntity,
  type ScenarioRelation,
  type BuiltScenario,
  type MockServiceProvider,
} from './TestScenarioBuilder';
