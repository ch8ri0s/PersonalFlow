/**
 * Tests for ContactClassifier
 * Story 5.7: Smart Gmail Contact Suggestion Intelligence
 */
import { describe, it, expect } from 'vitest';
import { ContactClassifier } from '../../../../../src/services/kg/integrations/ContactClassifier';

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
      expect(result.confidence).toBe(0.90);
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
      expect(result.confidence).toBe(0.80);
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

  describe('edge cases', () => {
    it('automated prefix takes priority over corporate domain', () => {
      const result = classifier.classify('noreply@acme.com', 'Acme Corp');
      expect(result.classification).toBe('automated_service');
      expect(result.should_create_suggestion).toBe(false);
    });

    it('mailing_list prefix takes priority over corporate domain', () => {
      const result = classifier.classify('newsletter@acme.com', 'Acme Newsletter');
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
