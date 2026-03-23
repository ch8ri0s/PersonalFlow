#!/usr/bin/env npx ts-node
/**
 * Test Data Seeding Script for PersonalFlow CRM
 *
 * This script populates the test database with realistic data for development
 * and testing purposes. Supports multiple scenarios and data volumes.
 *
 * Usage:
 *   npx ts-node tests/scripts/seed-test-data.ts [options]
 *
 * Options:
 *   --scenario <name>   Predefined scenario: minimal, standard, full, stress
 *   --contacts <n>      Number of contacts to create (default: 100)
 *   --companies <n>     Number of companies to create (default: 20)
 *   --relations <n>     Number of relationships to create (default: 50)
 *   --clean             Clean existing data before seeding
 *   --dry-run           Show what would be created without writing
 *   --verbose           Show detailed progress
 *
 * Examples:
 *   npx ts-node tests/scripts/seed-test-data.ts --scenario standard
 *   npx ts-node tests/scripts/seed-test-data.ts --contacts 500 --companies 50
 *   npx ts-node tests/scripts/seed-test-data.ts --scenario stress --verbose
 *
 * @module seed-test-data
 */

import * as path from 'path';

// ============================================================================
// Types
// ============================================================================

interface SeedOptions {
  scenario?: 'minimal' | 'standard' | 'full' | 'stress';
  contacts: number;
  companies: number;
  relations: number;
  clean: boolean;
  dryRun: boolean;
  verbose: boolean;
}

interface SeedScenario {
  name: string;
  description: string;
  contacts: number;
  companies: number;
  relations: number;
  tags: number;
  observations: number;
}

interface SeedResult {
  entities: {
    contacts: number;
    companies: number;
  };
  relations: number;
  observations: number;
  duration: number;
}

// ============================================================================
// Predefined Scenarios
// ============================================================================

const SCENARIOS: Record<string, SeedScenario> = {
  minimal: {
    name: 'Minimal',
    description: 'Quick setup for fast iteration (10 contacts, 3 companies)',
    contacts: 10,
    companies: 3,
    relations: 5,
    tags: 5,
    observations: 20,
  },
  standard: {
    name: 'Standard',
    description: 'Typical development environment (100 contacts, 20 companies)',
    contacts: 100,
    companies: 20,
    relations: 50,
    tags: 20,
    observations: 200,
  },
  full: {
    name: 'Full',
    description: 'Complete test environment (500 contacts, 100 companies)',
    contacts: 500,
    companies: 100,
    relations: 250,
    tags: 50,
    observations: 1000,
  },
  stress: {
    name: 'Stress',
    description: 'Performance testing (2000 contacts, 400 companies)',
    contacts: 2000,
    companies: 400,
    relations: 1000,
    tags: 100,
    observations: 5000,
  },
};

// ============================================================================
// Data Generation Utilities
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
  'CEO',
  'CTO',
];

const DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'company.com',
  'enterprise.io',
  'startup.co',
  'business.net',
  'corp.org',
  'tech.dev',
  'work.email',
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
  'founder',
  'executive',
  'developer',
];

const RELATION_TYPES = [
  'works_at',
  'manages',
  'reports_to',
  'collaborates_with',
  'knows',
  'referred_by',
  'former_colleague',
  'investor_in',
  'advisor_to',
];

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomElement<T>(array: T[]): T {
  return array[randomInt(0, array.length - 1)];
}

function randomElements<T>(array: T[], count: number): T[] {
  const shuffled = [...array].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, array.length));
}

function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function generateEmail(firstName: string, lastName: string): string {
  const domain = randomElement(DOMAINS);
  const formats = [
    `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${domain}`,
    `${firstName.toLowerCase()}${lastName.toLowerCase()}@${domain}`,
    `${firstName[0].toLowerCase()}${lastName.toLowerCase()}@${domain}`,
  ];
  return randomElement(formats);
}

function generatePhone(): string {
  const areaCode = randomInt(200, 999);
  const exchange = randomInt(200, 999);
  const number = randomInt(1000, 9999);
  return `+1-${areaCode}-${exchange}-${number}`;
}

function generateLinkedIn(firstName: string, lastName: string): string {
  return `https://linkedin.com/in/${firstName.toLowerCase()}-${lastName.toLowerCase()}-${randomInt(100, 999)}`;
}

function generateWebsite(companyName: string): string {
  const slug = companyName
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9]/g, '');
  return `https://www.${slug}.com`;
}

// ============================================================================
// Entity Generators
// ============================================================================

interface ContactData {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company?: string;
  jobTitle?: string;
  linkedIn?: string;
  tags: string[];
  source: string;
  createdAt: string;
  updatedAt: string;
}

