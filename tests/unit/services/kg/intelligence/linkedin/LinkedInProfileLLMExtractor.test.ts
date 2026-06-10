// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  LinkedInProfileLLMExtractor,
  extractJsonObject,
  type ProfileChatPort,
} from '../../../../../../src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor';

/** Build a fake chat port that returns a fixed string (or throws). */
function fakeChat(response: string | (() => Promise<string>)): {
  port: ProfileChatPort;
  chat: ReturnType<typeof vi.fn>;
} {
  const chat = vi.fn(
    typeof response === 'function' ? response : async () => response
  );
  return { port: { chat }, chat };
}

const RICH_JSON = JSON.stringify({
  first_name: 'Ada',
  last_name: 'Lovelace',
  headline: 'Mathematician | Analytical Engine',
  about: 'Pioneer of computing.',
  location: 'London, UK',
  current_company: 'Analytical Engine Co',
  current_title: 'Lead Analyst',
  experiences: [
    {
      company: 'Analytical Engine Co',
      title: 'Lead Analyst',
      start_date: '1843',
      is_current: true,
      location: 'London',
    },
    { company: 'Babbage Lab', title: 'Collaborator', end_date: '1843' },
  ],
  education: [{ school: 'Home tutoring', field: 'Mathematics' }],
  skills: ['Algorithms', 'Mathematics'],
  emails: ['ada@example.com'],
  phones: [],
});

describe('LinkedInProfileLLMExtractor', () => {
  it('parses a clean JSON response into a validated rich profile', async () => {
    const { port } = fakeChat(RICH_JSON);
    const extractor = new LinkedInProfileLLMExtractor(port);

    const res = await extractor.extractRichProfile({
      visibleText: 'Ada Lovelace — Lead Analyst at Analytical Engine Co',
    });

    expect(res.success).toBe(true);
    expect(res.data?.first_name).toBe('Ada');
    expect(res.data?.experiences).toHaveLength(2);
    expect(res.data?.experiences[0].is_current).toBe(true);
    expect(res.data?.education[0].school).toBe('Home tutoring');
    expect(res.data?.skills).toContain('Algorithms');
  });

  it('extracts JSON wrapped in ```json fences', async () => {
    const { port } = fakeChat('```json\n' + RICH_JSON + '\n```');
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(true);
    expect(res.data?.last_name).toBe('Lovelace');
  });

  it('extracts JSON surrounded by prose', async () => {
    const { port } = fakeChat(
      `Sure! Here is the profile:\n${RICH_JSON}\nLet me know if you need more.`
    );
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(true);
    expect(res.data?.current_company).toBe('Analytical Engine Co');
  });

  it('defaults arrays when optional fields are omitted', async () => {
    const { port } = fakeChat(JSON.stringify({ first_name: 'Solo' }));
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(true);
    expect(res.data?.experiences).toEqual([]);
    expect(res.data?.skills).toEqual([]);
  });

  it('fails with invalid_json when a balanced object is not valid JSON', async () => {
    // Balanced braces (so extractJsonObject returns a candidate) but invalid
    // JSON (trailing comma) — exercises the JSON.parse failure path.
    const { port } = fakeChat('{"first_name": "Ada",}');
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('invalid_json');
    expect(res.raw).toContain('first_name');
  });

  it('fails with no_json_in_response when braces are unbalanced (no closing)', async () => {
    const { port } = fakeChat('{ first_name: "Ada", ');
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('no_json_in_response');
  });

  it('fails with no_json_in_response when the model returns prose only', async () => {
    const { port } = fakeChat('I could not find a profile on this page.');
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('no_json_in_response');
  });

  it('fails with schema_validation_failed when a required sub-field is missing', async () => {
    // experiences[].company is required (min length 1)
    const { port } = fakeChat(
      JSON.stringify({ experiences: [{ title: 'No company here' }] })
    );
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('schema_validation_failed');
  });

  it('never throws when the LLM call rejects — returns llm_call_failed', async () => {
    const { port } = fakeChat(async () => {
      throw new Error('model timeout');
    });
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: 'x' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('llm_call_failed');
    expect(res.detail).toContain('model timeout');
  });

  it('short-circuits with empty_input when no content is provided', async () => {
    const { port, chat } = fakeChat(RICH_JSON);
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({ visibleText: '   ' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('empty_input');
    expect(chat).not.toHaveBeenCalled();
  });

  it('runs on voyager JSON alone (no visible text) and feeds it to the model', async () => {
    const { port, chat } = fakeChat(RICH_JSON);
    const extractor = new LinkedInProfileLLMExtractor(port);
    const res = await extractor.extractRichProfile({
      visibleText: '',
      voyagerJson: { firstName: 'Ada', headline: 'Mathematician' },
      profileUrl: 'https://www.linkedin.com/in/ada',
    });
    expect(res.success).toBe(true);
    // The user message must carry the Voyager JSON + URL and the system message
    // must enumerate the snake_case schema keys (prompt/schema can't drift).
    const messages = chat.mock.calls[0][0];
    const system = messages.find((m: { role: string }) => m.role === 'system');
    const user = messages.find((m: { role: string }) => m.role === 'user');
    expect(system.content).toContain('experiences');
    expect(user.content).toContain('Mathematician');
    expect(user.content).toContain('linkedin.com/in/ada');
  });
});

describe('extractJsonObject', () => {
  it('ignores braces inside string literals', () => {
    const raw = '{"about": "I love {curly} braces", "skills": ["a"]}';
    const out = extractJsonObject(raw);
    expect(out).toBe(raw);
    // out === raw is asserted above, so parsing raw (a known string) is
    // equivalent and avoids a redundant non-null assertion on out.
    expect(JSON.parse(raw).about).toContain('{curly}');
  });

  it('returns the first balanced object and drops trailing text', () => {
    const out = extractJsonObject('prefix {"a":1} suffix {"b":2}');
    expect(out).toBe('{"a":1}');
  });

  it('returns null when there is no object', () => {
    expect(extractJsonObject('no json here')).toBeNull();
    expect(extractJsonObject('')).toBeNull();
  });
});
