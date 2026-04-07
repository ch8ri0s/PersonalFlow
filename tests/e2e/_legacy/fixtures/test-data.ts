/**
 * Test Data Fixtures for E2E Tests
 * Provides reusable test data and data generators
 */
import { ContactFormData } from '../pages/ContactsPage';
import { CompanyFormData } from '../pages/CompaniesPage';
import { MeetingFormData } from '../pages/MeetingsPage';

/**
 * Generate unique timestamp-based identifier
 */
export function generateTimestamp(): string {
  return Date.now().toString();
}

/**
 * Generate random number within range
 */
export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Generate unique test contact data
 */
export function generateTestContact(prefix: string = 'Test'): ContactFormData {
  const timestamp = generateTimestamp();
  const random = randomInt(100, 999);

  return {
    firstName: `${prefix}${timestamp}`,
    lastName: `User${random}`,
    email: `${prefix.toLowerCase()}${timestamp}.user${random}@example.com`,
    phone: `+1-555-${String(random).padStart(4, '0')}`,
    company: `${prefix} Corp ${random}`,
    jobTitle: 'Test Engineer',
  };
}

/**
 * Generate multiple test contacts
 */
export function generateTestContacts(
  count: number,
  prefix: string = 'Test'
): ContactFormData[] {
  return Array.from({ length: count }, (_, i) =>
    generateTestContact(`${prefix}${i + 1}`)
  );
}

/**
 * Pre-defined test contacts for specific scenarios
 */
export const testContactFixtures = {
  minimal: {
    firstName: 'Minimal',
    lastName: 'User',
  },

  complete: {
    firstName: 'Complete',
    lastName: 'User',
    email: 'complete.user@example.com',
    phone: '+1-555-1234',
    company: 'Complete Corp',
    jobTitle: 'Senior Engineer',
    notes: 'This is a complete contact with all fields filled',
  },

  withoutEmail: {
    firstName: 'NoEmail',
    lastName: 'User',
    phone: '+1-555-5678',
    company: 'Phone Only Corp',
    jobTitle: 'Contact Manager',
  },

  withoutPhone: {
    firstName: 'NoPhone',
    lastName: 'User',
    email: 'nophone.user@example.com',
    company: 'Email Only Corp',
    jobTitle: 'Communications Lead',
  },

  // For duplicate testing
  duplicate1: {
    firstName: 'John',
    lastName: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1-555-0001',
    company: 'Acme Corp',
    jobTitle: 'Software Engineer',
  },

  duplicate2: {
    firstName: 'John',
    lastName: 'Doe',
    email: 'j.doe@example.com', // Different email
    phone: '+1-555-0002', // Different phone
    company: 'Acme Corporation', // Slightly different company
    jobTitle: 'Senior Software Engineer',
  },

  // For search testing
  searchable: {
    firstName: 'Searchable',
    lastName: 'TestContact',
    email: 'searchable@findme.com',
    phone: '+1-555-7777',
    company: 'Findable Inc',
    jobTitle: 'Search Test Specialist',
  },
};

/**
 * Sample LinkedIn HTML for entity extraction testing
 */
export const sampleLinkedInHTML = `
<!DOCTYPE html>
<html>
<head><title>John Smith - LinkedIn</title></head>
<body>
  <div class="profile">
    <h1>John Smith</h1>
    <div class="headline">Senior Software Engineer at TechCorp</div>
    <div class="location">San Francisco, California, United States</div>

    <section class="about">
      <h2>About</h2>
      <p>Passionate software engineer with 10+ years of experience in building scalable applications.</p>
    </section>

    <section class="experience">
      <h2>Experience</h2>
      <div class="experience-item">
        <h3>Senior Software Engineer</h3>
        <div class="company">TechCorp</div>
        <div class="dates">Jan 2020 - Present</div>
        <div class="location">San Francisco, CA</div>
      </div>
      <div class="experience-item">
        <h3>Software Engineer</h3>
        <div class="company">StartupCo</div>
        <div class="dates">Jun 2015 - Dec 2019</div>
        <div class="location">Palo Alto, CA</div>
      </div>
    </section>

    <section class="education">
      <h2>Education</h2>
      <div class="school">Stanford University</div>
      <div class="degree">Bachelor of Science - Computer Science</div>
      <div class="dates">2011 - 2015</div>
    </section>

    <section class="skills">
      <h2>Skills</h2>
      <div class="skill">JavaScript</div>
      <div class="skill">TypeScript</div>
      <div class="skill">React</div>
      <div class="skill">Node.js</div>
      <div class="skill">Python</div>
    </section>
  </div>
</body>
</html>
`;

/**
 * Generate unique test company data
 */
export function generateTestCompany(
  prefix: string = 'TestCo'
): CompanyFormData {
  const timestamp = generateTimestamp();
  const random = randomInt(100, 999);

  return {
    name: `${prefix}-${timestamp}`,
    industry: 'Technology',
    location: `City ${random}, ST`,
    website: `https://${prefix.toLowerCase()}-${timestamp}.example.com`,
    description: `Test company created for E2E testing - ${random}`,
  };
}

/**
 * Generate multiple test companies
 */
export function generateTestCompanies(
  count: number,
  prefix: string = 'TestCo'
): CompanyFormData[] {
  return Array.from({ length: count }, (_, i) =>
    generateTestCompany(`${prefix}${i + 1}`)
  );
}