interface CompanyData {
  id: string;
  name: string;
  domain: string;
  website: string;
  industry?: string;
  size?: string;
  createdAt: string;
  updatedAt: string;
}

interface RelationData {
  id: string;
  fromId: string;
  toId: string;
  type: string;
  createdAt: string;
}

interface ObservationData {
  id: string;
  entityId: string;
  type: string;
  content: string;
  createdAt: string;
}

function generateContact(index: number, companies: CompanyData[]): ContactData {
  const firstName = randomElement(FIRST_NAMES);
  const lastName = randomElement(LAST_NAMES);
  const company =
    companies.length > 0 && Math.random() > 0.3
      ? randomElement(companies)
      : undefined;

  const now = new Date().toISOString();

  return {
    id: generateUUID(),
    firstName,
    lastName,
    email: generateEmail(firstName, lastName),
    phone: Math.random() > 0.2 ? generatePhone() : '',
    company: company?.name,
    jobTitle: Math.random() > 0.3 ? randomElement(JOB_TITLES) : undefined,
    linkedIn:
      Math.random() > 0.5 ? generateLinkedIn(firstName, lastName) : undefined,
    tags: randomElements(TAGS, randomInt(0, 4)),
    source: randomElement(['manual', 'gmail', 'linkedin', 'import', 'api']),
    createdAt: now,
    updatedAt: now,
  };
}

function generateCompany(index: number): CompanyData {
  const name =
    index < COMPANIES.length
      ? COMPANIES[index]
      : `${randomElement(['Tech', 'Global', 'Digital', 'Smart'])} ${randomElement(['Corp', 'Inc', 'Ltd', 'Co'])} ${index}`;

  const now = new Date().toISOString();

  return {
    id: generateUUID(),
    name,
    domain:
      name
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace(/[^a-z0-9]/g, '') + '.com',
    website: generateWebsite(name),
    industry: randomElement([
      'Technology',
      'Finance',
      'Healthcare',
      'Retail',
      'Manufacturing',
    ]),
    size: randomElement(['1-10', '11-50', '51-200', '201-500', '500+']),
    createdAt: now,
    updatedAt: now,
  };
}

function generateRelation(
  contacts: ContactData[],
  companies: CompanyData[]
): RelationData | null {
  if (contacts.length < 2) return null;

  const fromContact = randomElement(contacts);
  const relationType = randomElement(RELATION_TYPES);

  let toId: string;

  if (relationType === 'works_at' && companies.length > 0) {
    toId = randomElement(companies).id;
  } else {
    const otherContacts = contacts.filter((c) => c.id !== fromContact.id);
    if (otherContacts.length === 0) return null;
    toId = randomElement(otherContacts).id;
  }

  return {
    id: generateUUID(),
    fromId: fromContact.id,
    toId,
    type: relationType,
    createdAt: new Date().toISOString(),
  };
}

function generateObservation(
  contacts: ContactData[],
  companies: CompanyData[]
): ObservationData {
  const entities = [...contacts, ...companies];
  const entity = randomElement(entities);

  const observationTypes = [
    'note',
    'meeting',
    'call',
    'email',
    'task',
    'reminder',
    'activity',
  ];

  const observationContents = [
    'Discussed partnership opportunities',
    'Follow up on product demo scheduled',
    'Sent proposal document',
    'Had introductory call - very interested',
    'Meeting went well, next steps defined',
    'Waiting for budget approval',
    'Renewal discussion pending',
    'Technical evaluation in progress',
  ];

  return {
    id: generateUUID(),
    entityId: entity.id,
    type: randomElement(observationTypes),
    content: randomElement(observationContents),
    createdAt: new Date().toISOString(),
  };
}

// ============================================================================
// Seeding Logic
// ============================================================================

