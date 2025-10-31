/**
 * Test Data Builder Examples
 *
 * This file demonstrates how to use the test data builders and validates they work correctly.
 * Run this file to verify all builders are functioning properly.
 */

import { describe, it, expect } from 'vitest';
import {
  ContactBuilder,
  CompanyBuilder,
  EmailBuilder,
  PhoneBuilder,
  MeetingBuilder,
  TagBuilder,
  UserBuilder,
  SettingBuilder,
  NoteBuilder,
  SocialProfileBuilder,
  RelationBuilder,
  ContactRelationBuilder,
  CommonTestTags,
  CommonTestSettings,
  CommonTestProfiles,
  createTestContact,
  createTestCompany,
  createTestEmail,
  createTestPhone,
  createTestMeeting,
  createTestTag,
  createTestUser,
  createTestSetting,
  createTestNote,
  createTestSocialProfile,
} from './index';

describe('Test Data Builders', () => {
  describe('ContactBuilder', () => {
    it('should build contact with default values', () => {
      const contact = new ContactBuilder().build();

      expect(contact.type).toBe('Contact');
      expect(contact.data.first_name).toBe('Test');
      expect(contact.data.last_name).toBe('Contact');
      expect(contact.confidence).toBe(1.0);
      expect(contact.source).toBe('test');
    });

    it('should build contact with custom values', () => {
      const contact = new ContactBuilder()
        .withName('John', 'Doe')
        .withEmail('john@example.com')
        .withPhone('+41791234567')
        .withJobTitle('Senior Engineer')
        .withLinkedIn('https://linkedin.com/in/johndoe')
        .withBio('Software engineer')
        .withConfidence(0.95)
        .build();

      expect(contact.data.first_name).toBe('John');
      expect(contact.data.last_name).toBe('Doe');
      expect(contact.data.email).toBe('john@example.com');
      expect(contact.data.phone).toBe('+41791234567');
      expect(contact.data.job_title).toBe('Senior Engineer');
      expect(contact.data.linkedin_url).toBe('https://linkedin.com/in/johndoe');
      expect(contact.data.bio).toBe('Software engineer');
      expect(contact.confidence).toBe(0.95);
    });

    it('should support method chaining', () => {
      const contact = new ContactBuilder()
        .withName('Jane', 'Smith')
        .withEmail('jane@example.com')
        .withLocation('Zurich', 'Switzerland')
        .withTags(['VIP', 'Client'])
        .build();

      expect(contact.data.first_name).toBe('Jane');
      expect(contact.data.city).toBe('Zurich');
      expect(contact.data.country).toBe('Switzerland');
      expect(contact.data.tags).toEqual(['VIP', 'Client']);
    });

    it('should create contact with quick helper', () => {
      const contact = createTestContact();
      expect(contact.type).toBe('Contact');
      expect(contact.data.first_name).toBeDefined();
    });
  });

  describe('CompanyBuilder', () => {
    it('should build company with default values', () => {
      const company = new CompanyBuilder().build();

      expect(company.type).toBe('Company');
      expect(company.data.name).toBe('Test Company');
    });

    it('should build company with full details', () => {
      const company = new CompanyBuilder()
        .withName('TechStart Inc')
        .withIndustry('Software')
        .withSize('50-200')
        .withEmployeeCount(150)
        .withLocation('San Francisco', 'USA')
        .withWebsite('https://techstart.com')
        .withDescription('Leading AI startup')
        .withFounded(2020)
        .withSpecialties(['AI', 'Machine Learning', 'Cloud'])
        .build();

      expect(company.data.name).toBe('TechStart Inc');
      expect(company.data.industry).toBe('Software');
      expect(company.data.size).toBe('50-200');
      expect(company.data.employee_count).toBe(150);
      expect(company.data.founded_year).toBe(2020);
      expect(company.data.specialties).toEqual(['AI', 'Machine Learning', 'Cloud']);
    });
  });

  describe('EmailBuilder', () => {
    it('should build email with default values', () => {
      const email = new EmailBuilder().build();

      expect(email.type).toBe('Email');
      expect(email.data.address).toBe('test@example.com');
    });

    it('should build work email marked as primary', () => {
      const email = new EmailBuilder()
        .withAddress('john.doe@company.com')
        .withType('work')
        .isPrimary()
        .isVerified()
        .withLabel('Work Email')
        .build();

      expect(email.data.address).toBe('john.doe@company.com');
      expect(email.data.type).toBe('work');
      expect(email.data.is_primary).toBe(true);
      expect(email.data.is_verified).toBe(true);
      expect(email.data.label).toBe('Work Email');
    });
  });

  describe('PhoneBuilder', () => {
    it('should build phone with default values', () => {
      const phone = new PhoneBuilder().build();

      expect(phone.type).toBe('Phone');
      expect(phone.data.number).toBeDefined();
    });

    it('should build mobile phone with formatting', () => {
      const phone = new PhoneBuilder()
        .withNumber('+41791234567')
        .withType('mobile')
        .withCountryCode('CH')
        .isPrimary()
        .withFormattedNumber('+41 79 123 45 67')
        .build();

      expect(phone.data.number).toBe('+41791234567');
      expect(phone.data.type).toBe('mobile');
      expect(phone.data.country_code).toBe('CH');
      expect(phone.data.is_primary).toBe(true);
      expect(phone.data.formatted_number).toBe('+41 79 123 45 67');
    });
  });

  describe('MeetingBuilder', () => {
    it('should build meeting with default values', () => {
      const meeting = new MeetingBuilder().build();

      expect(meeting.type).toBe('Meeting');
      expect(meeting.data.title).toBe('Test Meeting');
      expect(meeting.data.start_time).toBeDefined();
    });

    it('should build meeting with Zoom details', () => {
      const meeting = new MeetingBuilder()
        .withTitle('Q4 Planning')
        .withStartTime('2024-01-15T14:00:00Z')
        .withEndTime('2024-01-15T15:00:00Z')
        .withZoom('123-456-7890', 'https://zoom.us/j/1234567890', 'secret123')
        .withLocation('Conference Room A')
        .withStatus('scheduled')
        .withNotes('Bring Q3 results')
        .build();

      expect(meeting.data.title).toBe('Q4 Planning');
      expect(meeting.data.video_platforms).toHaveLength(1);
      expect(meeting.data.video_platforms[0].platform).toBe('zoom');
      expect(meeting.data.video_platforms[0].meeting_id).toBe('123-456-7890');
      expect(meeting.data.status).toBe('scheduled');
    });

    it('should support multiple video platforms', () => {
      const meeting = new MeetingBuilder()
        .withTitle('Client Demo')
        .withZoom('123', 'https://zoom.us/j/123')
        .withGoogleMeet('abc-def-ghi', 'https://meet.google.com/abc-def-ghi')
        .withTeams('456', 'https://teams.microsoft.com/456')
        .build();

      expect(meeting.data.video_platforms).toHaveLength(3);
      expect(meeting.data.video_platforms.map((p: any) => p.platform)).toEqual([
        'zoom',
        'google_meet',
        'teams',
      ]);
    });
  });

  describe('TagBuilder', () => {
    it('should build tag with default values', () => {
      const tag = new TagBuilder().build();

      expect(tag.type).toBe('Tag');
      expect(tag.data.name).toBe('Test Tag');
    });

    it('should build tag with full metadata', () => {
      const tag = new TagBuilder()
        .withName('VIP Client')
        .withColor('#FFD700')
        .withCategory('business')
        .withDescription('High-value enterprise customers')
        .withPriority(1)
        .withIcon('star')
        .build();

      expect(tag.data.name).toBe('VIP Client');
      expect(tag.data.color).toBe('#FFD700');
      expect(tag.data.category).toBe('business');
      expect(tag.data.priority).toBe(1);
    });

    it('should create common tags', () => {
      const vipTag = CommonTestTags.vip();
      expect(vipTag.data.name).toBe('VIP');
      expect(vipTag.data.color).toBe('#FFD700');

      const clientTag = CommonTestTags.client();
      expect(clientTag.data.name).toBe('Client');
    });
  });

  describe('RelationBuilder', () => {
    it('should build basic relationship', () => {
      const relation = new RelationBuilder()
        .from('contact-123')
        .to('email-456')
        .withType('has_email')
        .build();

      expect(relation.from).toBe('contact-123');
      expect(relation.to).toBe('email-456');
      expect(relation.type).toBe('has_email');
    });

    it('should build relationship with properties', () => {
      const relation = new RelationBuilder()
        .from('contact-123')
        .to('company-456')
        .withType('works_at')
        .withProperty('position', 'Senior Engineer')
        .withProperty('start_date', '2024-01-01')
        .isCurrent()
        .withConfidence(0.95)
        .build();

      expect(relation.properties?.position).toBe('Senior Engineer');
      expect(relation.properties?.start_date).toBe('2024-01-01');
      expect(relation.properties?.is_current).toBe(true);
      expect(relation.confidence).toBe(0.95);
    });

    it('should throw error if required fields missing', () => {
      const builder = new RelationBuilder().from('contact-123');

      expect(() => builder.build()).toThrow('from, to, and type are required');
    });
  });

  describe('ContactRelationBuilder', () => {
    it('should build email relationship', () => {
      const relationBuilder = new ContactRelationBuilder('contact-123');
      const relation = relationBuilder.hasEmail('email-456', true);

      expect(relation.from).toBe('contact-123');
      expect(relation.to).toBe('email-456');
      expect(relation.type).toBe('has_email');
      expect(relation.properties?.is_primary).toBe(true);
    });

    it('should build employment relationship', () => {
      const relationBuilder = new ContactRelationBuilder('contact-123');
      const relation = relationBuilder.worksAt('company-456', 'Senior Engineer', true);

      expect(relation.from).toBe('contact-123');
      expect(relation.to).toBe('company-456');
      expect(relation.type).toBe('works_at');
      expect(relation.properties?.position).toBe('Senior Engineer');
      expect(relation.properties?.is_current).toBe(true);
    });

    it('should build meeting participation relationship', () => {
      const relationBuilder = new ContactRelationBuilder('contact-123');
      const relation = relationBuilder.participatedIn('meeting-789', 'organizer');

      expect(relation.type).toBe('participated_in');
      expect(relation.properties?.role).toBe('organizer');
    });
  });

  describe('UserBuilder', () => {
    it('should build user with default values', () => {
      const user = new UserBuilder().build();

      expect(user.type).toBe('User');
      expect(user.data.username).toBe('testuser');
      expect(user.data.email).toBe('test@example.com');
    });

    it('should build user with full profile', () => {
      const user = new UserBuilder()
        .withUsername('john.doe')
        .withEmail('john@example.com')
        .withName('John', 'Doe')
        .withRole('admin')
        .isActive()
        .withTimezone('Europe/Zurich')
        .withLanguage('en')
        .build();

      expect(user.data.username).toBe('john.doe');
      expect(user.data.role).toBe('admin');
      expect(user.data.is_active).toBe(true);
      expect(user.data.timezone).toBe('Europe/Zurich');
    });
  });

  describe('SettingBuilder', () => {
    it('should build setting with default values', () => {
      const setting = new SettingBuilder().build();

      expect(setting.type).toBe('Setting');
      expect(setting.data.key).toBeDefined();
      expect(setting.data.value).toBeDefined();
    });

    it('should build setting with metadata', () => {
      const setting = new SettingBuilder()
        .withKey('theme')
        .withValue('dark')
        .withCategory('ui')
        .withDescription('Application theme preference')
        .withType('string')
        .forUser('user-123')
        .build();

      expect(setting.data.key).toBe('theme');
      expect(setting.data.value).toBe('dark');
      expect(setting.data.category).toBe('ui');
      expect(setting.data.user_id).toBe('user-123');
    });

    it('should create common settings', () => {
      const themeSetting = CommonTestSettings.theme('dark');
      expect(themeSetting.data.key).toBe('theme');
      expect(themeSetting.data.value).toBe('dark');
    });
  });

  describe('NoteBuilder', () => {
    it('should build note with default values', () => {
      const note = new NoteBuilder().build();

      expect(note.type).toBe('Note');
      expect(note.data.content).toBe('Test note content');
    });

    it('should build note with full metadata', () => {
      const note = new NoteBuilder()
        .withTitle('Q4 Planning Notes')
        .withContent('Discussed revenue targets and hiring plans')
        .withType('meeting')
        .withCategory('business')
        .withTags(['important', 'q4'])
        .isPinned()
        .withAuthor('user-123')
        .relatedTo('meeting-456', 'Meeting')
        .build();

      expect(note.data.title).toBe('Q4 Planning Notes');
      expect(note.data.note_type).toBe('meeting');
      expect(note.data.is_pinned).toBe(true);
      expect(note.data.related_entity_id).toBe('meeting-456');
    });
  });

  describe('SocialProfileBuilder', () => {
    it('should build social profile with default values', () => {
      const profile = new SocialProfileBuilder().build();

      expect(profile.type).toBe('SocialProfile');
      expect(profile.data.platform).toBe('linkedin');
      expect(profile.data.url).toBeDefined();
    });

    it('should build LinkedIn profile with full details', () => {
      const profile = new SocialProfileBuilder()
        .withPlatform('linkedin')
        .withUrl('https://linkedin.com/in/johndoe')
        .withUsername('johndoe')
        .withDisplayName('John Doe')
        .withBio('Software Engineer at TechCorp')
        .withFollowers(500)
        .isVerified()
        .isPrimary()
        .build();

      expect(profile.data.platform).toBe('linkedin');
      expect(profile.data.username).toBe('johndoe');
      expect(profile.data.follower_count).toBe(500);
      expect(profile.data.is_verified).toBe(true);
      expect(profile.data.is_primary).toBe(true);
    });

    it('should create common social profiles', () => {
      const linkedin = CommonTestProfiles.linkedin('johndoe');
      expect(linkedin.data.platform).toBe('linkedin');
      expect(linkedin.data.url).toBe('https://linkedin.com/in/johndoe');

      const github = CommonTestProfiles.github('johndoe');
      expect(github.data.platform).toBe('github');
    });
  });

  describe('Integration Example: Complete Contact Workflow', () => {
    it('should create contact with email, phone, and company relationships', () => {
      // 1. Create contact
      const contact = new ContactBuilder()
        .withId('contact-123')
        .withName('John', 'Doe')
        .withJobTitle('Senior Engineer')
        .build();

      // 2. Create email
      const email = new EmailBuilder()
        .withId('email-456')
        .withAddress('john@example.com')
        .withType('work')
        .build();

      // 3. Create phone
      const phone = new PhoneBuilder()
        .withId('phone-789')
        .withNumber('+41791234567')
        .withType('mobile')
        .build();

      // 4. Create company
      const company = new CompanyBuilder()
        .withId('company-999')
        .withName('TechCorp')
        .build();

      // 5. Create relationships
      const relationBuilder = new ContactRelationBuilder('contact-123');
      const emailRelation = relationBuilder.hasEmail('email-456', true);
      const phoneRelation = relationBuilder.hasPhone('phone-789', true);
      const companyRelation = relationBuilder.worksAt('company-999', 'Senior Engineer', true);

      // Verify all entities created
      expect(contact.type).toBe('Contact');
      expect(email.type).toBe('Email');
      expect(phone.type).toBe('Phone');
      expect(company.type).toBe('Company');

      // Verify relationships
      expect(emailRelation.type).toBe('has_email');
      expect(emailRelation.properties?.is_primary).toBe(true);
      expect(phoneRelation.type).toBe('has_phone');
      expect(companyRelation.type).toBe('works_at');
      expect(companyRelation.properties?.position).toBe('Senior Engineer');
    });
  });
});
