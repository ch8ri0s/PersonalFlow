/**
 * Contacts Seeder
 *
 * Seeds realistic contact data for development
 */

const { v4: uuidv4 } = require('uuid');

const SAMPLE_CONTACTS = [
  {
    first_name: 'Sarah',
    last_name: 'Chen',
    email: 'sarah.chen@techcorp.com',
    phone: '+1-555-0101',
    job_title: 'VP of Engineering',
    company: 'TechCorp',
    linkedin: 'https://linkedin.com/in/sarahchen',
    bio: 'Engineering leader with 15+ years experience in SaaS and cloud infrastructure.',
  },
  {
    first_name: 'Michael',
    last_name: 'Rodriguez',
    email: 'mrodriguez@innovate.io',
    phone: '+1-555-0102',
    job_title: 'Product Manager',
    company: 'Innovate Labs',
    linkedin: 'https://linkedin.com/in/michaelrodriguez',
    bio: 'Product strategist focused on AI and machine learning applications.',
  },
  {
    first_name: 'Emily',
    last_name: 'Watson',
    email: 'emily.watson@designstudio.com',
    phone: '+1-555-0103',
    job_title: 'Lead Designer',
    company: 'DesignStudio',
    linkedin: 'https://linkedin.com/in/emilywatson',
    bio: 'Award-winning UX designer specializing in enterprise applications.',
  },
  {
    first_name: 'David',
    last_name: 'Kim',
    email: 'david.kim@startupventures.com',
    phone: '+1-555-0104',
    job_title: 'Co-Founder & CEO',
    company: 'Startup Ventures',
    linkedin: 'https://linkedin.com/in/davidkim',
    bio: 'Serial entrepreneur with 3 successful exits in B2B SaaS.',
  },
  {
    first_name: 'Jennifer',
    last_name: 'Martinez',
    email: 'j.martinez@globalconsulting.com',
    phone: '+1-555-0105',
    job_title: 'Senior Consultant',
    company: 'Global Consulting',
    linkedin: 'https://linkedin.com/in/jennifermartinez',
    bio: 'Business transformation consultant with expertise in digital strategy.',
  },
  {
    first_name: 'Alex',
    last_name: 'Thompson',
    email: 'athompson@devtools.io',
    phone: '+1-555-0106',
    job_title: 'Staff Engineer',
    company: 'DevTools',
    linkedin: 'https://linkedin.com/in/alexthompson',
    bio: 'Open source contributor and developer tools enthusiast.',
  },
  {
    first_name: 'Lisa',
    last_name: 'Anderson',
    email: 'lisa@marketingpro.com',
    phone: '+1-555-0107',
    job_title: 'CMO',
    company: 'MarketingPro',
    linkedin: 'https://linkedin.com/in/lisaanderson',
    bio: 'Growth marketing expert with proven track record in B2B SaaS.',
  },
  {
    first_name: 'James',
    last_name: 'Wilson',
    email: 'james.wilson@fintech.com',
    phone: '+1-555-0108',
    job_title: 'Head of Sales',
    company: 'FinTech Solutions',
    linkedin: 'https://linkedin.com/in/jameswilson',
    bio: 'Sales leader specializing in enterprise financial technology.',
  },
];

/**
 * Seed contacts
 */
function seedContacts(db) {
  console.log('👥 Seeding contacts...');

  const insertContact = db.prepare(`
    INSERT INTO entities (
      id, type, name, properties, confidence, source,
      created_at, updated_at, is_current
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const contacts = [];
  const now = new Date().toISOString();

  for (const contact of SAMPLE_CONTACTS) {
    const id = uuidv4();
    const name = `${contact.first_name} ${contact.last_name}`;

    const properties = {
      first_name: contact.first_name,
      last_name: contact.last_name,
      email: contact.email,
      phone: contact.phone,
      job_title: contact.job_title,
      company: contact.company,
      linkedin: contact.linkedin,
      bio: contact.bio,
    };

    insertContact.run(
      id,
      'Contact',
      name,
      JSON.stringify(properties),
      1.0,
      'seed',
      now,
      now,
      1 // is_current
    );

    contacts.push({ id, ...contact });
  }

  console.log(`  ✓ Created ${contacts.length} contacts`);

  return contacts;
}

module.exports = { seedContacts };
