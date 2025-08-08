import { TestDatabaseService } from '../__mocks__/TestDatabaseService';
import { ContactService } from '../../src/services/ContactService';
import { ServiceManager } from '../../src/electron/serviceManager';
import type {
  Contact,
  ContactEmail,
  ContactPhone,
  ContactMeetingId,
} from '../../src/types/database';

describe('Multi-Field Contact Integration Tests', () => {
  let testDb: TestDatabaseService;
  let contactService: ContactService;
  let serviceManager: ServiceManager;

  beforeAll(async () => {
    // Initialize test database and services
    testDb = new TestDatabaseService();
    await testDb.initialize();

    serviceManager = new ServiceManager();
    await serviceManager.initialize({
      databasePath: testDb.getDbPath(),
      encryptionKey: 'test-key',
    });

    contactService = serviceManager.getService(
      'ContactService'
    ) as ContactService;
  });

  afterAll(async () => {
    await serviceManager.shutdown();
    await testDb.cleanup();
  });

  beforeEach(async () => {
    await testDb.clearAll();
  });

  describe('Contact Creation with Multi-Field Data', () => {
    it('should create contact and properly store multiple emails, phones, and meetings', async () => {
      // Create contact with basic info
      const contactResult = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@primary.com',
        phone: '+1234567890',
        user_id: 'test-user-123',
      });

      expect(contactResult.success).toBe(true);
      expect(contactResult.data).toBeDefined();

      const contactId = contactResult.data!.id;

      // Add multiple emails
      const email1Result = await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'john@work.com',
        is_primary: false,
      });

      const email2Result = await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'john@personal.com',
        is_primary: false,
      });

      expect(email1Result.success).toBe(true);
      expect(email2Result.success).toBe(true);

      // Add multiple phones
      const phone1Result = await contactService.addContactMethod(contactId, {
        method_type: 'phone',
        subtype: 'mobile',
        value: '+0987654321',
        is_primary: false,
      });

      const phone2Result = await contactService.addContactMethod(contactId, {
        method_type: 'phone',
        subtype: 'home',
        value: '+1111111111',
        is_primary: false,
        metadata: { is_whatsapp: true },
      });

      expect(phone1Result.success).toBe(true);
      expect(phone2Result.success).toBe(true);

      // Add multiple meeting IDs
      const meeting1Result = await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: '123-456-789',
        is_primary: true,
      });

      const meeting2Result = await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'google_meet',
        value: 'meet.google.com/abc-def-ghi',
        is_primary: false,
      });

      expect(meeting1Result.success).toBe(true);
      expect(meeting2Result.success).toBe(true);

      // Retrieve contact and verify all data is properly populated
      const retrievedResult = await contactService.getById(contactId);
      expect(retrievedResult.success).toBe(true);

      const contact = retrievedResult.data!;

      // Verify basic contact info
      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      expect(contact.email).toBe('john@primary.com'); // Primary email
      expect(contact.phone).toBe('+1234567890'); // Primary phone

      // Verify emails array
      expect(contact.emails).toBeDefined();
      expect(contact.emails!.length).toBe(3); // Including primary email

      const emails = contact.emails!;
      const workEmail = emails.find((e) => e.email === 'john@work.com');
      const personalEmail = emails.find((e) => e.email === 'john@personal.com');
      const primaryEmail = emails.find((e) => e.is_primary);

      expect(workEmail).toBeDefined();
      expect(workEmail!.type).toBe('work');
      expect(personalEmail).toBeDefined();
      expect(personalEmail!.type).toBe('personal');
      expect(primaryEmail).toBeDefined();
      expect(primaryEmail!.email).toBe('john@primary.com');

      // Verify phones array
      expect(contact.phones).toBeDefined();
      expect(contact.phones!.length).toBe(3); // Including primary phone

      const phones = contact.phones!;
      const mobilePhone = phones.find((p) => p.phone === '+0987654321');
      const homePhone = phones.find((p) => p.phone === '+1111111111');
      const primaryPhone = phones.find((p) => p.is_primary);

      expect(mobilePhone).toBeDefined();
      expect(mobilePhone!.type).toBe('mobile');
      expect(homePhone).toBeDefined();
      expect(homePhone!.type).toBe('home');
      expect(homePhone!.is_whatsapp).toBe(true);
      expect(primaryPhone).toBeDefined();
      expect(primaryPhone!.phone).toBe('+1234567890');

      // Verify meeting_ids array
      expect(contact.meeting_ids).toBeDefined();
      expect(contact.meeting_ids!.length).toBe(2);

      const meetings = contact.meeting_ids!;
      const zoomMeeting = meetings.find((m) => m.platform === 'zoom');
      const googleMeeting = meetings.find((m) => m.platform === 'google_meet');
      const primaryMeeting = meetings.find((m) => m.is_primary);

      expect(zoomMeeting).toBeDefined();
      expect(zoomMeeting!.meeting_id).toBe('123-456-789');
      expect(googleMeeting).toBeDefined();
      expect(googleMeeting!.meeting_id).toBe('meet.google.com/abc-def-ghi');
      expect(primaryMeeting).toBeDefined();
      expect(primaryMeeting!.platform).toBe('zoom');
    });
  });

  describe('Contact Method Retrieval and Filtering', () => {
    let contactId: string;

    beforeEach(async () => {
      // Setup test contact with multi-field data
      const contactResult = await contactService.create({
        first_name: 'Jane',
        last_name: 'Smith',
        user_id: 'test-user-123',
        email: 'jane@primary.com',
      });

      contactId = contactResult.data!.id;

      // Add test data
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'jane@work.com',
        is_primary: true,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'jane@personal.com',
        is_primary: false,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'phone',
        subtype: 'work',
        value: '+1234567890',
        is_primary: true,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: 'meeting-123',
        is_primary: true,
      });
    });

    it('should retrieve all contact methods', async () => {
      const result = await contactService.getContactMethods(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(5); // primary email + 2 emails + 1 phone + 1 meeting
    });

    it('should filter contact methods by type', async () => {
      const emailsResult = await contactService.getContactMethods(
        contactId,
        'email'
      );
      expect(emailsResult.success).toBe(true);
      expect(emailsResult.data!.every((m) => m.method_type === 'email')).toBe(
        true
      );

      const phonesResult = await contactService.getContactMethods(
        contactId,
        'phone'
      );
      expect(phonesResult.success).toBe(true);
      expect(phonesResult.data!.length).toBe(1);
      expect(phonesResult.data![0].method_type).toBe('phone');

      const meetingsResult = await contactService.getContactMethods(
        contactId,
        'meeting'
      );
      expect(meetingsResult.success).toBe(true);
      expect(meetingsResult.data!.length).toBe(1);
      expect(meetingsResult.data![0].method_type).toBe('meeting');
    });
  });

  describe('Contact Method Updates and Deletions', () => {
    let contactId: string;
    let emailMethodId: string;
    let phoneMethodId: string;
    let meetingMethodId: string;

    beforeEach(async () => {
      const contactResult = await contactService.create({
        first_name: 'Bob',
        last_name: 'Wilson',
        user_id: 'test-user-123',
      });

      contactId = contactResult.data!.id;

      // Add contact methods and store their IDs
      const emailResult = await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'bob@work.com',
        is_primary: true,
      });
      emailMethodId = emailResult.data!.id;

      const phoneResult = await contactService.addContactMethod(contactId, {
        method_type: 'phone',
        subtype: 'work',
        value: '+1234567890',
        is_primary: true,
      });
      phoneMethodId = phoneResult.data!.id;

      const meetingResult = await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: 'original-meeting-id',
        is_primary: true,
      });
      meetingMethodId = meetingResult.data!.id;
    });

    it('should update contact method values', async () => {
      // Update email
      const emailUpdateResult = await contactService.updateContactMethod(
        emailMethodId,
        {
          value: 'bob@updated.com',
          subtype: 'personal',
        }
      );
      expect(emailUpdateResult.success).toBe(true);

      // Update meeting ID
      const meetingUpdateResult = await contactService.updateContactMethod(
        meetingMethodId,
        {
          value: 'updated-meeting-id',
          subtype: 'teams',
        }
      );
      expect(meetingUpdateResult.success).toBe(true);

      // Verify updates
      const contactResult = await contactService.getById(contactId);
      const contact = contactResult.data!;

      const updatedEmail = contact.emails!.find((e) => e.id === emailMethodId);
      expect(updatedEmail!.email).toBe('bob@updated.com');
      expect(updatedEmail!.type).toBe('personal');

      const updatedMeeting = contact.meeting_ids!.find(
        (m) => m.id === meetingMethodId
      );
      expect(updatedMeeting!.meeting_id).toBe('updated-meeting-id');
      expect(updatedMeeting!.platform).toBe('teams');
    });

    it('should delete contact methods', async () => {
      // Delete email method
      const deleteResult =
        await contactService.removeContactMethod(emailMethodId);
      expect(deleteResult.success).toBe(true);

      // Verify deletion
      const emailsResult = await contactService.getContactMethods(
        contactId,
        'email'
      );
      expect(emailsResult.data!.length).toBe(0);

      // Verify other methods still exist
      const phonesResult = await contactService.getContactMethods(
        contactId,
        'phone'
      );
      expect(phonesResult.data!.length).toBe(1);

      const meetingsResult = await contactService.getContactMethods(
        contactId,
        'meeting'
      );
      expect(meetingsResult.data!.length).toBe(1);
    });
  });

  describe('Primary Field Management', () => {
    let contactId: string;

    beforeEach(async () => {
      const contactResult = await contactService.create({
        first_name: 'Alice',
        last_name: 'Johnson',
        user_id: 'test-user-123',
      });

      contactId = contactResult.data!.id;
    });

    it('should properly manage primary email designation', async () => {
      // Add first email as primary
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'alice@work.com',
        is_primary: true,
      });

      // Add second email as non-primary
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'alice@personal.com',
        is_primary: false,
      });

      // Add third email as primary (should update previous primary)
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'other',
        value: 'alice@other.com',
        is_primary: true,
      });

      // Verify only one primary email exists
      const contactResult = await contactService.getById(contactId);
      const contact = contactResult.data!;

      const primaryEmails = contact.emails!.filter((e) => e.is_primary);
      expect(primaryEmails.length).toBe(1);
      expect(primaryEmails[0].email).toBe('alice@other.com');

      // Verify contact.email field reflects primary email
      expect(contact.email).toBe('alice@other.com');
    });

    it('should handle primary meetings correctly', async () => {
      // Add multiple meetings with different primary status
      await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: 'meeting-1',
        is_primary: false,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'teams',
        value: 'meeting-2',
        is_primary: true,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'google_meet',
        value: 'meeting-3',
        is_primary: false,
      });

      // Verify primary meeting
      const contactResult = await contactService.getById(contactId);
      const contact = contactResult.data!;

      const primaryMeetings = contact.meeting_ids!.filter((m) => m.is_primary);
      expect(primaryMeetings.length).toBe(1);
      expect(primaryMeetings[0].meeting_id).toBe('meeting-2');
      expect(primaryMeetings[0].platform).toBe('teams');
    });
  });

  describe('Validation and Error Handling', () => {
    let contactId: string;

    beforeEach(async () => {
      const contactResult = await contactService.create({
        first_name: 'Test',
        last_name: 'User',
        user_id: 'test-user-123',
      });

      contactId = contactResult.data!.id;
    });

    it('should validate email format', async () => {
      const invalidEmailResult = await contactService.addContactMethod(
        contactId,
        {
          method_type: 'email',
          subtype: 'work',
          value: 'invalid-email-format',
          is_primary: true,
        }
      );

      expect(invalidEmailResult.success).toBe(false);
      expect(invalidEmailResult.message).toContain('Invalid email format');
    });

    it('should validate phone format', async () => {
      const invalidPhoneResult = await contactService.addContactMethod(
        contactId,
        {
          method_type: 'phone',
          subtype: 'work',
          value: 'invalid-phone',
          is_primary: true,
        }
      );

      expect(invalidPhoneResult.success).toBe(false);
      expect(invalidPhoneResult.message).toContain('Invalid phone format');
    });

    it('should prevent duplicate emails across contacts', async () => {
      // Add email to first contact
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'duplicate@test.com',
        is_primary: true,
      });

      // Create second contact
      const contact2Result = await contactService.create({
        first_name: 'Second',
        last_name: 'User',
        user_id: 'test-user-123',
      });

      // Try to add same email to second contact
      const duplicateResult = await contactService.addContactMethod(
        contact2Result.data!.id,
        {
          method_type: 'email',
          subtype: 'work',
          value: 'duplicate@test.com',
          is_primary: true,
        }
      );

      expect(duplicateResult.success).toBe(false);
      expect(duplicateResult.message).toContain('already exists');
    });

    it('should handle non-existent contact method updates gracefully', async () => {
      const nonExistentId = 'non-existent-method-id';

      const updateResult = await contactService.updateContactMethod(
        nonExistentId,
        {
          value: 'new-value',
        }
      );

      expect(updateResult.success).toBe(false);
      expect(updateResult.message).toContain('not found');
    });
  });

  describe('Bulk Operations', () => {
    it('should handle contact deletion with cascading contact method removal', async () => {
      // Create contact with multiple contact methods
      const contactResult = await contactService.create({
        first_name: 'ToDelete',
        last_name: 'User',
        user_id: 'test-user-123',
      });

      const contactId = contactResult.data!.id;

      // Add multiple contact methods
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'work',
        value: 'delete@test.com',
        is_primary: true,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'phone',
        subtype: 'work',
        value: '+1234567890',
        is_primary: true,
      });

      await contactService.addContactMethod(contactId, {
        method_type: 'meeting',
        subtype: 'zoom',
        value: 'delete-meeting',
        is_primary: true,
      });

      // Verify contact methods exist
      const methodsResult = await contactService.getContactMethods(contactId);
      expect(methodsResult.data!.length).toBe(3);

      // Delete contact
      const deleteResult = await contactService.delete(contactId);
      expect(deleteResult.success).toBe(true);

      // Verify contact methods are also deleted (cascading delete)
      const afterDeleteResult =
        await contactService.getContactMethods(contactId);
      expect(afterDeleteResult.data!.length).toBe(0);
    });
  });
});
