/**
 * Test Data Fixtures for Contact Validation Battle Testing
 * Generates 1000 diverse contacts for testing
 *
 * IMPORTANT: This module uses snake_case (backend convention) for all fields
 * as it's testing backend validation schemas directly.
 */

// Backend-compatible types using snake_case
export interface BackendEmail {
  address: string;
  is_primary?: boolean;
  type?: string;
  is_verified?: boolean;
}

export interface BackendPhone {
  number: string;
  is_primary?: boolean;
  type?: string;
  country_code?: string;
}

export interface BackendMeetingId {
  platform: 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other';
  meeting_id: string;
  is_primary?: boolean;
}

export interface BackendContactFormData {
  first_name: string;
  last_name: string;
  emails: BackendEmail[];
  phones: BackendPhone[];
  company?: string;
  job_title?: string;
  linkedin_url?: string;
  meeting_ids?: BackendMeetingId[];
  notes?: string;
  source?: 'manual' | 'gmail' | 'linkedin' | 'import';
  source_id?: string;
  tags?: string[];
}

// ============================================================================
// Sample Data Pools
// ============================================================================

const FIRST_NAMES = [
  'John',
  'Jane',
  'Michael',
  'Sarah',
  'David',
  'Emma',
  'Robert',
  'Olivia',
  'James',
  'Sophia',
  'William',
  'Isabella',
  'Richard',
  'Mia',
  'Joseph',
  'Charlotte',
  'Thomas',
  'Amelia',
  'Charles',
  'Harper',
  'Christopher',
  'Evelyn',
  'Daniel',
  'Abigail',
  'Matthew',
  'Emily',
  'Anthony',
  'Elizabeth',
  'Mark',
  'Sofia',
  'Donald',
  'Avery',
  'Steven',
  'Ella',
  'Andrew',
  'Madison',
  'Paul',
  'Scarlett',
  'Joshua',
  'Victoria',
  'Kevin',
  'Aria',
  'Brian',
  'Grace',
  'George',
  'Chloe',
  'Timothy',
  'Camila',
  'Ronald',
  'Penelope',
  'Jason',
  'Riley',
  'Jeffrey',
  'Layla',
  'Ryan',
  'Lillian',
  'Jacob',
  'Nora',
  'Gary',
  'Zoey',
  'Nicholas',
  'Mila',
  'Eric',
  'Aubrey',
  'Jonathan',
  'Hannah',
  'Stephen',
  'Lily',
  'Larry',
  'Addison',
  'Justin',
  'Eleanor',
  'Scott',
  'Natalie',
  'Brandon',
  'Luna',
  'Benjamin',
  'Savannah',
  'Samuel',
  'Brooklyn',
  'Raymond',
  'Leah',
  'Gregory',
  'Zoe',
  'Frank',
  'Stella',
  'Alexander',
  'Hazel',
  'Patrick',
  'Ellie',
  'Jack',
  'Paisley',
  'Dennis',
  'Audrey',
  'Jerry',
  'Skylar',
  'Tyler',
  'Violet',
  'Aaron',
  'Claire',
  'Jose',
  'Bella',
  'Adam',
  'Aurora',
  'Nathan',
  'Lucy',
  'Douglas',
  'Anna',
  'Henry',
  'Samantha',
  'Zachary',
  'Caroline',
];

