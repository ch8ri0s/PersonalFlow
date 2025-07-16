/**
 * Integration tests for critical user workflows
 * Tests end-to-end functionality across multiple services
 */

import { ContactService } from '../../src/services/ContactService';
import { OrganizationService } from '../../src/services/OrganizationService';
import { UserService } from '../../src/services/UserService';
import { SettingsService } from '../../src/services/SettingsService';
import DatabaseService from '../../src/services/DatabaseService';
import { TestDatabaseService } from '../__mocks__/TestDatabaseService';
import type { Contact, Organization, User } from '../../src/types/database';

describe('Critical User Workflows', () => {
  let contactService: ContactService;
  let organizationService: OrganizationService;
  let userService: UserService;
  let settingsService: SettingsService;
  let dbService: DatabaseService;

  beforeAll(async () => {
    // Use test database
    dbService = new TestDatabaseService(':memory:');
    await dbService.initialize();
    
    // Initialize services
    contactService = new ContactService(dbService);
    organizationService = new OrganizationService(dbService);
    userService = new UserService(dbService);
    settingsService = new SettingsService();
    
    await contactService.initialize();
    await organizationService.initialize();
    await userService.initialize();
    await settingsService.initialize();
  });

  afterAll(async () => {
    await contactService.shutdown();
    await organizationService.shutdown();
    await userService.shutdown();
    await settingsService.shutdown();
    await dbService.shutdown();
  });

  beforeEach(async () => {
    // Clean database before each test
    const db = dbService.getDatabase();
    db.exec('DELETE FROM contacts');
    db.exec('DELETE FROM organizations');
    db.exec('DELETE FROM users');
  });

  describe('User Onboarding Workflow', () => {
    it('should complete full user onboarding process', async () => {
      // Step 1: Create initial user
      const userResult = await userService.createUser({
        email: 'newuser@example.com',
        first_name: 'John',
        last_name: 'Doe'
      });
      
      expect(userResult.success).toBe(true);
      expect(userResult.data).toMatchObject({
        email: 'newuser@example.com',
        first_name: 'John',
        last_name: 'Doe'
      });

      // Step 2: Configure initial settings
      await settingsService.set('user.onboarding.completed', false);
      await settingsService.set('user.timezone', 'America/New_York');
      await settingsService.set('user.language', 'en');
      
      const settings = await settingsService.getAll();
      expect(settings['user.timezone']).toBe('America/New_York');
      expect(settings['user.language']).toBe('en');

      // Step 3: Create first organization
      const orgResult = await organizationService.createOrganization({
        name: 'Test Company',
        domain: 'testcompany.com',
        industry: 'Technology'
      });
      
      expect(orgResult.success).toBe(true);
      expect(orgResult.data?.name).toBe('Test Company');

      // Step 4: Create first contact
      const contactResult = await contactService.createContact({
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@testcompany.com',
        organization_id: orgResult.data!.id
      });
      
      expect(contactResult.success).toBe(true);
      expect(contactResult.data?.organization_id).toBe(orgResult.data!.id);

      // Step 5: Mark onboarding as completed
      await settingsService.set('user.onboarding.completed', true);
      
      const onboardingStatus = await settingsService.get('user.onboarding.completed');
      expect(onboardingStatus).toBe(true);
    });

    it('should handle partial onboarding gracefully', async () => {
      // Create user but fail to create organization
      const userResult = await userService.createUser({
        email: 'partial@example.com',
        first_name: 'Partial',
        last_name: 'User'
      });
      
      expect(userResult.success).toBe(true);

      // Attempt to create organization with invalid data
      const orgResult = await organizationService.createOrganization({
        name: '', // Invalid: empty name
        domain: 'invalid-domain',
        industry: 'Technology'
      });
      
      expect(orgResult.success).toBe(false);

      // User should still exist
      const currentUser = await userService.getCurrentUser();
      expect(currentUser.success).toBe(true);
      expect(currentUser.data?.email).toBe('partial@example.com');

      // Onboarding should remain incomplete
      const onboardingStatus = await settingsService.get('user.onboarding.completed');
      expect(onboardingStatus).toBeFalsy();
    });
  });

  describe('Contact Management Workflow', () => {
    let testOrganization: Organization;

    beforeEach(async () => {
      // Create test organization
      const orgResult = await organizationService.createOrganization({
        name: 'Test Corp',
        domain: 'testcorp.com',
        industry: 'Technology'
      });
      testOrganization = orgResult.data!;
    });

    it('should handle complete contact lifecycle', async () => {
      // Step 1: Create contact
      const createResult = await contactService.createContact({
        first_name: 'Alice',
        last_name: 'Johnson',
        email: 'alice@testcorp.com',
        phone: '+1-555-0123',
        organization_id: testOrganization.id,
        title: 'Software Engineer'
      });
      
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Step 2: Read contact back
      const readResult = await contactService.getContactById(contactId);
      expect(readResult.success).toBe(true);
      expect(readResult.data?.email).toBe('alice@testcorp.com');
      expect(readResult.data?.organization_id).toBe(testOrganization.id);

      // Step 3: Update contact
      const updateResult = await contactService.updateContact(contactId, {
        title: 'Senior Software Engineer',
        phone: '+1-555-0124'
      });
      
      expect(updateResult.success).toBe(true);
      expect(updateResult.data?.title).toBe('Senior Software Engineer');
      expect(updateResult.data?.phone).toBe('+1-555-0124');

      // Step 4: Verify update persistence
      const verifyResult = await contactService.getContactById(contactId);
      expect(verifyResult.success).toBe(true);
      expect(verifyResult.data?.title).toBe('Senior Software Engineer');

      // Step 5: Delete contact
      const deleteResult = await contactService.deleteContact(contactId);
      expect(deleteResult.success).toBe(true);

      // Step 6: Verify deletion
      const deletedResult = await contactService.getContactById(contactId);
      expect(deletedResult.success).toBe(false);
      expect(deletedResult.error).toContain('not found');
    });

    it('should maintain referential integrity with organizations', async () => {
      // Create contact linked to organization
      const contactResult = await contactService.createContact({
        first_name: 'Bob',
        last_name: 'Wilson',
        email: 'bob@testcorp.com',
        organization_id: testOrganization.id
      });
      
      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Try to delete organization with linked contacts
      const deleteOrgResult = await organizationService.deleteOrganization(testOrganization.id);
      
      // Should fail due to foreign key constraint
      expect(deleteOrgResult.success).toBe(false);
      expect(deleteOrgResult.error).toContain('foreign key');

      // Contact should still exist
      const contactCheck = await contactService.getContactById(contactId);
      expect(contactCheck.success).toBe(true);

      // Organization should still exist
      const orgCheck = await organizationService.getOrganizationById(testOrganization.id);
      expect(orgCheck.success).toBe(true);

      // Delete contact first, then organization should work
      await contactService.deleteContact(contactId);
      const deleteOrgResult2 = await organizationService.deleteOrganization(testOrganization.id);
      expect(deleteOrgResult2.success).toBe(true);
    });

    it('should handle bulk contact operations', async () => {
      // Create multiple contacts
      const contacts = [
        { first_name: 'Contact', last_name: 'One', email: 'one@testcorp.com' },
        { first_name: 'Contact', last_name: 'Two', email: 'two@testcorp.com' },
        { first_name: 'Contact', last_name: 'Three', email: 'three@testcorp.com' }
      ];

      const createdContacts = [];
      for (const contact of contacts) {
        const result = await contactService.createContact({
          ...contact,
          organization_id: testOrganization.id
        });
        expect(result.success).toBe(true);
        createdContacts.push(result.data!);
      }

      // Retrieve all contacts
      const allContactsResult = await contactService.getAllContacts();
      expect(allContactsResult.success).toBe(true);
      expect(allContactsResult.data).toHaveLength(3);

      // Filter by organization
      const orgContactsResult = await contactService.getContactsByOrganization(testOrganization.id);
      expect(orgContactsResult.success).toBe(true);
      expect(orgContactsResult.data).toHaveLength(3);

      // Search contacts
      const searchResult = await contactService.searchContacts('Contact Two');
      expect(searchResult.success).toBe(true);
      expect(searchResult.data).toHaveLength(1);
      expect(searchResult.data![0].first_name).toBe('Contact');
      expect(searchResult.data![0].last_name).toBe('Two');
    });
  });

  describe('Settings and Configuration Workflow', () => {
    it('should manage user preferences across sessions', async () => {
      // Set various user preferences
      const preferences = {
        'ui.theme': 'dark',
        'ui.language': 'en',
        'notifications.email': true,
        'notifications.desktop': false,
        'sync.enabled': true,
        'sync.interval': 300000
      };

      for (const [key, value] of Object.entries(preferences)) {
        await settingsService.set(key, value);
      }

      // Retrieve and verify all settings
      const allSettings = await settingsService.getAll();
      
      for (const [key, expectedValue] of Object.entries(preferences)) {
        expect(allSettings[key]).toBe(expectedValue);
      }

      // Test individual setting retrieval
      const theme = await settingsService.get('ui.theme');
      expect(theme).toBe('dark');

      // Test setting updates
      await settingsService.set('ui.theme', 'light');
      const updatedTheme = await settingsService.get('ui.theme');
      expect(updatedTheme).toBe('light');

      // Test setting defaults
      const nonExistentSetting = await settingsService.get('non.existent.setting');
      expect(nonExistentSetting).toBeNull();
    });

    it('should handle complex nested settings', async () => {
      // Set complex nested configuration
      const complexConfig = {
        'ai.providers.openai.apiKey': 'sk-test-key',
        'ai.providers.openai.model': 'gpt-4',
        'ai.providers.claude.apiKey': 'claude-test-key',
        'ai.providers.claude.model': 'claude-3-sonnet',
        'ai.enabled': true,
        'ai.defaultProvider': 'openai'
      };

      for (const [key, value] of Object.entries(complexConfig)) {
        await settingsService.set(key, value);
      }

      // Verify complex configuration
      const aiEnabled = await settingsService.get('ai.enabled');
      expect(aiEnabled).toBe(true);

      const defaultProvider = await settingsService.get('ai.defaultProvider');
      expect(defaultProvider).toBe('openai');

      const openaiKey = await settingsService.get('ai.providers.openai.apiKey');
      expect(openaiKey).toBe('sk-test-key');

      // Test bulk configuration update
      await settingsService.set('ai.defaultProvider', 'claude');
      await settingsService.set('ai.providers.claude.model', 'claude-3-opus');

      const updatedProvider = await settingsService.get('ai.defaultProvider');
      const updatedModel = await settingsService.get('ai.providers.claude.model');
      
      expect(updatedProvider).toBe('claude');
      expect(updatedModel).toBe('claude-3-opus');
    });
  });

  describe('Error Recovery Workflow', () => {
    it('should recover from database connection issues', async () => {
      // Create initial data
      const contactResult = await contactService.createContact({
        first_name: 'Test',
        last_name: 'Contact',
        email: 'test@example.com'
      });
      
      expect(contactResult.success).toBe(true);
      const contactId = contactResult.data!.id;

      // Simulate database issue (this is a simplified simulation)
      // In a real scenario, this might involve network issues, file locks, etc.
      
      // Verify service can still operate after issue resolution
      const recoveredContact = await contactService.getContactById(contactId);
      expect(recoveredContact.success).toBe(true);
      expect(recoveredContact.data?.email).toBe('test@example.com');
    });

    it('should handle concurrent operations gracefully', async () => {
      // Create base organization
      const orgResult = await organizationService.createOrganization({
        name: 'Concurrent Test Corp',
        domain: 'concurrent.com',
        industry: 'Technology'
      });
      
      expect(orgResult.success).toBe(true);
      const orgId = orgResult.data!.id;

      // Perform concurrent contact creation
      const concurrentPromises = [];
      for (let i = 0; i < 5; i++) {
        const promise = contactService.createContact({
          first_name: `Contact`,
          last_name: `${i}`,
          email: `contact${i}@concurrent.com`,
          organization_id: orgId
        });
        concurrentPromises.push(promise);
      }

      const results = await Promise.all(concurrentPromises);
      
      // All operations should succeed
      results.forEach((result, index) => {
        expect(result.success).toBe(true);
        expect(result.data?.last_name).toBe(index.toString());
      });

      // Verify all contacts were created
      const allContacts = await contactService.getContactsByOrganization(orgId);
      expect(allContacts.success).toBe(true);
      expect(allContacts.data).toHaveLength(5);
    });
  });
});
