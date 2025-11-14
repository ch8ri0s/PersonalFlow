/**
 * Test Data Fixtures for Contact Modal Battle Testing
 * Generates 1000 diverse contacts for testing
 */

import type { ContactFormData } from '../../src/types/contactModal';
import type { MultiValueField, MeetingId } from '../../src/types/contactModal';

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

export function generateSingleContact(index: number): ContactFormData {
  const firstName = randomElement(FIRST_NAMES);
  const lastName = randomElement(LAST_NAMES);
  const company = Math.random() > 0.3 ? randomElement(COMPANIES) : undefined;

  // Determine email count (1-5)
  const emailCount = [1, 1, 1, 1, 1, 2, 2, 2, 3, 5][randomInt(0, 9)];
  const emails: MultiValueField[] = [];

  for (let i = 0; i < emailCount; i++) {
    emails.push({
      value:
        i === 0
          ? generateEmail(firstName, lastName, company)
          : `${firstName.toLowerCase()}${i}@example.com`,
      isPrimary: i === 0,
      label: i === 0 ? 'work' : i === 1 ? 'personal' : 'other',
    });
  }

  // Determine phone count (0-5)
  const phoneCount = [0, 1, 1, 1, 2, 2, 3, 5][randomInt(0, 7)];
  const phones: MultiValueField[] = [];

  for (let i = 0; i < phoneCount; i++) {
    const region = i === 0 ? 'US' : Math.random() > 0.7 ? 'EU' : 'US';
    phones.push({
      value: generatePhone(region as 'US' | 'EU'),
      isPrimary: i === 0,
      label: i === 0 ? 'mobile' : i === 1 ? 'work' : 'home',
    });
  }

  // Determine meeting ID count (0-3)
  const meetingIdCount = [0, 0, 0, 1, 1, 2, 3][randomInt(0, 6)];
  const meetingIds: MeetingId[] = [];

  for (let i = 0; i < meetingIdCount; i++) {
    const platform = randomElement(MEETING_PLATFORMS);
    let value: string;

    switch (platform) {
      case 'zoom':
        value = generateZoomId();
        break;
      case 'google-meet':
        value = generateGoogleMeetId();
        break;
      case 'teams':
        value = generateTeamsMeetingId();
        break;
      case 'webex':
        value = randomInt(1000000000, 9999999999).toString();
        break;
      default:
        value = `meeting-${randomInt(1000, 9999)}`;
    }

    meetingIds.push({
      platform,
      value,
      isPrimary: i === 0,
      label: `Meeting ${i + 1}`,
    });
  }

  // Determine tag count (0-5)
  const tagCount = [0, 0, 1, 2, 3, 5][randomInt(0, 5)];
  const tags = tagCount > 0 ? randomElements(TAGS, tagCount) : [];

  const contact: ContactFormData = {
    firstName,
    lastName,
    emails,
    phones,
    company,
    jobTitle: Math.random() > 0.2 ? randomElement(JOB_TITLES) : undefined,
    linkedinUrl:
      Math.random() > 0.4
        ? generateLinkedInUrl(firstName, lastName)
        : undefined,
    meetingIds,
    notes: Math.random() > 0.5 ? generateNotes() : undefined,
    source: randomElement(['manual', 'gmail', 'linkedin', 'import']),
    sourceId: `source-${index}`,
    tags,
  };

  return contact;
}

/**
 * Generate 1000 diverse contacts for battle testing
 */
export function generate1000Contacts(): ContactFormData[] {
  const contacts: ContactFormData[] = [];

  for (let i = 0; i < 1000; i++) {
    contacts.push(generateSingleContact(i));
  }

  return contacts;
}

/**
 * Generate contacts with specific characteristics for edge case testing
 */
