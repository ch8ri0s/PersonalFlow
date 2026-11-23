// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4, D8: a free-text value that carries an email address (while
 * `email` is redacted) or a phone number (while `phone` is redacted) is
 * dropped whole (`null`), at any depth, in every tool's free-text field.
 * Ordinary text and short digit groups (dates, years, counts) stay, and
 * nothing is dropped when the kind is not redacted.
 */
import { describe, it, expect } from 'vitest';
import type { AgentToolName } from '../../../../../src/mcp/catalog';
import {
  applyResponseFilter,
  type ResponseFilterSettings,
} from '../../../../../src/mcp/catalog/responseFilter';
import {
  containsEmailAddress,
  containsPhoneNumber,
} from '../../../../../src/mcp/catalog/responseFilter/redaction';
import { textResponse } from '../../../../../src/mcp/utils';
import { DEFAULT_REDACTED_FIELDS } from '../../../../../src/shared/agentSurface/agentHostGrant';
import { IDS, TOOL_FIXTURES } from './toolFixtures';

const DEFAULTS: ResponseFilterSettings = {
  redacted_fields: DEFAULT_REDACTED_FIELDS,
  summaries_only: false,
};
const NOTHING: ResponseFilterSettings = {
  redacted_fields: [],
  summaries_only: false,
};
const EMAIL_ONLY: ResponseFilterSettings = {
  redacted_fields: ['email'],
  summaries_only: false,
};
const PHONE_ONLY: ResponseFilterSettings = {
  redacted_fields: ['phone'],
  summaries_only: false,
};

const EMAIL_TEXT = 'Reach her at kim.lee@example.org, she knows Alex';
const PHONE_TEXT = 'Call +41 79 123 45 67 after lunch';

type Json = Record<string, any>;