const LAST_NAMES = [
  'Smith',
  'Johnson',
  'Williams',
  'Brown',
  'Jones',
  'Garcia',
  'Miller',
  'Davis',
  'Rodriguez',
  'Martinez',
  'Hernandez',
  'Lopez',
  'Gonzalez',
  'Wilson',
  'Anderson',
  'Thomas',
  'Taylor',
  'Moore',
  'Jackson',
  'Martin',
  'Lee',
  'Perez',
  'Thompson',
  'White',
  'Harris',
  'Sanchez',
  'Clark',
  'Ramirez',
  'Lewis',
  'Robinson',
  'Walker',
  'Young',
  'Allen',
  'King',
  'Wright',
  'Scott',
  'Torres',
  'Nguyen',
  'Hill',
  'Flores',
  'Green',
  'Adams',
  'Nelson',
  'Baker',
  'Hall',
  'Rivera',
  'Campbell',
  'Mitchell',
  'Carter',
  'Roberts',
  'Gomez',
  'Phillips',
  'Evans',
  'Turner',
  'Diaz',
  'Parker',
  'Cruz',
  'Edwards',
  'Collins',
  'Reyes',
  'Stewart',
  'Morris',
  'Morales',
  'Murphy',
  'Cook',
  'Rogers',
  'Gutierrez',
  'Ortiz',
  'Morgan',
  'Cooper',
  'Peterson',
  'Bailey',
  'Reed',
  'Kelly',
  'Howard',
  'Ramos',
  'Kim',
  'Cox',
  'Ward',
  'Richardson',
  'Watson',
  'Brooks',
  'Chavez',
  'Wood',
  'James',
  'Bennett',
  'Gray',
  'Mendoza',
  'Ruiz',
  'Hughes',
  'Price',
  'Alvarez',
  'Castillo',
  'Sanders',
  'Patel',
  'Myers',
  'Long',
  'Ross',
  'Foster',
  'Jimenez',
  'Powell',
  'Jenkins',
  'Perry',
  'Russell',
];

const COMPANIES = [
  'Acme Corporation',
  'Tech Solutions Inc',
  'Global Industries',
  'Innovative Systems',
  'Digital Dynamics',
  'Future Technologies',
  'Smart Services',
  'Advanced Analytics',
  'Cloud Computing Corp',
  'Data Insights Ltd',
  'Software Partners',
  'Enterprise Solutions',
  'NextGen Technologies',
  'Alpha Beta Systems',
  'Quantum Computing Inc',
  'Cyber Security Group',
  'Mobile Solutions',
  'Web Services Co',
  'AI Research Lab',
  'Blockchain Ventures',
  'Green Energy Corp',
  'Healthcare Innovations',
  'Financial Services Group',
  'Education Technology',
  'Marketing Agency Inc',
  'Consulting Partners',
  'Legal Associates',
  'Real Estate Holdings',
  'Manufacturing Group',
  'Logistics Solutions',
  'Retail Enterprises',
  'Hospitality Services',
  'Media Networks',
  'Entertainment Studios',
  'Sports Management',
  'Travel Agency Group',
  'Insurance Partners',
  'Banking Corporation',
  'Investment Holdings',
  'Venture Capital Fund',
  'Startup Accelerator',
  'Innovation Hub',
  'Research Institute',
  'Development Agency',
  'Design Studios',
  'Architecture Firm',
  'Engineering Services',
  'Construction Group',
  'Transportation Corp',
  'Telecommunications Inc',
  'Energy Solutions',
  'Utility Services',
];

const JOB_TITLES = [
  'Software Engineer',
  'Product Manager',
  'Data Scientist',
  'UX Designer',
  'Marketing Manager',
  'Sales Executive',
  'HR Director',
  'Financial Analyst',
  'Operations Manager',
  'Business Analyst',
  'Project Manager',
  'Quality Assurance Engineer',
  'DevOps Engineer',
  'Backend Developer',
  'Frontend Developer',
  'Full Stack Developer',
  'Mobile Developer',
  'Security Analyst',
  'Database Administrator',
  'System Administrator',
  'Network Engineer',
  'Cloud Architect',
  'AI Engineer',
  'Machine Learning Engineer',
  'Data Engineer',
  'Business Intelligence Analyst',
  'Account Executive',
  'Customer Success Manager',
  'Technical Support Specialist',
  'Content Writer',
  'Graphic Designer',
  'Video Editor',
  'Social Media Manager',
  'SEO Specialist',
  'Legal Counsel',
  'Compliance Officer',
  'CFO',
  'CTO',
  'CEO',
  'COO',
  'VP of Engineering',
  'VP of Sales',
  'Director of Marketing',
  'Head of Product',
  'Chief Security Officer',
  'Chief Data Officer',
  'Research Scientist',
  'Lab Technician',
  'Consultant',
  'Advisor',
];

