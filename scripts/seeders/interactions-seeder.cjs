/**
 * Interactions Seeder
 *
 * Seeds interaction history (meetings, calls, notes)
 */

const { v4: uuidv4 } = require('uuid');

const INTERACTION_TYPES = ['meeting', 'call', 'email', 'note'];
const MEETING_TITLES = [
  'Quarterly Business Review',
  'Product Demo',
  'Discovery Call',
  'Follow-up Meeting',
  'Technical Discussion',
  'Contract Negotiation',
  'Kickoff Meeting',
  'Status Update',
];

const NOTE_TEMPLATES = [
  'Great conversation about {topic}. Next steps: {action}.',
  'Discussed {topic}. They seem interested in {interest}.',
  '{name} mentioned they are looking for {need}.',
  'Follow up required on {topic} by next week.',
  'Positive meeting. {name} agreed to {commitment}.',
];

/**
 * Seed interactions for contacts
 */
function seedInteractions(db, contacts) {
  console.log('💬 Seeding interactions...');

  const insertObservation = db.prepare(`
    INSERT INTO observations (
      id, entity_id, observed_at, observer_type, observation_type, data, confidence
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  let interactionCount = 0;
  const now = Date.now();

  for (const contact of contacts) {
    // Create 2-5 interactions per contact
    const numInteractions = Math.floor(Math.random() * 4) + 2;

    for (let i = 0; i < numInteractions; i++) {
      const interactionType = INTERACTION_TYPES[Math.floor(Math.random() * INTERACTION_TYPES.length)];

      // Random date within last 90 days
      const daysAgo = Math.floor(Math.random() * 90);
      const observedAt = new Date(now - daysAgo * 24 * 60 * 60 * 1000).toISOString();

      let value = {};

      switch (interactionType) {
        case 'meeting':
          value = {
            title: MEETING_TITLES[Math.floor(Math.random() * MEETING_TITLES.length)],
            duration: [30, 60, 90][Math.floor(Math.random() * 3)],
            location: Math.random() > 0.5 ? 'Zoom' : 'Office',
            attendees: [contact.first_name],
          };
          break;

        case 'call':
          value = {
            duration: [15, 30, 45][Math.floor(Math.random() * 3)],
            direction: Math.random() > 0.5 ? 'outbound' : 'inbound',
            outcome: ['connected', 'voicemail', 'busy'][Math.floor(Math.random() * 3)],
          };
          break;

        case 'email':
          value = {
            subject: `Re: ${MEETING_TITLES[Math.floor(Math.random() * MEETING_TITLES.length)]}`,
            direction: Math.random() > 0.5 ? 'sent' : 'received',
            has_attachments: Math.random() > 0.7,
          };
          break;

        case 'note':
          const template = NOTE_TEMPLATES[Math.floor(Math.random() * NOTE_TEMPLATES.length)];
          value = {
            content: template
              .replace('{name}', contact.first_name)
              .replace('{topic}', ['pricing', 'features', 'timeline', 'integration'][Math.floor(Math.random() * 4)])
              .replace('{action}', ['send proposal', 'schedule demo', 'provide references'][Math.floor(Math.random() * 3)])
              .replace('{interest}', ['enterprise features', 'API access', 'custom integrations'][Math.floor(Math.random() * 3)])
              .replace('{need}', ['better reporting', 'automation', 'scalability'][Math.floor(Math.random() * 3)])
              .replace('{commitment}', ['review proposal', 'meet next week', 'introduce decision maker'][Math.floor(Math.random() * 3)]),
          };
          break;
      }

      insertObservation.run(
        uuidv4(),
        contact.id,
        observedAt,
        'system', // observer_type
        interactionType, // observation_type
        JSON.stringify(value), // data
        1.0 // confidence
      );

      interactionCount++;
    }
  }

  console.log(`  ✓ Created ${interactionCount} interactions`);

  return interactionCount;
}

module.exports = { seedInteractions };
