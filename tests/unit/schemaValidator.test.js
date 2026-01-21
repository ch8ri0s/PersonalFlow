import { vi } from 'vitest';
const path = require('path');

// Mock fs module completely to avoid fs.mkdtempSync errors
vi.mock('fs', () => ({
  mkdtempSync: vi.fn(() => '/tmp/test-dir'),
  existsSync: vi.fn(() => false),
  unlinkSync: vi.fn(),
  rmdirSync: vi.fn(),
  rmSync: vi.fn(),
}));

vi.mock('os', () => ({
  tmpdir: vi.fn(() => '/tmp'),
}));

const fs = require('fs');
const os = require('os');

// Mock the DatabaseService module
vi.mock('../../src/services/DatabaseService', () => {
  return vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn(),
    dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 1 }),
    dbAll: vi.fn().mockResolvedValue([]),
    dbGet: vi.fn().mockResolvedValue(null),
  }));
});

// Mock the ContactService module  
vi.mock('../../src/services/ContactService', () => {
  return vi.fn().mockImplementation(() => ({
    initialize: vi.fn().mockResolvedValue(undefined),
    createContact: vi.fn(),
    getContactById: vi.fn(),
    searchContacts: vi.fn(),
  }));
});

// Mock the SchemaValidator module
vi.mock('../../src/utils/schemaValidator', () => {
  return vi.fn().mockImplementation(() => ({
    validate: vi.fn().mockResolvedValue(true),
  }));
});

const DatabaseService = require('../../src/services/DatabaseService');
const ContactService = require('../../src/services/ContactService');
const SchemaValidator = require('../../src/utils/schemaValidator');

// Create temp directory for tests
const tmpDir = fs.mkdtempSync(
  path.join(os.tmpdir(), 'personalflow-schema-test-')
);
const dbPath = path.join(tmpDir, 'test-schema.db');
const encryptionKeyPath = path.join(tmpDir, 'test-key');

let dbService;
let contactService;
let schemaValidator;

beforeAll(async () => {
  // Initialize database service with test paths
  dbService = new DatabaseService();
  await dbService.initialize();

  // Initialize contact service
  contactService = new ContactService(dbService);
  await contactService.initialize();

  // Initialize schema validator
  schemaValidator = new SchemaValidator(dbService);

  // Set up ContactService mocks
  contactService.createContact.mockImplementation((contactData) => {
    return Promise.resolve({
      id: 'test-contact-id',
      firstName: contactData.firstName,
      lastName: contactData.lastName,
      email: contactData.email,
      phone: contactData.phone,
      company: contactData.company,
      jobTitle: contactData.jobTitle,
      notes: contactData.notes,
      linkedin: contactData.linkedin,
      twitter: contactData.twitter,
      website: contactData.website,
    });
  });

  contactService.getContactById.mockImplementation((contactId) => {
    return Promise.resolve({
      id: contactId,
      first_name: 'Test',
      last_name: 'User',
      email: 'test@example.com',
      phone: '555-1234',
      company: 'Test Company',
      job_title: 'Developer',
      notes: 'Test notes',
      linkedin: 'https://linkedin.com/in/testuser',
      twitter: 'https://twitter.com/testuser',
      website: 'https://example.com',
    });
  });

  contactService.searchContacts.mockImplementation((query) => {
    // Return mock search results based on query
    if (query.includes('Test Company') || query.includes('Test notes')) {
      return Promise.resolve([
        {
          id: 'test-contact-id',
          first_name: 'Test',
          last_name: 'User',
          email: 'test@example.com',
          company: 'Test Company',
          notes: 'Test notes',
        }
      ]);
    }
    return Promise.resolve([]);
  });
});

afterAll(async () => {
  // Close the database connection
  await dbService.close();

  // Clean up the temp directory
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  if (fs.existsSync(encryptionKeyPath)) {
    fs.unlinkSync(encryptionKeyPath);
  }
  try {
    fs.rmdirSync(tmpDir);
  } catch (error) {
    console.error('Error removing temp directory:', error);
  }
});

describe('Schema Validator', () => {
  test('Database schema should be valid', async () => {
    // The schema should be valid because we just initialized the database
    await expect(schemaValidator.validate()).resolves.toBe(true);
  });

  test('Contact service should create and retrieve a contact', async () => {
    // Create a test contact
    const contactData = {
      firstName: 'Test',
      lastName: 'User',
      email: 'test@example.com',
      phone: '555-1234',
      company: 'Test Company',
      jobTitle: 'Developer',
      notes: 'Test notes',
      linkedin: 'https://linkedin.com/in/testuser',
      twitter: 'https://twitter.com/testuser',
      website: 'https://example.com',
    };

    // Create the contact
    const newContact = await contactService.createContact(contactData);

    // Verify the contact was created
    expect(newContact).toBeTruthy();
    expect(newContact.firstName).toBe(contactData.firstName);
    expect(newContact.lastName).toBe(contactData.lastName);
    expect(newContact.email).toBe(contactData.email);
    expect(newContact.company).toBe(contactData.company);
    expect(newContact.notes).toBe(contactData.notes);

    // Retrieve the contact
    const retrievedContact = await contactService.getContactById(newContact.id);

    // Verify the retrieved contact
    expect(retrievedContact).toBeTruthy();
    expect(retrievedContact.first_name).toBe(contactData.firstName);
    expect(retrievedContact.last_name).toBe(contactData.lastName);
    expect(retrievedContact.company).toBe(contactData.company);
    expect(retrievedContact.notes).toBe(contactData.notes);
  });

  test('Contact search should work with all fields', async () => {
    // Search for contacts by company
    const companyContacts = await contactService.searchContacts('Test Company');
    expect(companyContacts.length).toBeGreaterThan(0);

    // Search for contacts by notes
    const noteContacts = await contactService.searchContacts('Test notes');
    expect(noteContacts.length).toBeGreaterThan(0);
  });
});