const TAGS = [
  'vip',
  'lead',
  'prospect',
  'customer',
  'partner',
  'investor',
  'advisor',
  'consultant',
  'vendor',
  'contractor',
  'employee',
  'alumni',
  'speaker',
  'attendee',
  'sponsor',
  'mentor',
  'mentee',
  'founder',
  'executive',
  'manager',
  'engineer',
  'designer',
  'marketer',
  'salesperson',
  'developer',
  'recruiter',
  'influencer',
  'blogger',
  'journalist',
  'analyst',
  'researcher',
  'academic',
  'student',
  'teacher',
];

const MEETING_PLATFORMS: Array<
  'zoom' | 'google-meet' | 'teams' | 'webex' | 'other'
> = ['zoom', 'google-meet', 'teams', 'webex', 'other'];

// ============================================================================
// Helper Functions
// ============================================================================

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomElement<T>(array: T[]): T {
  return array[randomInt(0, array.length - 1)];
}

function randomElements<T>(array: T[], count: number): T[] {
  const shuffled = [...array].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function generateEmail(
  firstName: string,
  lastName: string,
  company?: string
): string {
  const firstLower = firstName.toLowerCase();
  const lastLower = lastName.toLowerCase();

  const formats = [
    `${firstLower}.${lastLower}@example.com`,
    `${firstLower}${lastLower}@example.com`,
    `${firstLower.charAt(0)}${lastLower}@example.com`,
    `${firstLower}_${lastLower}@example.com`,
    `${lastLower}.${firstLower}@example.com`,
  ];

  if (company) {
    const companyDomain =
      company
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace(/[^a-z0-9]/g, '') + '.com';
    formats.push(`${firstLower}.${lastLower}@${companyDomain}`);
  }

  return randomElement(formats);
}

function generatePhone(region: 'US' | 'EU' | 'INTERNATIONAL' = 'US'): string {
  if (region === 'US') {
    // US format: +1-XXX-XXX-XXXX
    const areaCode = randomInt(200, 999);
    const exchange = randomInt(200, 999);
    const number = randomInt(1000, 9999);
    return `+1-${areaCode}-${exchange}-${number}`;
  } else if (region === 'EU') {
    // EU format: +XX XXX XXX XXX
    const countryCode = randomInt(30, 49);
    const part1 = randomInt(100, 999);
    const part2 = randomInt(100, 999);
    const part3 = randomInt(100, 999);
    return `+${countryCode} ${part1} ${part2} ${part3}`;
  } else {
    // International: Random
    const countryCode = randomInt(1, 99);
    const digits = Array.from({ length: 9 }, () => randomInt(0, 9)).join('');
    return `+${countryCode}${digits}`;
  }
}

function generateZoomId(): string {
  return Array.from({ length: 11 }, () => randomInt(0, 9)).join('');
}

function generateGoogleMeetId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const part1 = Array.from({ length: 3 }, () => chars[randomInt(0, 25)]).join(
    ''
  );
  const part2 = Array.from({ length: 4 }, () => chars[randomInt(0, 25)]).join(
    ''
  );
  const part3 = Array.from({ length: 3 }, () => chars[randomInt(0, 25)]).join(
    ''
  );
  return `${part1}-${part2}-${part3}`;
}

function generateTeamsMeetingId(): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  return Array.from(
    { length: 30 },
    () => chars[randomInt(0, chars.length - 1)]
  ).join('');
}

