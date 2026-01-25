import { vi } from 'vitest';
import type { Contact } from '../../src/types/database';

/**
 * Helper for UI component tests with modern contact schema
 * Provides utilities for creating test contacts that match the new structure
 */
export class ContactUITestHelper {
  /**
   * Create a mock contact with modern schema structure
   * UI components should expect emails/phones as arrays, not single values
   */
  static createMockContact(overrides: Partial<any> = {}): Contact {
    const defaultContact: Contact = {
      id: overrides.id || 'test-contact-id',
      user_id: overrides.user_id || 'test-user',
      first_name: overrides.first_name || 'John',
      last_name: overrides.last_name || 'Doe',
      display_name: overrides.display_name || `${overrides.first_name || 'John'} ${overrides.last_name || 'Doe'}`,
      notes: overrides.notes || null,
      bio: overrides.bio || null,
      tags: overrides.tags || [],
      created_at: overrides.created_at || new Date().toISOString(),
      updated_at: overrides.updated_at || new Date().toISOString(),
      last_contacted: overrides.last_contacted || null,
      contact_frequency: overrides.contact_frequency || null,
      
      // Modern schema: emails and phones are arrays of objects
      emails: overrides.emails || (overrides.email ? [{
        id: 'email-1',
        email: overrides.email,
        type: 'work',
        is_primary: true
      }] : []),
      
      phones: overrides.phones || (overrides.phone ? [{
        id: 'phone-1', 
        phone: overrides.phone,
        type: 'work',
        is_primary: true
      }] : []),
      
      // Meeting IDs array
      meeting_ids: overrides.meeting_ids || [],
      
      // Legacy single fields for backward compatibility (deprecated)
      email: overrides.email || undefined,
      phone: overrides.phone || undefined,
      
      // Company relationship (now in employments table)
      company: overrides.company || undefined,
      job_title: overrides.job_title || undefined,
      
      // Optional fields
      address: overrides.address || undefined,
      linkedin: overrides.linkedin || undefined,
      twitter: overrides.twitter || undefined,
      website: overrides.website || undefined,
      birthday: overrides.birthday || undefined,
      
      // Metadata
      is_archived: overrides.is_archived || false,
      metadata: overrides.metadata || {}
    };

    return defaultContact;
  }

  /**
   * Create multiple mock contacts
   */
  static createMockContacts(count: number, baseOverrides: Partial<any> = {}): Contact[] {
    return Array.from({ length: count }, (_, i) => 
      this.createMockContact({
        ...baseOverrides,
        id: `contact-${i + 1}`,
        first_name: `First${i + 1}`,
        last_name: `Last${i + 1}`,
        display_name: `First${i + 1} Last${i + 1}`
      })
    );
  }

  /**
   * Convert old contact format to modern format
   * Useful for updating existing test data
   */
  static modernizeContact(oldContact: any): Contact {
    const modernContact = { ...oldContact };
    
    // Convert single email to emails array if needed
    if (oldContact.email && !oldContact.emails) {
      modernContact.emails = [{
        id: 'email-1',
        email: oldContact.email,
        type: 'work',
        is_primary: true
      }];
    }
    
    // Convert single phone to phones array if needed
    if (oldContact.phone && !oldContact.phones) {
      modernContact.phones = [{
        id: 'phone-1',
        phone: oldContact.phone,
        type: 'work',
        is_primary: true
      }];
    }
    
    // Ensure display_name exists
    if (!modernContact.display_name && modernContact.first_name && modernContact.last_name) {
      modernContact.display_name = `${modernContact.first_name} ${modernContact.last_name}`;
    }
    
    // Ensure arrays exist
    modernContact.emails = modernContact.emails || [];
    modernContact.phones = modernContact.phones || [];
    modernContact.meeting_ids = modernContact.meeting_ids || [];
    modernContact.tags = modernContact.tags || [];
    
    return modernContact;
  }