/**
 * Sample company data for testing
 */
export const testCompanyFixtures = {
  techCorp: {
    name: 'TechCorp',
    industry: 'Technology',
    location: 'San Francisco, CA',
    website: 'https://techcorp.example.com',
    description: 'Leading technology company',
  } as CompanyFormData,

  startupCo: {
    name: 'StartupCo',
    industry: 'Software',
    location: 'Palo Alto, CA',
    website: 'https://startupco.example.com',
    description: 'Fast-growing software startup',
  } as CompanyFormData,

  consultingFirm: {
    name: 'ConsultingFirm Inc',
    industry: 'Consulting',
    location: 'New York, NY',
    website: 'https://consultingfirm.example.com',
    description: 'Professional consulting services',
  } as CompanyFormData,
};

/**
 * Generate unique test meeting data
 */
export function generateTestMeeting(
  prefix: string = 'Meeting'
): MeetingFormData {
  const timestamp = generateTimestamp();
  const date = new Date();
  date.setDate(date.getDate() + Math.floor(Math.random() * 30));
  const dateString = date.toISOString().split('T')[0];

  return {
    title: `${prefix} ${timestamp}`,
    date: dateString,
    startTime: '14:00',
    endTime: '15:00',
    location: 'Conference Room A',
    videoLink: `https://zoom.us/j/${generateTimestamp().slice(0, 10)}`,
    notes: `Test meeting for E2E testing - ${timestamp}`,
  };
}

/**
 * Generate multiple test meetings
 */
export function generateTestMeetings(
  count: number,
  prefix: string = 'Meeting'
): MeetingFormData[] {
  return Array.from({ length: count }, (_, i) =>
    generateTestMeeting(`${prefix}${i + 1}`)
  );
}

/**
 * Sample meeting data for testing
 */
export const testMeetingFixtures = {
  retrospective: {
    title: 'Sprint Retrospective',
    date: new Date().toISOString().split('T')[0],
    startTime: '14:00',
    endTime: '15:00',
    location: 'Conference Room A',
    videoLink: 'https://zoom.us/j/1234567890',
    notes: 'Weekly sprint retrospective meeting',
    participants: ['John Doe', 'Jane Smith'],
  } as MeetingFormData,

  planning: {
    title: 'Q4 Planning',
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0],
    startTime: '10:00',
    endTime: '12:00',
    location: 'Board Room',
    videoLink: 'https://meet.google.com/abc-defg-hij',
    notes: 'Q4 planning and strategy session',
    participants: ['Team Lead', 'Product Manager'],
  } as MeetingFormData,

  interview: {
    title: 'Candidate Interview',
    date: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0],
    startTime: '11:00',
    endTime: '12:00',
    location: 'Virtual',
    videoLink: 'https://zoom.us/j/9876543210',
    notes: 'Technical interview - Senior Engineer role',
  } as MeetingFormData,
};

/**
 * Test settings configurations
 */
export const testSettingsFixtures = {
  defaultSettings: {
    theme: 'system' as const,
    language: 'en',
    privacyAnalytics: false,
    privacyTelemetry: false,
  },

  darkModeSettings: {
    theme: 'dark' as const,
    language: 'en',
  },

  privacyFocusedSettings: {
    theme: 'system' as const,
    language: 'en',
    privacyAnalytics: false,
    privacyTelemetry: false,
    privacyDataSharing: false,
  },
};

/**
 * CSV import test data
 */
export const sampleCSVData = `First Name,Last Name,Email,Phone,Company,Job Title
Alice,Johnson,alice.johnson@example.com,+1-555-1001,DataCorp,Data Scientist
Bob,Williams,bob.williams@example.com,+1-555-1002,AnalyticsCo,Analytics Lead
Carol,Brown,carol.brown@example.com,+1-555-1003,MLSystems,Machine Learning Engineer
David,Jones,david.jones@example.com,+1-555-1004,AITech,AI Researcher
Eve,Garcia,eve.garcia@example.com,+1-555-1005,CloudNet,Cloud Architect`;

/**
 * Generate large dataset for performance testing
 */
export function generateLargeContactDataset(count: number): ContactFormData[] {
  const firstNames = [
    'James',
    'Mary',
    'John',
    'Patricia',
    'Robert',
    'Jennifer',
    'Michael',
    'Linda',
    'William',
    'Barbara',
  ];
  const lastNames = [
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
  ];
  const companies = [
    'TechCorp',
    'DataSystems',
    'CloudNet',
    'AILabs',
    'InnovateCo',
    'StartupHub',
    'Enterprise Solutions',
    'Digital Dynamics',
  ];
  const jobTitles = [
    'Engineer',
    'Manager',
    'Director',
    'Analyst',
    'Specialist',
    'Consultant',
    'Developer',
    'Designer',
  ];

  return Array.from({ length: count }, (_, i) => ({
    firstName: firstNames[i % firstNames.length],
    lastName: `${lastNames[i % lastNames.length]}${i}`,
    email: `contact${i}@example.com`,
    phone: `+1-555-${String(i).padStart(4, '0')}`,
    company: companies[i % companies.length],
    jobTitle: jobTitles[i % jobTitles.length],
  }));
}

/**
 * Wait helper for async operations
 */
export async function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Cleanup helper: generate unique names to avoid conflicts
 */
export function generateUniqueName(baseName: string): string {
  return `${baseName}_${generateTimestamp()}`;
}
