/**
 * Gmail Service Automated Email Filtering Tests
 * Verifies that newsletter@, noreply@, and do-not-reply@ emails are properly excluded
 */

import { GmailService } from '../GmailService';

describe('GmailService Automated Email Filtering', () => {
  let gmailService: GmailService;

  beforeEach(() => {
    gmailService = new GmailService();
  });

  describe('isAutomatedEmail', () => {
    // Access private method for testing
    const isAutomatedEmail = (email: string) => {
      return (gmailService as any).isAutomatedEmail(email);
    };

    it('should detect newsletter@ emails as automated', () => {
      const newsletterEmails = [
        'newsletter@company.com',
        'newsletter@example.org',
        'NEWSLETTER@CAPS.COM'
      ];

      newsletterEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(true);
      });
    });

    it('should detect noreply@ emails as automated', () => {
      const noreplyEmails = [
        'noreply@company.com',
        'noreply@example.org',
        'NOREPLY@CAPS.COM'
      ];

      noreplyEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(true);
      });
    });

    it('should detect no-reply@ emails as automated', () => {
      const noReplyEmails = [
        'no-reply@company.com',
        'no-reply@example.org',
        'NO-REPLY@CAPS.COM'
      ];

      noReplyEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(true);
      });
    });

    it('should detect do-not-reply@ emails as automated', () => {
      const doNotReplyEmails = [
        'do-not-reply@company.com',
        'do-not-reply@example.org',
        'DO-NOT-REPLY@CAPS.COM'
      ];

      doNotReplyEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(true);
      });
    });

    it('should detect other automated patterns', () => {
      const automatedEmails = [
        'donotreply@company.com',
        'support@company.com',
        'admin@company.com',
        'system@company.com',
        'notifications@company.com',
        'alerts@company.com',
        'info@company.com',
        'mailer@company.com',
        'bounce@company.com'
      ];

      automatedEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(true);
      });
    });

    it('should NOT detect regular personal/business emails as automated', () => {
      const regularEmails = [
        'john.doe@company.com',
        'jane.smith@example.org',
        'contact@business.com',
        'hello@startup.io',
        'team@project.com',
        'sales@company.com'
      ];

      regularEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(false);
      });
    });

    it('should be case-insensitive', () => {
      const mixedCaseEmails = [
        'Newsletter@Company.Com',
        'NoReply@Example.Org',
        'DO-NOT-REPLY@CAPS.COM',
        'Support@Mixed.Case'
      ];

      mixedCaseEmails.forEach(email => {
        expect(isAutomatedEmail(email)).toBe(true);
      });
    });
  });

  describe('classifyEmailBasic', () => {
    // Access private method for testing
    const classifyEmailBasic = (subject: string, snippet: string) => {
      return (gmailService as any).classifyEmailBasic(subject, snippet);
    };

    it('should classify newsletter subjects as marketing', () => {
      const marketingSubjects = [
        'Weekly Newsletter - Tech Updates',
        'Unsubscribe from our mailing list',
        'Special Promotion - 50% Off',
        'Limited Time Offer Inside'
      ];

      marketingSubjects.forEach(subject => {
        expect(classifyEmailBasic(subject, '')).toBe('marketing');
      });
    });

    it('should classify business subjects correctly', () => {
      expect(classifyEmailBasic('Team Meeting Tomorrow', '')).toBe('business_meeting');
      expect(classifyEmailBasic('Project Alpha Update', '')).toBe('business_project');
      expect(classifyEmailBasic('Invoice #12345', '')).toBe('business_formal');
      expect(classifyEmailBasic('Quick question about budget', '')).toBe('business_casual');
    });
  });
});