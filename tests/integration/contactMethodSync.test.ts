import { TestDatabaseService } from '../utils/TestDatabaseService';
import { ContactService } from '../../src/services/ContactService';
import { ServiceManager } from '../../src/electron/serviceManager';
import type { Contact, ContactEmail, ContactPhone, ContactMeetingId } from '../../src/types/database';

describe('Contact Method Synchronization Integration Tests', () => {
  let testDb: TestDatabaseService;
  let contactService: ContactService;
  let serviceManager: ServiceManager;
  let testContactId: string;

  beforeAll(async () => {
    // Initialize test database and services
    testDb = new TestDatabaseService();
    await testDb.initialize();
    
    serviceManager = new ServiceManager();
    await serviceManager.initialize({
      databasePath: testDb.getDbPath(),
      encryptionKey: 'test-key'
    });
    
    contactService = serviceManager.getService('ContactService') as ContactService;
  });

  afterAll(async () => {
    await serviceManager.shutdown();
    await testDb.cleanup();
  });

  beforeEach(async () => {
    await testDb.clearAll();
    
    // Create a test contact for each test
    const contactResult = await contactService.create({
      first_name: 'Test',
      last_name: 'User',
      user_id: 'test-user-123'
    });
    
    expect(contactResult.success).toBe(true);
    testContactId = contactResult.data!.id;
  });

  describe('Email Synchronization', () => {
    it('should add multiple emails correctly', async () => {
      const emails = ['test1@email.com', 'test2@email.com', 'test3@email.com'];
      
      // Add emails one by one
      for (let i = 0; i < emails.length; i++) {
        const result = await contactService.addContactMethod(testContactId, {
          method_type: 'email',
          subtype: 'work',
          value: emails[i],
          is_primary: i === 0
        });
        expect(result.success).toBe(true);
      }

      // Verify all emails were added
      const emailsResult = await contactService.getContactMethods(testContactId, 'email');
      expect(emailsResult.success).toBe(true);
      expect(emailsResult.data!.length).toBe(3);
      
      // Verify primary email is correct
      const primaryEmail = emailsResult.data!.find(e => e.is_primary);
      expect(primaryEmail).toBeDefined();
      expect(primaryEmail!.value).toBe('test1@email.com');
    });

    it('should remove emails correctly', async () => {
      // Add initial emails
      const initialEmails = ['keep@email.com', 'remove@email.com'];
      
      for (let i = 0; i < initialEmails.length; i++) {
        await contactService.addContactMethod(testContactId, {
          method_type: 'email',
          subtype: 'work',
          value: initialEmails[i],
          is_primary: i === 0
        });
      }

      // Get the email to remove
      const emailsResult = await contactService.getContactMethods(testContactId, 'email');
      const emailToRemove = emailsResult.data!.find(e => e.value === 'remove@email.com');
      expect(emailToRemove).toBeDefined();

      // Remove the email
      const removeResult = await contactService.removeContactMethod(emailToRemove!.id);
      expect(removeResult.success).toBe(true);

      // Verify email was removed
      const updatedEmailsResult = await contactService.getContactMethods(testContactId, 'email');
      expect(updatedEmailsResult.data!.length).toBe(1);
      expect(updatedEmailsResult.data![0].value).toBe('keep@email.com');
    });

    it('should update primary email designation', async () => {
      // Add multiple emails
      const emails = ['first@email.com', 'second@email.com'];
      
      for (let i = 0; i < emails.length; i++) {
        await contactService.addContactMethod(testContactId, {
          method_type: 'email',
          subtype: 'work',
          value: emails[i],
          is_primary: i === 0
        });
      }

      // Get emails and change primary
      const emailsResult = await contactService.getContactMethods(testContactId, 'email');
      const firstEmail = emailsResult.data!.find(e => e.value === 'first@email.com');
      const secondEmail = emailsResult.data!.find(e => e.value === 'second@email.com');

      // Update second email to be primary
      const updateResult = await contactService.updateContactMethod(secondEmail!.id, {
        is_primary: true
      });
      expect(updateResult.success).toBe(true);

      // Verify primary status changed
      const updatedEmailsResult = await contactService.getContactMethods(testContactId, 'email');
      const updatedSecond = updatedEmailsResult.data!.find(e => e.value === 'second@email.com');
      expect(updatedSecond!.is_primary).toBe(true);
    });
  });

  describe('Phone Synchronization', () => {
    it('should add multiple phones with different types', async () => {
      const phones = [
        { value: '+1234567890', subtype: 'work' },
        { value: '+0987654321', subtype: 'mobile' },
        { value: '+1111111111', subtype: 'home' }
      ];
      
      for (let i = 0; i < phones.length; i++) {
        const result = await contactService.addContactMethod(testContactId, {
          method_type: 'phone',
          subtype: phones[i].subtype,
          value: phones[i].value,
          is_primary: i === 0
        });
        expect(result.success).toBe(true);
      }

      const phonesResult = await contactService.getContactMethods(testContactId, 'phone');
      expect(phonesResult.success).toBe(true);
      expect(phonesResult.data!.length).toBe(3);
    });

    it('should handle phone metadata (WhatsApp flag)', async () => {
      const result = await contactService.addContactMethod(testContactId, {
        method_type: 'phone',
        subtype: 'mobile',
        value: '+1234567890',
        is_primary: true,
        metadata: { is_whatsapp: true }
      });
      
      expect(result.success).toBe(true);

      const phonesResult = await contactService.getContactMethods(testContactId, 'phone');
      const phone = phonesResult.data![0];
      expect(phone.metadata?.is_whatsapp).toBe(true);
    });
  });

  describe('Meeting ID Synchronization', () => {
    it('should add multiple meeting IDs with different platforms', async () => {
      const meetings = [
        { value: '123-456-789', subtype: 'zoom' },
        { value: 'meet.google.com/abc-def', subtype: 'google_meet' },
        { value: 'teams-meeting-456', subtype: 'teams' }
      ];
      
      for (let i = 0; i < meetings.length; i++) {
        const result = await contactService.addContactMethod(testContactId, {
          method_type: 'meeting',
          subtype: meetings[i].subtype,
          value: meetings[i].value,
          is_primary: i === 0
        });
        expect(result.success).toBe(true);
      }

      const meetingsResult = await contactService.getContactMethods(testContactId, 'meeting');
      expect(meetingsResult.success).toBe(true);
      expect(meetingsResult.data!.length).toBe(3);
      
      // Verify platform types
      const zoomMeeting = meetingsResult.data!.find(m => m.subtype === 'zoom');
      const googleMeeting = meetingsResult.data!.find(m => m.subtype === 'google_meet');
      expect(zoomMeeting).toBeDefined();
      expect(googleMeeting).toBeDefined();
    });

    it('should update meeting platform', async () => {
      // Add a meeting
      const addResult = await contactService.addContactMethod(testContactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: '123-456-789',
        is_primary: true
      });
      expect(addResult.success).toBe(true);

      // Update the platform
      const updateResult = await contactService.updateContactMethod(addResult.data!.id, {
        subtype: 'teams'
      });
      expect(updateResult.success).toBe(true);

      // Verify platform was updated
      const meetingsResult = await contactService.getContactMethods(testContactId, 'meeting');
      const meeting = meetingsResult.data![0];
      expect(meeting.subtype).toBe('teams');
    });
  });

  describe('Complete Contact Retrieval', () => {
    it('should retrieve contact with all contact methods populated', async () => {
      // Add various contact methods
      await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'work@test.com',
        is_primary: true
      });

      await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'personal@test.com',
        is_primary: false
      });

      await contactService.addContactMethod(testContactId, {
        method_type: 'phone',
        subtype: 'work',
        value: '+1234567890',
        is_primary: true
      });

      await contactService.addContactMethod(testContactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: '123-456-789',
        is_primary: true
      });

      // Retrieve the complete contact
      const contactResult = await contactService.getById(testContactId);
      expect(contactResult.success).toBe(true);
      
      const contact = contactResult.data!;
      
      // Verify emails array
      expect(contact.emails).toBeDefined();
      expect(contact.emails!.length).toBe(2);
      expect(contact.email).toBe('work@test.com'); // Primary email

      // Verify phones array
      expect(contact.phones).toBeDefined();
      expect(contact.phones!.length).toBe(1);
      expect(contact.phone).toBe('+1234567890'); // Primary phone

      // Verify meetings array
      expect(contact.meeting_ids).toBeDefined();
      expect(contact.meeting_ids!.length).toBe(1);
      expect(contact.meeting_ids![0].meeting_id).toBe('123-456-789');
      expect(contact.meeting_ids![0].platform).toBe('zoom');
    });
  });

  describe('Transaction Safety', () => {
    it('should handle partial failures gracefully', async () => {
      // Add a valid email
      const validResult = await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'valid@test.com',
        is_primary: true
      });
      expect(validResult.success).toBe(true);

      // Try to add invalid email
      const invalidResult = await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'invalid-email-format',
        is_primary: false
      });
      expect(invalidResult.success).toBe(false);

      // Verify valid email still exists
      const emailsResult = await contactService.getContactMethods(testContactId, 'email');
      expect(emailsResult.data!.length).toBe(1);
      expect(emailsResult.data![0].value).toBe('valid@test.com');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty contact method arrays', async () => {
      const emailsResult = await contactService.getContactMethods(testContactId, 'email');
      expect(emailsResult.success).toBe(true);
      expect(emailsResult.data!.length).toBe(0);
    });

    it('should handle non-existent contact method removal', async () => {
      const result = await contactService.removeContactMethod('non-existent-id');
      expect(result.success).toBe(false);
      expect(result.message).toContain('not found');
    });

    it('should handle non-existent contact method update', async () => {
      const result = await contactService.updateContactMethod('non-existent-id', {
        value: 'new-value'
      });
      expect(result.success).toBe(false);
      expect(result.message).toContain('not found');
    });

    it('should prevent duplicate contact methods', async () => {
      // Add first email
      const firstResult = await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'duplicate@test.com',
        is_primary: true
      });
      expect(firstResult.success).toBe(true);

      // Try to add same email again
      const duplicateResult = await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'duplicate@test.com',
        is_primary: false
      });
      expect(duplicateResult.success).toBe(false);
      expect(duplicateResult.message).toContain('already exists');
    });
  });

  describe('Primary Field Management', () => {
    it('should ensure only one primary per method type', async () => {
      // Add first email as primary
      await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'first@test.com',
        is_primary: true
      });

      // Add second email as primary (should update first to non-primary)
      await contactService.addContactMethod(testContactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'second@test.com',
        is_primary: true
      });

      const emailsResult = await contactService.getContactMethods(testContactId, 'email');
      const primaryEmails = emailsResult.data!.filter(e => e.is_primary);
      
      expect(primaryEmails.length).toBe(1);
      expect(primaryEmails[0].value).toBe('second@test.com');
    });
  });
});