function generateLinkedInUrl(firstName: string, lastName: string): string {
  const firstLower = firstName.toLowerCase();
  const lastLower = lastName.toLowerCase();

  const formats = [
    `https://www.linkedin.com/in/${firstLower}-${lastLower}`,
    `https://www.linkedin.com/in/${firstLower}${lastLower}`,
    `https://www.linkedin.com/in/${firstLower}-${lastLower}-${randomInt(100, 999)}`,
    `${firstLower}-${lastLower}`, // Just profile ID
  ];

  return randomElement(formats);
}

function generateNotes(): string {
  const templates = [
    `Met at conference. Interested in partnership opportunities.`,
    `Follow up on product demo. Very enthusiastic about features.`,
    `Referral from ${randomElement(FIRST_NAMES)} ${randomElement(LAST_NAMES)}. High priority lead.`,
    `Customer since 2020. Renewal coming up in Q3.`,
    `Potential investor. Interested in Series A funding.`,
    `Speaker at industry event. Excellent networking contact.`,
    `Former colleague. Strong technical background.`,
    `Consultant for ${randomElement(COMPANIES)}. Expert in ${randomElement(JOB_TITLES.slice(0, 10))}.`,
    ``,
    ``,
  ];

  return randomElement(templates);
}

// ============================================================================
// Contact Generation
// ============================================================================

export function generateSingleContact(index: number): BackendContactFormData {
  const firstName = randomElement(FIRST_NAMES);
  const lastName = randomElement(LAST_NAMES);
  const company = Math.random() > 0.3 ? randomElement(COMPANIES) : undefined;

  // Determine email count (1-5)
  const emailCount = [1, 1, 1, 1, 1, 2, 2, 2, 3, 5][randomInt(0, 9)];
  const emails: BackendEmail[] = [];

  for (let i = 0; i < emailCount; i++) {
    emails.push({
      address:
        i === 0
          ? generateEmail(firstName, lastName, company)
          : `${firstName.toLowerCase()}${i}@example.com`,
      is_primary: i === 0,
      type: i === 0 ? 'work' : i === 1 ? 'personal' : 'other',
    });
  }

  // Determine phone count (0-5)
  const phoneCount = [0, 1, 1, 1, 2, 2, 3, 5][randomInt(0, 7)];
  const phones: BackendPhone[] = [];

  for (let i = 0; i < phoneCount; i++) {
    const region = i === 0 ? 'US' : Math.random() > 0.7 ? 'EU' : 'US';
    phones.push({
      number: generatePhone(region as 'US' | 'EU'),
      is_primary: i === 0,
      type: i === 0 ? 'mobile' : i === 1 ? 'work' : 'home',
    });
  }

  // Determine meeting ID count (0-3)
  const meetingIdCount = [0, 0, 0, 1, 1, 2, 3][randomInt(0, 6)];
  const meetingIds: BackendMeetingId[] = [];

  for (let i = 0; i < meetingIdCount; i++) {
    const platform = randomElement(MEETING_PLATFORMS);
    let meetingIdValue: string;

    switch (platform) {
      case 'zoom':
        meetingIdValue = generateZoomId();
        break;
      case 'google-meet':
        meetingIdValue = generateGoogleMeetId();
        break;
      case 'teams':
        meetingIdValue = generateTeamsMeetingId();
        break;
      case 'webex':
        meetingIdValue = randomInt(1000000000, 9999999999).toString();
        break;
      default:
        meetingIdValue = `meeting-${randomInt(1000, 9999)}`;
    }

    meetingIds.push({
      platform,
      meeting_id: meetingIdValue,
      is_primary: i === 0,
    });
  }

  // Determine tag count (0-5)
  const tagCount = [0, 0, 1, 2, 3, 5][randomInt(0, 5)];
  const tags = tagCount > 0 ? randomElements(TAGS, tagCount) : [];

  const contact: BackendContactFormData = {
    first_name: firstName,
    last_name: lastName,
    emails,
    phones,
    company,
    job_title: Math.random() > 0.2 ? randomElement(JOB_TITLES) : undefined,
    linkedin_url:
      Math.random() > 0.4
        ? generateLinkedInUrl(firstName, lastName)
        : undefined,
    meeting_ids: meetingIds.length > 0 ? meetingIds : undefined,
    notes: Math.random() > 0.5 ? generateNotes() : undefined,
    source: randomElement(['manual', 'gmail', 'linkedin', 'import']),
    source_id: `source-${index}`,
    tags,
  };

  return contact;
}

