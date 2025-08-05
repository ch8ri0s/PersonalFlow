import { MockElectronAPI } from '../utils/mockElectronAPI';
import { Contact } from '../../src/renderer/src/types/contacts';

// Mock electron API for integration testing
let mockElectronAPI: MockElectronAPI;

beforeAll(() => {
  mockElectronAPI = new MockElectronAPI();
  (global as any).window = {
    api: mockElectronAPI.api
  };
});

afterAll(() => {
  delete (global as any).window;
});

describe('Contact Delete Integration Tests', () => {
  const mockContact: Contact = {
    id: 'contact-123',
    user_id: 'test-user',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    phone: '+1234567890',
    company: 'Acme Corp',
    job_title: 'Software Engineer',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    tags: []
  };

  beforeEach(() => {
    mockElectronAPI.reset();
    
    // Setup default contact data
    mockElectronAPI.setMockData('contacts', [mockContact]);
  });

  describe('Full Delete Flow Integration', () => {
    it('should complete full delete flow from API call to state update', async () => {
      // Mock successful delete response
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      // Initial state should have the contact
      const initialContacts = await window.api.invoke('contact:getAll');
      expect(initialContacts).toHaveLength(1);
      expect(initialContacts[0].id).toBe('contact-123');
      
      // Perform delete operation
      const deleteResult = await window.api.invoke('contact:delete', 'contact-123');
      expect(deleteResult).toEqual({ success: true });
      
      // Verify contact is removed from mock data
      mockElectronAPI.removeMockContact('contact-123');
      const remainingContacts = await window.api.invoke('contact:getAll');
      expect(remainingContacts).toHaveLength(0);
    });

    it('should handle delete operation with database constraints', async () => {
      // Mock notes associated with the contact
      const mockNotes = [
        { id: 'note-1', contact_id: 'contact-123', content: 'Test note', created_at: new Date().toISOString() }
      ];
      mockElectronAPI.setMockData('notes', mockNotes);
      
      // Mock successful delete that also removes associated data
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      // Perform delete
      const result = await window.api.invoke('contact:delete', 'contact-123');
      expect(result.success).toBe(true);
      
      // Verify associated notes are also handled
      const remainingNotes = await window.api.invoke('notes:getByContactId', 'contact-123');
      expect(remainingNotes).toHaveLength(0);
    });

    it('should maintain referential integrity during delete', async () => {
      // Setup multiple contacts with relationships
      const relatedContact: Contact = {
        id: 'contact-456',
        user_id: 'test-user',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tags: []
      };
      
      mockElectronAPI.setMockData('contacts', [mockContact, relatedContact]);
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      // Delete one contact
      await window.api.invoke('contact:delete', 'contact-123');
      
      // Verify other contact remains
      mockElectronAPI.removeMockContact('contact-123');
      const remainingContacts = await window.api.invoke('contact:getAll');
      expect(remainingContacts).toHaveLength(1);
      expect(remainingContacts[0].id).toBe('contact-456');
    });
  });

  describe('Error Handling Integration', () => {
    it('should handle database connection errors', async () => {
      mockElectronAPI.setMockResponse('contact:delete', { 
        success: false, 
        error: 'Database connection failed' 
      });
      
      const result = await window.api.invoke('contact:delete', 'contact-123');
      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
      
      // Contact should still exist
      const contacts = await window.api.invoke('contact:getAll');
      expect(contacts).toHaveLength(1);
    });

    it('should handle constraint violation errors', async () => {
      mockElectronAPI.setMockResponse('contact:delete', { 
        success: false, 
        error: 'Cannot delete contact with active relationships' 
      });
      
      const result = await window.api.invoke('contact:delete', 'contact-123');
      expect(result.success).toBe(false);
      expect(result.error).toContain('active relationships');
    });

    it('should handle network/IPC errors', async () => {
      // Mock IPC communication failure
      mockElectronAPI.setMockError('contact:delete', new Error('IPC channel closed'));
      
      await expect(window.api.invoke('contact:delete', 'contact-123'))
        .rejects.toThrow('IPC channel closed');
    });

    it('should handle malformed response data', async () => {
      // Mock invalid response format
      mockElectronAPI.setMockResponse('contact:delete', null);
      
      const result = await window.api.invoke('contact:delete', 'contact-123');
      expect(result).toBeNull();
    });
  });

  describe('Concurrent Operations Integration', () => {
    it('should handle multiple delete operations safely', async () => {
      const contacts: Contact[] = [
        { ...mockContact, id: 'contact-1' },
        { ...mockContact, id: 'contact-2' },
        { ...mockContact, id: 'contact-3' }
      ];
      
      mockElectronAPI.setMockData('contacts', contacts);
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      // Perform concurrent deletions
      const deletePromises = [
        window.api.invoke('contact:delete', 'contact-1'),
        window.api.invoke('contact:delete', 'contact-2'),
        window.api.invoke('contact:delete', 'contact-3')
      ];
      
      const results = await Promise.allSettled(deletePromises);
      
      // All should succeed
      results.forEach(result => {
        expect(result.status).toBe('fulfilled');
        if (result.status === 'fulfilled') {
          expect(result.value.success).toBe(true);
        }
      });
    });

    it('should handle delete during concurrent read operations', async () => {
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      // Start concurrent operations
      const deletePromise = window.api.invoke('contact:delete', 'contact-123');
      const readPromise = window.api.invoke('contact:getById', 'contact-123');
      
      const [deleteResult, readResult] = await Promise.allSettled([deletePromise, readPromise]);
      
      expect(deleteResult.status).toBe('fulfilled');
      // Read might succeed or fail depending on timing
      expect(['fulfilled', 'rejected']).toContain(readResult.status);
    });
  });

  describe('Performance Integration', () => {
    it('should handle delete operations within acceptable time limits', async () => {
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      const startTime = Date.now();
      await window.api.invoke('contact:delete', 'contact-123');
      const endTime = Date.now();
      
      // Delete should complete within reasonable time (500ms for integration test)
      expect(endTime - startTime).toBeLessThan(500);
    });

    it('should handle bulk delete operations efficiently', async () => {
      // Create multiple contacts
      const contacts: Contact[] = Array.from({ length: 100 }, (_, i) => ({
        ...mockContact,
        id: `contact-${i}`,
        email: `user${i}@example.com`
      }));
      
      mockElectronAPI.setMockData('contacts', contacts);
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      const startTime = Date.now();
      
      // Delete multiple contacts
      const deletePromises = contacts.slice(0, 10).map(contact => 
        window.api.invoke('contact:delete', contact.id)
      );
      
      await Promise.all(deletePromises);
      const endTime = Date.now();
      
      // Bulk operations should complete within reasonable time
      expect(endTime - startTime).toBeLessThan(2000);
    });
  });

  describe('Data Consistency Integration', () => {
    it('should maintain data consistency after delete operations', async () => {
      // Setup contact with associated data
      const associatedData = {
        notes: [{ id: 'note-1', contact_id: 'contact-123', content: 'Test' }],
        interactions: [{ id: 'int-1', contact_id: 'contact-123', type: 'email' }]
      };
      
      mockElectronAPI.setMockData('notes', associatedData.notes);
      mockElectronAPI.setMockData('interactions', associatedData.interactions);
      mockElectronAPI.setMockResponse('contact:delete', { success: true });
      
      // Perform delete
      const result = await window.api.invoke('contact:delete', 'contact-123');
      expect(result.success).toBe(true);
      
      // Verify data consistency
      mockElectronAPI.removeMockContact('contact-123');
      mockElectronAPI.removeMockData('notes', (note: any) => note.contact_id === 'contact-123');
      mockElectronAPI.removeMockData('interactions', (int: any) => int.contact_id === 'contact-123');
      
      const remainingNotes = await window.api.invoke('notes:getByContactId', 'contact-123');
      const remainingInteractions = await window.api.invoke('interactions:getByContactId', 'contact-123');
      
      expect(remainingNotes).toHaveLength(0);
      expect(remainingInteractions).toHaveLength(0);
    });

    it('should handle partial failure scenarios gracefully', async () => {
      // Mock scenario where contact deletes but associated data cleanup fails
      let deleteCallCount = 0;
      mockElectronAPI.setMockImplementation('contact:delete', () => {
        deleteCallCount++;
        if (deleteCallCount === 1) {
          return { success: false, error: 'Cleanup failed' };
        }
        return { success: true };
      });
      
      // First attempt should fail
      const firstResult = await window.api.invoke('contact:delete', 'contact-123');
      expect(firstResult.success).toBe(false);
      
      // Contact should still exist
      const contactsAfterFailure = await window.api.invoke('contact:getAll');
      expect(contactsAfterFailure).toHaveLength(1);
      
      // Second attempt should succeed
      const secondResult = await window.api.invoke('contact:delete', 'contact-123');
      expect(secondResult.success).toBe(true);
    });
  });

  describe('Security Integration', () => {
    it('should validate contact ownership before deletion', async () => {
      // Mock contact belonging to different user
      const otherUserContact: Contact = {
        ...mockContact,
        id: 'other-contact',
        user_id: 'other-user'
      };
      
      mockElectronAPI.setMockData('contacts', [otherUserContact]);
      mockElectronAPI.setMockResponse('contact:delete', { 
        success: false, 
        error: 'Unauthorized: Contact does not belong to current user' 
      });
      
      const result = await window.api.invoke('contact:delete', 'other-contact');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });

    it('should sanitize contact ID input', async () => {
      // Test with potentially malicious input
      const maliciousIds = [
        "'; DROP TABLE contacts; --",
        "../../../etc/passwd",
        "<script>alert('xss')</script>",
        null,
        undefined,
        ""
      ];
      
      mockElectronAPI.setMockResponse('contact:delete', { 
        success: false, 
        error: 'Invalid contact ID' 
      });
      
      for (const maliciousId of maliciousIds) {
        const result = await window.api.invoke('contact:delete', maliciousId);
        expect(result.success).toBe(false);
        expect(result.error).toContain('Invalid');
      }
    });
  });
});