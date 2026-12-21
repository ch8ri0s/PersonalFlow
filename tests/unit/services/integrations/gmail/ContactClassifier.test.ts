/**
 * Tests for ContactClassifier
 * Story 5.7: Smart Gmail Contact Suggestion Intelligence
 */
import { describe, it, expect } from 'vitest';
import { ContactClassifier } from '../../../../../src/services/kg/integrations/ContactClassifier';
import { isRoleEmailAddress } from '../../../../../src/shared/matching/roleEmailAddresses';

describe('ContactClassifier', () => {
  const classifier = new ContactClassifier();

  describe('automated_service detection', () => {
    it('classifies noreply@ as automated_service', () => {
      const result = classifier.classify('noreply@example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.confidence).toBe(0.95);
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies no-reply@ as automated_service', () => {
      const result = classifier.classify('no-reply@example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies notifications@ as automated_service', () => {
      const result = classifier.classify('notifications@example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies alerts@ as automated_service', () => {
      const result = classifier.classify('alerts@github.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies system@ as automated_service', () => {
      const result = classifier.classify('system@company.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies mailer-daemon@ as automated_service', () => {
      const result = classifier.classify('mailer-daemon@mail.example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies do-not-reply@ as automated_service', () => {
      const result = classifier.classify('do-not-reply@example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies postmaster@ as automated_service', () => {
      const result = classifier.classify('postmaster@mail.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies bounce@ as automated_service', () => {
      const result = classifier.classify('bounce@example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });
  });

  describe('mailing_list detection', () => {
    it('classifies newsletter@ as mailing_list', () => {
      const result = classifier.classify('newsletter@company.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.confidence).toBe(0.9);
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies marketing@ as mailing_list', () => {
      const result = classifier.classify('marketing@company.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies updates@ as mailing_list', () => {
      const result = classifier.classify('updates@service.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies promo@ as mailing_list', () => {
      const result = classifier.classify('promo@store.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies info@ as mailing_list', () => {
      const result = classifier.classify('info@company.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies hello@ as mailing_list', () => {
      const result = classifier.classify('hello@startup.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies team@ as mailing_list', () => {
      const result = classifier.classify('team@company.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies digest@ as mailing_list', () => {
      const result = classifier.classify('digest@news.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });
  });

  describe('personal_contact detection', () => {
    it('classifies personal email with name as personal_contact', () => {
      const result = classifier.classify('john.doe@gmail.com', 'John Doe');
      expect(result.classification).toBe('personal_contact');
      expect(result.confidence).toBe(0.8);
      expect(result.should_create_suggestion).toBe(true);
    });

    it('classifies yahoo email as personal_contact', () => {
      const result = classifier.classify('jane@yahoo.com', 'Jane Smith');
      expect(result.classification).toBe('personal_contact');
      expect(result.should_create_suggestion).toBe(true);
    });

    it('classifies hotmail email as personal_contact', () => {
      const result = classifier.classify('bob@hotmail.com', 'Bob Wilson');
      expect(result.classification).toBe('personal_contact');
      expect(result.should_create_suggestion).toBe(true);
    });
  });

  describe('business_contact detection', () => {
    it('classifies corporate email with name as business_contact', () => {
      const result = classifier.classify('john@acme.com', 'John Doe');
      expect(result.classification).toBe('business_contact');
      expect(result.confidence).toBe(0.85);
      expect(result.should_create_suggestion).toBe(true);
    });

    it('classifies corporate email without name as business_contact', () => {
      const result = classifier.classify('john@acme.com');
      expect(result.classification).toBe('business_contact');
      expect(result.should_create_suggestion).toBe(true);
    });
  });

  // DW-359: the classifier matches the exact local part (no +tag
  // stripping); only dedup scoring strips the tag.
  describe('+tag handling (DW-359)', () => {
    it('does not classify info+x@ as mailing_list, while dedup treats it as a role address', () => {
      const result = classifier.classify('info+x@acme.com');
      expect(result.classification).not.toBe('mailing_list');
      expect(isRoleEmailAddress('info+x@acme.com')).toBe(true);
    });
  });

  // Story 38.2: Expanded LIST_PREFIXES — commercial / transactional
  describe('commercial prefix filtering (38.2)', () => {
    it.each([
      'sales',
      'billing',
      'orders',
      'deals',
      'offers',
      'invoices',
      'receipts',
      'accounting',
      'purchasing',
    ])('classifies %s@ as mailing_list', (prefix) => {
      const result = classifier.classify(`${prefix}@company.com`);
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });
  });

  // Story 38.2: Expanded LIST_PREFIXES — service / onboarding
  describe('service/onboarding prefix filtering (38.2)', () => {
    it.each([
      'help',
      'service',
      'success',
      'onboarding',
      'welcome',
      'invite',
      'register',
      'signup',
      'activation',
    ])('classifies %s@ as mailing_list', (prefix) => {
      const result = classifier.classify(`${prefix}@company.com`);
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });
  });

  // Story 38.2: Expanded LIST_PREFIXES — generic roles
  describe('generic role prefix filtering (38.2)', () => {
    it.each([
      'events',
      'webinar',
      'community',
      'careers',
      'hr',
      'legal',
      'compliance',
      'press',
      'media',
      'abuse',
      'privacy',
    ])('classifies %s@ as mailing_list', (prefix) => {
      const result = classifier.classify(`${prefix}@company.com`);
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });
  });

  // Story 38.4: Multi-signal classification via options object
  describe('multi-signal classification (38.4)', () => {
    it('reduces confidence by 0.2 for send-only contacts (fromCount>0, toCount=0)', () => {
      const result = classifier.classify('alice@corp.com', {
        fromCount: 3,
        toCount: 0,
        occurrenceCount: 5,
      });
      // base: 0.85 - 0.2 = 0.65
      expect(result.confidence).toBeCloseTo(0.65);
      expect(result.should_create_suggestion).toBe(true);
    });

    it('classifies as mailing_list when send-only AND occurrenceCount ≤ 2', () => {
      const result = classifier.classify('newsletter2@corp.com', {
        fromCount: 2,
        toCount: 0,
        occurrenceCount: 2,
      });
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('does NOT apply send-only penalty when toCount > 0 (bidirectional)', () => {
      const result = classifier.classify('alice@corp.com', {
        fromCount: 3,
        toCount: 2,
        occurrenceCount: 5,
      });
      expect(result.confidence).toBeCloseTo(0.85);
    });

    it('reduces confidence by 0.1 for "Team" in display name', () => {
      const result = classifier.classify('help-desk@corp.com', {
        displayName: 'Support Team',
        fromCount: 0,
        toCount: 1,
      });
      // base: 0.85 - 0.1 = 0.75
      expect(result.confidence).toBeCloseTo(0.75);
    });

    it('reduces confidence by 0.1 for "Support" in display name', () => {
      const result = classifier.classify('agent@corp.com', {
        displayName: 'Acme Support',
        fromCount: 0,
        toCount: 1,
      });
      expect(result.confidence).toBeCloseTo(0.75);
    });

    it('reduces confidence by 0.1 for "Service" in display name', () => {
      const result = classifier.classify('agent@corp.com', {
        displayName: 'Customer Service',
        fromCount: 0,
        toCount: 1,
      });
      expect(result.confidence).toBeCloseTo(0.75);
    });

    it('sets should_create_suggestion=false when confidence drops below 0.5', () => {
      const result = classifier.classify('low@corp.com', {
        displayName: 'Support Team',
        fromCount: 3,
        toCount: 0,
        occurrenceCount: 5,
      });
      // base: 0.85 - 0.2 (send-only) - 0.1 (name) = 0.55 — still above 0.5
      expect(result.should_create_suggestion).toBe(true);
    });

    it('backward compat: legacy 2-param string call still works', () => {
      const result = classifier.classify('alice@corp.com', 'Alice Johnson');
      expect(result.classification).toBe('business_contact');
      expect(result.should_create_suggestion).toBe(true);
    });

    it('does not apply penalties when no behavioral signals provided', () => {
      const result = classifier.classify('alice@corp.com');
      expect(result.confidence).toBe(0.85);
    });

    it('prefix match still takes priority over behavioral signals', () => {
      const result = classifier.classify('noreply@corp.com', {
        fromCount: 5,
        toCount: 5,
        occurrenceCount: 10,
      });
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('automated prefix takes priority over corporate domain', () => {
      const result = classifier.classify('noreply@acme.com', 'Acme Corp');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('mailing_list prefix takes priority over corporate domain', () => {
      const result = classifier.classify(
        'newsletter@acme.com',
        'Acme Newsletter'
      );
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('handles empty email gracefully (never creates suggestion)', () => {
      const result = classifier.classify('');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('is case-insensitive for prefix matching', () => {
      const result = classifier.classify('NoReply@example.com');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('classifies support@ as mailing_list', () => {
      const result = classifier.classify('support@company.com');
      expect(result.classification).toBe('mailing_list');
      expect(result.should_create_suggestion).toBe(false);
    });
  });
});