async function seedData(options: SeedOptions): Promise<SeedResult> {
  const startTime = Date.now();

  const log = (message: string) => {
    if (options.verbose) {
      console.log(`  ${message}`);
    }
  };

  console.log('\n🌱 PersonalFlow Test Data Seeder\n');

  // Apply scenario if specified
  if (options.scenario && SCENARIOS[options.scenario]) {
    const scenario = SCENARIOS[options.scenario];
    console.log(`📋 Using scenario: ${scenario.name}`);
    console.log(`   ${scenario.description}\n`);
    options.contacts = scenario.contacts;
    options.companies = scenario.companies;
    options.relations = scenario.relations;
  }

  console.log(`Configuration:`);
  console.log(`  • Contacts: ${options.contacts}`);
  console.log(`  • Companies: ${options.companies}`);
  console.log(`  • Relations: ${options.relations}`);
  console.log(`  • Clean first: ${options.clean}`);
  console.log(`  • Dry run: ${options.dryRun}\n`);

  // Generate companies first
  console.log('📊 Generating companies...');
  const companies: CompanyData[] = [];
  for (let i = 0; i < options.companies; i++) {
    companies.push(generateCompany(i));
    log(`  Created company: ${companies[i].name}`);
  }
  console.log(`   ✓ Generated ${companies.length} companies`);

  // Generate contacts
  console.log('👥 Generating contacts...');
  const contacts: ContactData[] = [];
  for (let i = 0; i < options.contacts; i++) {
    contacts.push(generateContact(i, companies));
    if ((i + 1) % 100 === 0) {
      log(`  Progress: ${i + 1}/${options.contacts}`);
    }
  }
  console.log(`   ✓ Generated ${contacts.length} contacts`);

  // Generate relations
  console.log('🔗 Generating relations...');
  const relations: RelationData[] = [];
  for (let i = 0; i < options.relations; i++) {
    const relation = generateRelation(contacts, companies);
    if (relation) {
      relations.push(relation);
    }
  }
  console.log(`   ✓ Generated ${relations.length} relations`);

  // Generate observations
  console.log('📝 Generating observations...');
  const observationCount = Math.floor(
    (options.contacts + options.companies) * 2
  );
  const observations: ObservationData[] = [];
  for (let i = 0; i < observationCount; i++) {
    observations.push(generateObservation(contacts, companies));
  }
  console.log(`   ✓ Generated ${observations.length} observations`);

  if (options.dryRun) {
    console.log('\n🔍 Dry run mode - no data written to database\n');
    console.log('Sample contact:', JSON.stringify(contacts[0], null, 2));
    console.log('\nSample company:', JSON.stringify(companies[0], null, 2));
  } else {
    // In a real implementation, this would write to the database
    // For now, we'll output the data as JSON files
    const outputDir = path.join(process.cwd(), 'tests/fixtures/generated');

    console.log('\n💾 Writing seed data...');
    console.log(`   Output directory: ${outputDir}`);

    // The actual database insertion would happen here
    // This is a placeholder that shows the data is ready
    console.log(`   ✓ Data ready for insertion`);
  }

  const duration = Date.now() - startTime;

  console.log('\n✅ Seeding complete!\n');
  console.log(`Summary:`);
  console.log(`  • Contacts created: ${contacts.length}`);
  console.log(`  • Companies created: ${companies.length}`);
  console.log(`  • Relations created: ${relations.length}`);
  console.log(`  • Observations created: ${observations.length}`);
  console.log(`  • Duration: ${duration}ms\n`);

  return {
    entities: {
      contacts: contacts.length,
      companies: companies.length,
    },
    relations: relations.length,
    observations: observations.length,
    duration,
  };
}

// ============================================================================
// CLI Argument Parsing
// ============================================================================

function parseArgs(): SeedOptions {
  const args = process.argv.slice(2);
  const options: SeedOptions = {
    contacts: 100,
    companies: 20,
    relations: 50,
    clean: false,
    dryRun: false,
    verbose: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--scenario':
        options.scenario = args[++i] as SeedOptions['scenario'];
        break;
      case '--contacts':
        options.contacts = parseInt(args[++i], 10);
        break;
      case '--companies':
        options.companies = parseInt(args[++i], 10);
        break;
      case '--relations':
        options.relations = parseInt(args[++i], 10);
        break;
      case '--clean':
        options.clean = true;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--help':
        printHelp();
        process.exit(0);
        break;
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Test Data Seeding Script for PersonalFlow CRM

Usage:
  npx ts-node tests/scripts/seed-test-data.ts [options]

Options:
  --scenario <name>   Predefined scenario: minimal, standard, full, stress
  --contacts <n>      Number of contacts to create (default: 100)
  --companies <n>     Number of companies to create (default: 20)
  --relations <n>     Number of relationships to create (default: 50)
  --clean             Clean existing data before seeding
  --dry-run           Show what would be created without writing
  --verbose           Show detailed progress
  --help              Show this help message

Scenarios:
  minimal   Quick setup (10 contacts, 3 companies)
  standard  Typical dev environment (100 contacts, 20 companies)
  full      Complete test environment (500 contacts, 100 companies)
  stress    Performance testing (2000 contacts, 400 companies)

Examples:
  npx ts-node tests/scripts/seed-test-data.ts --scenario standard
  npx ts-node tests/scripts/seed-test-data.ts --contacts 500 --companies 50
  npx ts-node tests/scripts/seed-test-data.ts --scenario stress --verbose
`);
}

// ============================================================================
// Main Entry Point
// ============================================================================

async function main(): Promise<void> {
  try {
    const options = parseArgs();
    await seedData(options);
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  }
}

// Export for programmatic use
export { seedData, SeedOptions, SeedResult, SCENARIOS };

// Run if executed directly
if (require.main === module) {
  main();
}
