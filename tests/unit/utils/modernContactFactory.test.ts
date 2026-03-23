import { 
  createModernMockContact, 
  createContactServiceInput,
  ContactPresets,
  createMockContactEmail,
  createMockContactPhone 
} from '../../utils/modernContactFactory';

describe('Modern Contact Factory', () => {
  describe('createModernMockContact', () => {
    it('should create basic contact with modern schema', () => {
      const contact = createModernMockContact({
        first_name: 'John',
        last_name: 'Doe',
        includeEmails: true,
        includePhones: true,
      });

      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      expect(contact.id).toBeDefined();
      expect(contact.created_at).toBeDefined();
      expect(contact.updated_at).toBeDefined();
      
      // Should have modern arrays
      expect(contact.emails).toHaveLength(1);
      expect(contact.emails![0].email).toBe('john.doe@example.com');
      expect(contact.emails![0].is_primary).toBe(true);
      
      expect(contact.phones).toHaveLength(1);
      expect(contact.phones![0].phone).toBe('+1-555-0123');
      expect(contact.phones![0].is_primary).toBe(true);

      // Legacy compatibility fields populated from arrays
      expect(contact.email).toBe('john.doe@example.com');
      expect(contact.phone).toBe('+1-555-0123');
    });

    it('should create contact with modern format arrays', () => {
      const contact = createModernMockContact({
        first_name: 'Jane',
        last_name: 'Smith',
        emails: [
          { email: 'jane@work.com', type: 'work', is_primary: true },
          { email: 'jane@personal.com', type: 'personal', is_primary: false },
        ],
        phones: [
          { phone: '+1-555-1111', type: 'mobile', is_primary: true },
          { phone: '+1-555-2222', type: 'work', is_primary: false },
        ],
      });

      expect(contact.emails).toHaveLength(2);
      expect(contact.phones).toHaveLength(2);
      
      // Legacy fields should use primary values
      expect(contact.email).toBe('jane@work.com');
      expect(contact.phone).toBe('+1-555-1111');
    });

    it('should create comprehensive contact with all data types', () => {
      const contact = createModernMockContact({
        includeMultipleEmails: true,
        includeMultiplePhones: true,
        includeAddresses: true,
        includeMeetingIds: true,
        includeCompanies: true,
      });

      expect(contact.emails?.length).toBeGreaterThan(0);
      expect(contact.phones?.length).toBeGreaterThan(0);
      expect(contact.addresses?.length).toBeGreaterThan(0);
      expect(contact.meetingIds?.length).toBeGreaterThan(0);
      expect(contact.companies?.length).toBeGreaterThan(0);
    });
  });

  describe('createContactServiceInput', () => {
    it('should create modern format arrays by default', () => {
      const input = createContactServiceInput({
        first_name: 'Service',
        last_name: 'Test',
        includeEmails: true,
        includePhones: true,
      });

      expect(input.first_name).toBe('Service');
      expect(input.last_name).toBe('Test');
      expect(input.emails).toHaveLength(1);
      expect(input.emails[0].value).toBe('service.test@example.com');
      expect(input.phones).toHaveLength(1);
      expect(input.phones[0].value).toBe('+1-555-0123');
      expect(input.user_id).toBeDefined();
    });

    it('should create service input with provided arrays', () => {
      const input = createContactServiceInput({
        first_name: 'Modern',
        last_name: 'Test',
        emails: [{ email: 'modern@example.com' }],
        phones: [{ phone: '+1-555-8888' }],
      });

      expect(input.emails).toHaveLength(1);
      expect(input.emails![0].value).toBe('modern@example.com');
      expect(input.emails![0].isPrimary).toBe(true);
      
      expect(input.phones).toHaveLength(1);
      expect(input.phones![0].value).toBe('+1-555-8888');
      expect(input.phones![0].isPrimary).toBe(true);
    });
  });

  describe('ContactPresets', () => {
    it('should create basic preset contact', () => {
      const contact = ContactPresets.basic();
      
      expect(contact.first_name).toBe('John');
      expect(contact.last_name).toBe('Doe');
      expect(contact.email).toBeDefined();
      expect(contact.phone).toBeDefined();
    });

    it('should create multi-contact preset', () => {
      const contact = ContactPresets.multiContact();
      
      expect(contact.emails?.length).toBeGreaterThan(1);
      expect(contact.phones?.length).toBeGreaterThan(1);
    });

    it('should create comprehensive preset contact', () => {
      const contact = ContactPresets.comprehensive();
      
      expect(contact.emails?.length).toBeGreaterThan(0);
      expect(contact.phones?.length).toBeGreaterThan(0);
      expect(contact.addresses?.length).toBeGreaterThan(0);
      expect(contact.meetingIds?.length).toBeGreaterThan(0);
      expect(contact.companies?.length).toBeGreaterThan(0);
    });

    it('should create minimal preset contact', () => {
      const contact = ContactPresets.minimal();
      
      expect(contact.first_name).toBeDefined();
      expect(contact.last_name).toBeDefined();
      expect(contact.emails).toBeUndefined();
      expect(contact.phones).toBeUndefined();
    });
  });

  describe('Individual component factories', () => {
    it('should create contact email', () => {
      const email = createMockContactEmail({
        email: 'test@example.com',
        type: 'work',
        is_primary: true,
      });

      expect(email.id).toBeDefined();
      expect(email.contact_id).toBeDefined();
      expect(email.email).toBe('test@example.com');
      expect(email.type).toBe('work');
      expect(email.is_primary).toBe(true);
      expect(email.created_at).toBeDefined();
    });

    it('should create contact phone', () => {
      const phone = createMockContactPhone({
        phone: '+1-555-1234',
        type: 'mobile',
        is_whatsapp: true,
      });

      expect(phone.id).toBeDefined();
      expect(phone.contact_id).toBeDefined();
      expect(phone.phone).toBe('+1-555-1234');
      expect(phone.type).toBe('mobile');
      expect(phone.is_whatsapp).toBe(true);
      expect(phone.created_at).toBeDefined();
    });
  });
});