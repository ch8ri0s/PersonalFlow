// tests/e2e/helpers/seed-data.ts

/**
 * Deterministic seed data for E2E tests.
 * All field names use snake_case (backend convention).
 */

export const SEED_CONTACTS = [
  {
    first_name: 'Alice',
    last_name: 'Johnson',
    email: 'alice.johnson@example.com',
    phone: '+1-555-0101',
    job_title: 'Product Manager',
  },
  {
    first_name: 'Bob',
    last_name: 'Smith',
    email: 'bob.smith@acme.com',
    phone: '+1-555-0102',
    job_title: 'Software Engineer',
  },
  {
    first_name: 'Carol',
    last_name: 'Williams',
    email: 'carol.williams@globex.com',
    phone: '+1-555-0103',
    job_title: 'VP of Sales',
  },
  {
    first_name: 'David',
    last_name: 'Brown',
    email: 'david.brown@initech.com',
    phone: '+1-555-0104',
    job_title: 'CTO',
  },
  {
    first_name: 'Eva',
    last_name: 'Davis',
    email: 'eva.davis@example.com',
    phone: '+1-555-0105',
    job_title: 'Designer',
  },
  {
    first_name: 'Frank',
    last_name: 'Miller',
    email: 'frank.miller@acme.com',
    phone: '+1-555-0106',
    job_title: 'Marketing Director',
  },
  {
    first_name: 'Grace',
    last_name: 'Wilson',
    email: 'grace.wilson@globex.com',
    phone: '+1-555-0107',
    job_title: 'Data Scientist',
  },
  {
    first_name: 'Henry',
    last_name: 'Moore',
    email: 'henry.moore@initech.com',
    phone: '+1-555-0108',
    job_title: 'Account Executive',
  },
  {
    first_name: 'Iris',
    last_name: 'Taylor',
    email: 'iris.taylor@example.com',
    phone: '+1-555-0109',
    job_title: 'HR Manager',
  },
  {
    first_name: 'Jack',
    last_name: 'Anderson',
    email: 'jack.anderson@acme.com',
    phone: '+1-555-0110',
    job_title: 'CEO',
  },
] as const;

export const SEED_COMPANIES = [
  { name: 'Acme Corp', domain: 'acme.com' },
  { name: 'Globex Industries', domain: 'globex.com' },
  { name: 'Initech', domain: 'initech.com' },
] as const;

export const SEED_DUPLICATE_PAIRS = [
  {
    original: {
      first_name: 'Alice',
      last_name: 'Johnson',
      email: 'alice.johnson@example.com',
    },
    duplicate: {
      first_name: 'Alicia',
      last_name: 'Johnson',
      email: 'a.johnson@example.com',
    },
  },
  {
    original: {
      first_name: 'Bob',
      last_name: 'Smith',
      email: 'bob.smith@acme.com',
    },
    duplicate: {
      first_name: 'Robert',
      last_name: 'Smith',
      email: 'bob.smith@acme.com',
    },
  },
] as const;

export const BOUNDARY_VALUES = {
  longName: 'A'.repeat(500),
  specialChars: '<script>alert("xss")</script>',
  unicode:
    '\u65E5\u672C\u8A9E\u30C6\u30B9\u30C8 \u4E2D\u6587\u6D4B\u8BD5 \u0627\u0644\u0639\u0631\u0628\u064A\u0629',
  emptyString: '',
  whitespaceOnly: '   ',
} as const;

export const TOTAL_ROUTES = 18;

export const SIDEBAR_ROUTES = [
  'contacts',
  'companies',
  'duplicates',
  'suggestions',
  'settings',
] as const;