/**
 * Generate 1000 diverse contacts for battle testing
 */
export function generate1000Contacts(): BackendContactFormData[] {
  const contacts: BackendContactFormData[] = [];

  for (let i = 0; i < 1000; i++) {
    contacts.push(generateSingleContact(i));
  }

  return contacts;
}

/**
 * Generate contacts with specific characteristics for edge case testing
 * Uses snake_case (backend convention) for all fields
 */
export const EDGE_CASE_CONTACTS = {
  // Minimal data (only required fields)
  MINIMAL: {
    first_name: 'Min',
    last_name: 'Imal',
    emails: [],
    phones: [],
    tags: [],
  } as BackendContactFormData,

  // Maximum data (all fields filled, max arrays)
  MAXIMAL: {
    first_name: 'Max',
    last_name: 'Imal',
    emails: Array.from({ length: 5 }, (_, i) => ({
      address: `max${i}@example.com`,
      is_primary: i === 0,
      type: ['work', 'personal', 'other', 'backup', 'temp'][i],
    })),
    phones: Array.from({ length: 5 }, (_, i) => ({
      number: generatePhone(i < 3 ? 'US' : 'EU'),
      is_primary: i === 0,
      type: ['mobile', 'work', 'home', 'fax', 'other'][i],
    })),
    company: 'Maximum Corporation With Very Long Name That Tests Length Limits',
    job_title: 'Chief Executive Officer and President of Operations',
    linkedin_url: 'https://www.linkedin.com/in/max-imal-12345',
    meeting_ids: Array.from({ length: 3 }, (_, i) => ({
      platform: MEETING_PLATFORMS[i],
      meeting_id:
        i === 0
          ? generateZoomId()
          : i === 1
            ? generateGoogleMeetId()
            : generateTeamsMeetingId(),
      is_primary: i === 0,
    })),
    notes:
      'This is a very long note that tests the maximum character limit. '.repeat(
        100
      ),
    source: 'manual' as const,
    source_id: 'max-001',
    tags: Array.from({ length: 10 }, (_, i) => `tag${i}`),
  } as BackendContactFormData,

  // Special characters in names
  SPECIAL_CHARS: {
    first_name: 'José',
    last_name: "O'Connor-Smith",
    emails: [{ address: 'jose@example.com', is_primary: true }],
    phones: [],
    tags: [],
  } as BackendContactFormData,

  // International phone numbers
  INTERNATIONAL_PHONES: {
    first_name: 'International',
    last_name: 'Caller',
    emails: [],
    phones: [
      { number: '+1-555-123-4567', is_primary: true, type: 'US' },
      { number: '+44 20 1234 5678', type: 'UK' },
      { number: '+33 1 23 45 67 89', type: 'France' },
      { number: '+49 30 12345678', type: 'Germany' },
      { number: '+81 3-1234-5678', type: 'Japan' },
    ],
    tags: [],
  } as BackendContactFormData,

  // Multiple meeting platforms
  ALL_PLATFORMS: {
    first_name: 'Meeting',
    last_name: 'Master',
    emails: [{ address: 'meetings@example.com', is_primary: true }],
    phones: [],
    meeting_ids: [
      {
        platform: 'zoom' as const,
        meeting_id: '12345678901',
        is_primary: true,
      },
      {
        platform: 'google-meet' as const,
        meeting_id: 'abc-defg-hij',
      },
      {
        platform: 'teams' as const,
        meeting_id: 'abc123def456ghi789jkl012mno345',
      },
      { platform: 'webex' as const, meeting_id: '1234567890' },
      {
        platform: 'other' as const,
        meeting_id: 'custom-meeting-123',
      },
    ],
    tags: [],
  } as BackendContactFormData,

  // LinkedIn profile ID only (not full URL)
  LINKEDIN_ID_ONLY: {
    first_name: 'LinkedIn',
    last_name: 'User',
    emails: [{ address: 'linkedin@example.com', is_primary: true }],
    phones: [],
    linkedin_url: 'john-doe-123',
    tags: [],
  } as BackendContactFormData,

  // No contact methods (should trigger warning)
  NO_CONTACT_METHOD: {
    first_name: 'No',
    last_name: 'Contact',
    emails: [],
    phones: [],
    tags: [],
  } as BackendContactFormData,
};