  /**
   * Create mock API response for contact operations
   */
  static createMockApiResponse(success: boolean = true, data?: any, error?: string) {
    return {
      success,
      data: data || null,
      error: error || undefined,
      message: error || undefined
    };
  }

  /**
   * Create mock window.api object for testing
   */
  static createMockWindowApi() {
    return {
      invoke: vi.fn().mockImplementation((event: string, ...args: any[]) => {
        switch (event) {
          case 'contact:getAll':
            return Promise.resolve(this.createMockContacts(2));
          case 'contact:getById':
            return Promise.resolve(this.createMockApiResponse(true, this.createMockContact()));
          case 'contact:create':
            return Promise.resolve(this.createMockApiResponse(true, this.createMockContact(args[0])));
          case 'contact:update':
            return Promise.resolve(this.createMockApiResponse(true, this.createMockContact(args[1])));
          case 'contact:delete':
            return Promise.resolve(this.createMockApiResponse(true));
          case 'contact:search':
            return Promise.resolve(this.createMockContacts(1));
          case 'contact:getContactMethods':
            return Promise.resolve(this.createMockApiResponse(true, []));
          default:
            return Promise.resolve(null);
        }
      }),
      on: vi.fn(),
      off: vi.fn(),
      send: vi.fn()
    };
  }

  /**
   * Assert contact display in UI components
   */
  static assertContactDisplay(element: HTMLElement, contact: Contact) {
    const { getByText, queryByText } = require('@testing-library/react');
    
    // Check name display
    expect(element).toHaveTextContent(contact.first_name);
    expect(element).toHaveTextContent(contact.last_name);
    
    // Check email display (from array)
    if (contact.emails && contact.emails.length > 0) {
      const primaryEmail = contact.emails.find(e => e.is_primary) || contact.emails[0];
      expect(element).toHaveTextContent(primaryEmail.email);
    }
    
    // Check phone display (from array)
    if (contact.phones && contact.phones.length > 0) {
      const primaryPhone = contact.phones.find(p => p.is_primary) || contact.phones[0];
      expect(element).toHaveTextContent(primaryPhone.phone);
    }
    
    // Company is optional and may not be displayed
    if (contact.company) {
      // May or may not be shown depending on component
    }
  }

  /**
   * Create form data matching EditContactModal expectations
   */
  static createContactFormData(contact: Partial<Contact> = {}) {
    return {
      first_name: contact.first_name || '',
      last_name: contact.last_name || '',
      display_name: contact.display_name || '',
      notes: contact.notes || '',
      bio: contact.bio || '',
      
      // Modern format for UI
      emails: contact.emails || [],
      phones: contact.phones || [],
      meeting_ids: contact.meeting_ids || [],
      
      // Optional fields
      company: contact.company || '',
      job_title: contact.job_title || '',
      address: contact.address || '',
      linkedin: contact.linkedin || '',
      twitter: contact.twitter || '',
      website: contact.website || '',
      tags: contact.tags || []
    };
  }

  /**
   * Mock contact methods for the new schema
   */
  static createMockContactMethods(contactId: string) {
    return {
      emails: [
        {
          id: 'method-email-1',
          contact_id: contactId,
          method_type: 'email',
          subtype: 'work',
          value: 'john@example.com',
          is_primary: true,
          created_at: new Date().toISOString()
        }
      ],
      phones: [
        {
          id: 'method-phone-1',
          contact_id: contactId,
          method_type: 'phone',
          subtype: 'mobile',
          value: '+1234567890',
          is_primary: true,
          created_at: new Date().toISOString()
        }
      ],
      meetings: [
        {
          id: 'method-meeting-1',
          contact_id: contactId,
          method_type: 'meeting',
          subtype: 'zoom',
          value: '123-456-789',
          is_primary: true,
          created_at: new Date().toISOString()
        }
      ]
    };
  }
}

export default ContactUITestHelper;