export const EDGE_CASE_CONTACTS = {
  // Minimal data (only required fields)
  MINIMAL: {
    firstName: 'Min',
    lastName: 'Imal',
    emails: [],
    phones: [],
    tags: [],
  } as ContactFormData,

  // Maximum data (all fields filled, max arrays)
  MAXIMAL: {
    firstName: 'Max',
    lastName: 'Imal',
    emails: Array.from({ length: 5 }, (_, i) => ({
      value: `max${i}@example.com`,
      isPrimary: i === 0,
      label: ['work', 'personal', 'other', 'backup', 'temp'][i],
    })),
    phones: Array.from({ length: 5 }, (_, i) => ({
      value: generatePhone(i < 3 ? 'US' : 'EU'),
      isPrimary: i === 0,
      label: ['mobile', 'work', 'home', 'fax', 'other'][i],
    })),
    company: 'Maximum Corporation With Very Long Name That Tests Length Limits',
    jobTitle: 'Chief Executive Officer and President of Operations',
    linkedinUrl: 'https://www.linkedin.com/in/max-imal-12345',
    meetingIds: Array.from({ length: 3 }, (_, i) => ({
      platform: MEETING_PLATFORMS[i],
      value:
        i === 0
          ? generateZoomId()
          : i === 1
            ? generateGoogleMeetId()
            : generateTeamsMeetingId(),
      isPrimary: i === 0,
      label: `Meeting ${i + 1}`,
    })),
    notes:
      'This is a very long note that tests the maximum character limit. '.repeat(
        100
      ),
    source: 'manual' as const,
    sourceId: 'max-001',
    tags: Array.from({ length: 10 }, (_, i) => `tag${i}`),
  } as ContactFormData,

  // Special characters in names
  SPECIAL_CHARS: {
    firstName: 'José',
    lastName: "O'Connor-Smith",
    emails: [{ value: 'jose@example.com', isPrimary: true }],
    phones: [],
    tags: [],
  } as ContactFormData,

  // International phone numbers
  INTERNATIONAL_PHONES: {
    firstName: 'International',
    lastName: 'Caller',
    emails: [],
    phones: [
      { value: '+1-555-123-4567', isPrimary: true, label: 'US' },
      { value: '+44 20 1234 5678', label: 'UK' },
      { value: '+33 1 23 45 67 89', label: 'France' },
      { value: '+49 30 12345678', label: 'Germany' },
      { value: '+81 3-1234-5678', label: 'Japan' },
    ],
    tags: [],
  } as ContactFormData,

  // Multiple meeting platforms
  ALL_PLATFORMS: {
    firstName: 'Meeting',
    lastName: 'Master',
    emails: [{ value: 'meetings@example.com', isPrimary: true }],
    phones: [],
    meetingIds: [
      {
        platform: 'zoom' as const,
        value: '12345678901',
        isPrimary: true,
        label: 'Zoom',
      },
      {
        platform: 'google-meet' as const,
        value: 'abc-defg-hij',
        label: 'Google Meet',
      },
      {
        platform: 'teams' as const,
        value: 'abc123def456ghi789jkl012mno345',
        label: 'Teams',
      },
      { platform: 'webex' as const, value: '1234567890', label: 'Webex' },
      {
        platform: 'other' as const,
        value: 'custom-meeting-123',
        label: 'Custom',
      },
    ],
    tags: [],
  } as ContactFormData,

  // LinkedIn profile ID only (not full URL)
  LINKEDIN_ID_ONLY: {
    firstName: 'LinkedIn',
    lastName: 'User',
    emails: [{ value: 'linkedin@example.com', isPrimary: true }],
    phones: [],
    linkedinUrl: 'john-doe-123',
    tags: [],
  } as ContactFormData,

  // No contact methods (should trigger warning)
  NO_CONTACT_METHOD: {
    firstName: 'No',
    lastName: 'Contact',
    emails: [],
    phones: [],
    tags: [],
  } as ContactFormData,
};

/**
 * Test data for specific validation scenarios
 */
export const VALIDATION_TEST_CASES = {
  INVALID_EMAIL: {
    firstName: 'Invalid',
    lastName: 'Email',
    emails: [{ value: 'not-an-email', isPrimary: true }],
    phones: [],
    tags: [],
  } as ContactFormData,

  INVALID_PHONE: {
    firstName: 'Invalid',
    lastName: 'Phone',
    emails: [],
    phones: [{ value: '123', isPrimary: true }], // Too short
    tags: [],
  } as ContactFormData,

  INVALID_LINKEDIN: {
    firstName: 'Invalid',
    lastName: 'LinkedIn',
    emails: [{ value: 'test@example.com', isPrimary: true }],
    phones: [],
    linkedinUrl: 'https://facebook.com/johndoe',
    tags: [],
  } as ContactFormData,

  MISSING_REQUIRED: {
    firstName: '',
    lastName: '',
    emails: [],
    phones: [],
    tags: [],
  } as ContactFormData,

  MULTIPLE_PRIMARY_EMAILS: {
    firstName: 'Multiple',
    lastName: 'Primary',
    emails: [
      { value: 'email1@example.com', isPrimary: true },
      { value: 'email2@example.com', isPrimary: true }, // Should fail validation
    ],
    phones: [],
    tags: [],
  } as ContactFormData,
};

/**
 * Get a subset of contacts for performance testing
 */
export function getContactBatch(
  startIndex: number,
  count: number
): ContactFormData[] {
  const contacts: ContactFormData[] = [];
  for (let i = startIndex; i < startIndex + count; i++) {
    contacts.push(generateSingleContact(i));
  }
  return contacts;
}

/**
 * Statistics for generated contacts
 */
export function getContactStatistics(contacts: ContactFormData[]): {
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
    withLinkedIn: contacts.filter((c) => c.linkedinUrl).length,
    withMeetingIds: contacts.filter(
      (c) => c.meetingIds && c.meetingIds.length > 0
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