function run(
  tool: AgentToolName,
  settings: ResponseFilterSettings,
  payload: unknown
): Json {
  const result = applyResponseFilter(
    { name: tool },
    textResponse(payload),
    settings
  );
  return JSON.parse(result.content[0].text) as Json;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** One case per free-text field: build the payload, read the field back. */
interface FieldCase {
  label: string;
  tool: AgentToolName;
  build: (text: string) => Json;
  read: (body: Json) => unknown;
}

const FIELD_CASES: FieldCase[] = [
  {
    label: 'get-contact relationships[].context',
    tool: 'get-contact',
    build: (text) => {
      const p = clone(TOOL_FIXTURES['get-contact']) as Json;
      p.relationships[0].context = text;
      return p;
    },
    read: (b) => b.relationships[0].context,
  },
  {
    label: 'get-network connections[].relationship.context',
    tool: 'get-network',
    build: (text) => {
      const p = clone(TOOL_FIXTURES['get-network']) as Json;
      p.connections[0].relationship.context = text;
      return p;
    },
    read: (b) => b.connections[0].relationship.context,
  },
  {
    label: 'link-contacts relation.context',
    tool: 'link-contacts',
    build: (text) => {
      const p = clone(TOOL_FIXTURES['link-contacts']) as Json;
      p.relation.context = text;
      return p;
    },
    read: (b) => b.relation.context,
  },
  {
    label: 'get-relations relations[].properties (nested string)',
    tool: 'get-relations',
    build: (text) => {
      const p = clone(TOOL_FIXTURES['get-relations']) as Json;
      p.relations[0].properties = { context: text, title: 'VP' };
      return p;
    },
    read: (b) => b.relations[0].properties.context,
  },
  {
    label: 'record-interaction recorded.source_ref',
    tool: 'record-interaction',
    build: (text) => {
      const p = clone(TOOL_FIXTURES['record-interaction']) as Json;
      p.recorded.source_ref = text;
      return p;
    },
    read: (b) => b.recorded.source_ref,
  },
  {
    label: 'gap-analysis contacts[].gaps[].description',
    tool: 'gap-analysis',
    build: (text) => {
      const p = clone(TOOL_FIXTURES['gap-analysis']) as Json;
      p.contacts[0].gaps[0].description = text;
      return p;
    },
    read: (b) => b.contacts[0].gaps[0].description,
  },
  {
    label: 'gap-analysis gaps[].recommended_action (single contact)',
    tool: 'gap-analysis',
    build: (text) => ({
      contact_id: IDS.alex,
      gaps: [
        {
          entity_id: IDS.alex,
          gap_type: 'missing_phone',
          severity: 'low',
          description: 'No phone number on file.',
          recommended_action: text,
          confidence: 1,
          days_since: null,
        },
      ],
    }),
    read: (b) => b.gaps[0].recommended_action,
  },
];

describe('D8: free text carrying a redacted kind is dropped whole', () => {
  for (const c of FIELD_CASES) {
    it(`${c.label}: an email address is dropped while email is redacted`, () => {
      expect(c.read(run(c.tool, EMAIL_ONLY, c.build(EMAIL_TEXT)))).toBeNull();
      expect(c.read(run(c.tool, DEFAULTS, c.build(EMAIL_TEXT)))).toBeNull();
    });

    it(`${c.label}: a phone number is dropped while phone is redacted`, () => {
      expect(c.read(run(c.tool, PHONE_ONLY, c.build(PHONE_TEXT)))).toBeNull();
      expect(c.read(run(c.tool, DEFAULTS, c.build(PHONE_TEXT)))).toBeNull();
    });

    it(`${c.label}: kept when its kind is not redacted`, () => {
      expect(c.read(run(c.tool, NOTHING, c.build(EMAIL_TEXT)))).toBe(
        EMAIL_TEXT
      );
      expect(c.read(run(c.tool, NOTHING, c.build(PHONE_TEXT)))).toBe(
        PHONE_TEXT
      );
      expect(c.read(run(c.tool, PHONE_ONLY, c.build(EMAIL_TEXT)))).toBe(
        EMAIL_TEXT
      );
      expect(c.read(run(c.tool, EMAIL_ONLY, c.build(PHONE_TEXT)))).toBe(
        PHONE_TEXT
      );
    });
  }

  it('ordinary text, dates, years and counts are kept under the defaults', () => {
    const kept = [
      'Met at the conference in 2019',
      'Introduced on 2026-11-23, again on 23.11.2026',
      'Ticket 4521 closed after 3 weeks',
      'Last seen 2026-11-01T09:30:00.000Z',
      'Ratio 1:2, budget 120000',
    ];
    for (const text of kept) {
      const c = FIELD_CASES[0];
      expect(c.read(run(c.tool, DEFAULTS, c.build(text)))).toBe(text);
    }
  });

  it('counts and record structure stay unchanged', () => {
    const body = run('get-contact', DEFAULTS, FIELD_CASES[0].build(PHONE_TEXT));
    expect(body.relationships).toHaveLength(1);
    expect(body.relationships[0].type).toBe('knows');
    expect(body.stats).toEqual({ total_relationships: 1, total_notes: 1 });
    expect(body.omitted_fields).toEqual([...DEFAULT_REDACTED_FIELDS]);
  });

  it('a phone number in a record name is dropped while phone is redacted', () => {
    const payload = {
      results: [{ id: IDS.alex, type: 'Meeting', name: 'Call 079 123 45 67' }],
      total: 1,
    };
    expect(run('search-graph', PHONE_ONLY, payload).results[0].name).toBeNull();
    expect(run('search-graph', NOTHING, payload).results[0].name).toBe(
      'Call 079 123 45 67'
    );
  });
});

describe('Unicode forms of an address (security review)', () => {
  it.each([
    ['an ideographic full stop', 'kim@example\u3002org'],
    ['a half-width ideographic full stop', 'kim@example\uff61org'],
    ['a full-width full stop', 'kim@example\uff0eorg'],
    ['a soft hyphen in the address', 'kim@exa\u00admple.org'],
  ])('%s still reads as an address', (_label, text) => {
    expect(containsEmailAddress(`write to ${text} soon`)).toBe(true);
  });

  it('plain text with an @ but no dot after it is kept', () => {
    expect(containsEmailAddress('meet @ the office, 3pm')).toBe(false);
    expect(containsEmailAddress('ping @kim tomorrow')).toBe(false);
  });

  it('a full-width @ in free text is dropped while email is redacted', () => {
    const c = FIELD_CASES[0];
    const text = 'Write to kim＠example．org';
    expect(c.read(run(c.tool, EMAIL_ONLY, c.build(text)))).toBeNull();
    expect(c.read(run(c.tool, NOTHING, c.build(text)))).toBe(text);
  });
});

describe('containsPhoneNumber', () => {
  it.each([
    '+41 79 123 45 67',
    '+1 (555) 123-4567',
    '079 123 45 67',
    '(555) 123-4567',
    '555.123.4567',
    '0791234567',
    '+33612345678',
    'tel:+41791234567',
  ])('matches %s', (text) => {
    expect(containsPhoneNumber(`call ${text} today`)).toBe(true);
  });

  it.each([
    '2026-11-23',
    '23.11.2026',
    '2026-11-23T09:30:00.000Z',
    '12 projects and 350 people',
    'room 4521',
    '123-4567',
    '+41 79',
    '',
  ])('does not match %s', (text) => {
    expect(containsPhoneNumber(text)).toBe(false);
  });

  it.each([
    ['a number next to other digit groups', 'ref 2026 11 23 079 123 45 67'],
    ['a run above 15 digits', '1234 5678 9012 3456 78'],
    ['full-width digits and plus', '＋４１ ７９ １２３ ４５ ６７'],
    ['no-break spaces', '079 123 45 67'],
    ['narrow no-break spaces', '079 123 45 67'],
    ['thin spaces', '079 123 45 67'],
    ['slashes', '079/123/45/67'],
    ['Arabic-Indic digits', '٠٧٩١٢٣٤٥٦٧'],
    ['a non-breaking hyphen', '079‑123‑45‑67'],
  ])('fails closed on %s (security review)', (_label, text) => {
    expect(containsPhoneNumber(`note: ${text}`)).toBe(true);
  });

  it.each(['23/11/2026', '2026-11-23', 'in 2019', 'at 09:30:00.000'])(
    'still keeps a lone date, time, year or short count: %s',
    (text) => {
      expect(containsPhoneNumber(text)).toBe(false);
    }
  );

  it.each([
    '2018-2024',
    '2026-11-23 09:30',
    '11/23/2026, 3 people',
    'Worked together 2018-2024; 12 projects',
    '2026-11-23T09:30:00+01:00',
  ])('over-matches (documented, strict side): %s', (text) => {
    expect(containsPhoneNumber(text)).toBe(true);
  });

  it.each([
    ['a soft hyphen inside the number', '079\u00ad123\u00ad45\u00ad67'],
    ['a zero-width space inside the number', '0791\u200b234567'],
    ['a variation selector inside the number', '07912\ufe0f34567'],
    ['a combining grapheme joiner', '0791\u034f234567'],
    [
      'astral (Adlam) digits',
      '\u{1E950}\u{1E957}\u{1E959}\u{1E951}\u{1E952}\u{1E953}\u{1E954}\u{1E955}\u{1E956}',
    ],
    ['a date-shaped run after +', '+2026.11.23'],
    ['a date followed by more digits', '2026-11-23 0791234'],
    ['a Hangul filler inside the number', '0791\u3164234567'],
    ['a Mongolian variation selector inside the number', '0791\u180b234567'],
    ['combining marks inside the number', '079\u0301 123\u0301 45 67'],
    ['a clock with a phone-sized fraction', '09:30:00.791234567'],
    ['an impossible clock', '79:12:34.567'],
  ])('fails closed on %s (security review, round 3)', (_label, text) => {
    expect(containsPhoneNumber(`note ${text} end`)).toBe(true);
  });

  it('is false for non-strings', () => {
    expect(containsPhoneNumber(41791234567)).toBe(false);
    expect(containsPhoneNumber(null)).toBe(false);
  });

  it('stays linear on a long adversarial input', () => {
    const input = '1-'.repeat(50_000);
    const started = Date.now();
    containsPhoneNumber(input);
    expect(Date.now() - started).toBeLessThan(500);
  });
});