/**
 * Test data for specific validation scenarios
 * Uses snake_case (backend convention) for all fields
 */
export const VALIDATION_TEST_CASES = {
  INVALID_EMAIL: {
    first_name: 'Invalid',
    last_name: 'Email',
    emails: [{ address: 'not-an-email', is_primary: true }],
    phones: [],
    tags: [],
  } as BackendContactFormData,

  INVALID_PHONE: {
    first_name: 'Invalid',
    last_name: 'Phone',
    emails: [],
    phones: [{ number: '123', is_primary: true }], // Too short
    tags: [],
  } as BackendContactFormData,

  INVALID_LINKEDIN: {
    first_name: 'Invalid',
    last_name: 'LinkedIn',
    emails: [{ address: 'test@example.com', is_primary: true }],
    phones: [],
    linkedin_url: 'https://facebook.com/johndoe',
    tags: [],
  } as BackendContactFormData,

  MISSING_REQUIRED: {
    first_name: '',
    last_name: '',
    emails: [],
    phones: [],
    tags: [],
  } as BackendContactFormData,

  MULTIPLE_PRIMARY_EMAILS: {
    first_name: 'Multiple',
    last_name: 'Primary',
    emails: [
      { address: 'email1@example.com', is_primary: true },
      { address: 'email2@example.com', is_primary: true }, // Should fail validation
    ],
    phones: [],
    tags: [],
  } as BackendContactFormData,
};

/**
 * Get a subset of contacts for performance testing
 */
export function getContactBatch(
  startIndex: number,
  count: number
): BackendContactFormData[] {
  const contacts: BackendContactFormData[] = [];
  for (let i = startIndex; i < startIndex + count; i++) {
    contacts.push(generateSingleContact(i));
  }
  return contacts;
}

/**
 * Statistics for generated contacts
 */
export function getContactStatistics(contacts: BackendContactFormData[]): {
  total: number;
  withEmails: number;
  withPhones: number;
  withCompany: number;
  withLinkedIn: number;
  withMeetingIds: number;
  withNotes: number;
  avgEmailsPerContact: number;
  avgPhonesPerContact: number;
  avgTagsPerContact: number;
} {
  return {
    total: contacts.length,
    withEmails: contacts.filter((c) => c.emails.length > 0).length,
    withPhones: contacts.filter((c) => c.phones.length > 0).length,
    withCompany: contacts.filter((c) => c.company).length,
    withLinkedIn: contacts.filter((c) => c.linkedin_url).length,
    withMeetingIds: contacts.filter(
      (c) => c.meeting_ids && c.meeting_ids.length > 0
    ).length,
    withNotes: contacts.filter((c) => c.notes).length,
    avgEmailsPerContact:
      contacts.reduce((sum, c) => sum + c.emails.length, 0) / contacts.length,
    avgPhonesPerContact:
      contacts.reduce((sum, c) => sum + c.phones.length, 0) / contacts.length,
    avgTagsPerContact:
      contacts.reduce((sum, c) => sum + (c.tags?.length || 0), 0) /
      contacts.length,
  };
}
