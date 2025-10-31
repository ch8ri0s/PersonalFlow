/**
 * Companies Seeder
 *
 * Seeds company data for development
 */

const { v4: uuidv4 } = require('uuid');

const SAMPLE_COMPANIES = [
  {
    name: 'TechCorp',
    domain: 'techcorp.com',
    industry: 'Technology',
    size: '1000-5000',
    description: 'Leading enterprise cloud infrastructure provider',
    website: 'https://techcorp.com',
    headquarters: 'San Francisco, CA',
  },
  {
    name: 'Innovate Labs',
    domain: 'innovate.io',
    industry: 'AI/ML',
    size: '50-200',
    description: 'AI-powered product development platform',
    website: 'https://innovate.io',
    headquarters: 'Seattle, WA',
  },
  {
    name: 'DesignStudio',
    domain: 'designstudio.com',
    industry: 'Design Services',
    size: '10-50',
    description: 'Award-winning UX/UI design agency',
    website: 'https://designstudio.com',
    headquarters: 'New York, NY',
  },
  {
    name: 'Startup Ventures',
    domain: 'startupventures.com',
    industry: 'Venture Capital',
    size: '10-50',
    description: 'Early-stage venture capital firm',
    website: 'https://startupventures.com',
    headquarters: 'Palo Alto, CA',
  },
  {
    name: 'Global Consulting',
    domain: 'globalconsulting.com',
    industry: 'Consulting',
    size: '5000+',
    description: 'Global management consulting firm',
    website: 'https://globalconsulting.com',
    headquarters: 'Boston, MA',
  },
  {
    name: 'DevTools',
    domain: 'devtools.io',
    industry: 'Developer Tools',
    size: '200-1000',
    description: 'Next-generation developer productivity platform',
    website: 'https://devtools.io',
    headquarters: 'Austin, TX',
  },
  {
    name: 'MarketingPro',
    domain: 'marketingpro.com',
    industry: 'Marketing',
    size: '100-500',
    description: 'B2B marketing automation platform',
    website: 'https://marketingpro.com',
    headquarters: 'Chicago, IL',
  },
  {
    name: 'FinTech Solutions',
    domain: 'fintech.com',
    industry: 'Financial Services',
    size: '500-1000',
    description: 'Enterprise financial management software',
    website: 'https://fintech.com',
    headquarters: 'New York, NY',
  },
];

/**
 * Seed companies
 */
function seedCompanies(db) {
  console.log('🏢 Seeding companies...');

  const insertCompany = db.prepare(`
    INSERT INTO entities (
      id, type, name, properties, confidence, source,
      created_at, updated_at, is_current
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const companies = [];
  const now = new Date().toISOString();

  for (const company of SAMPLE_COMPANIES) {
    const id = uuidv4();

    const properties = {
      domain: company.domain,
      industry: company.industry,
      company_size: company.size,
      description: company.description,
      website: company.website,
      headquarters: company.headquarters,
    };

    insertCompany.run(
      id,
      'Company',
      company.name,
      JSON.stringify(properties),
      1.0,
      'seed',
      now,
      now,
      1 // is_current
    );

    companies.push({ id, ...company });
  }

  console.log(`  ✓ Created ${companies.length} companies`);

  return companies;
}

module.exports = { seedCompanies };
