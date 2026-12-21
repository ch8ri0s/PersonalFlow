// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInRichProfileSchema tolerates the scalar-type slips Gemma-3-1B makes
 * on real profiles (DW-212). In the 2026-10-16 eval, four of the six
 * linkedin-text fixtures failed validation outright on `"current_company":
 * true` (and one on `"start_year": 2015`), so the whole profile was lost.
 */
import { describe, it, expect, vi } from 'vitest';
import { LinkedInRichProfileSchema } from '../../../../../../src/services/kg/intelligence/linkedin/linkedInProfileSchema';
import {
  LinkedInProfileLLMExtractor,
  type ProfileChatPort,
} from '../../../../../../src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

/** Shape of the li-partner reply from the eval run (trimmed). */
const SLIPPED_REPLY = {
  first_name: 'David',
  last_name: 'Morgenthaler',
  headline: 'Partner at Morgenthaler Law',
  location: 'Zürich, Switzerland',
  current_company: true,
  current_title: 'Partner',
  experiences: [
    {
      company: 'Morgenthaler Law',
      title: 'Partner',
      start_date: '2018',
      end_date: null,
      is_current: true,
    },
    { company: 'Lenz & Staehelin', title: 'Associate', end_date: 2018 },
  ],
  education: [
    { school: 'University of Zurich', start_year: 2008, end_year: '2013' },
  ],
};

describe('LinkedInRichProfileSchema (DW-212)', () => {
  it('keeps the profile when a text field has the wrong scalar type', () => {
    const result = LinkedInRichProfileSchema.safeParse(SLIPPED_REPLY);

    expect(result.success).toBe(true);
    const profile = result.data!;
    expect(profile.first_name).toBe('David');
    expect(profile.current_title).toBe('Partner');
    expect(profile.experiences[0].end_date).toBeUndefined();
    expect(profile.experiences[1].end_date).toBe('2018');
    expect(profile.education[0].start_year).toBe('2008');
    expect(profile.education[0].end_year).toBe('2013');
  });

  it('takes current_company from the is_current experience when the reply has none', () => {
    const result = LinkedInRichProfileSchema.safeParse(SLIPPED_REPLY);
    expect(result.data?.current_company).toBe('Morgenthaler Law');

    const omitted = LinkedInRichProfileSchema.safeParse({
      ...SLIPPED_REPLY,
      current_company: undefined,
    });
    expect(omitted.data?.current_company).toBe('Morgenthaler Law');
  });

  it('keeps an explicit current_company string as given', () => {
    const result = LinkedInRichProfileSchema.safeParse({
      ...SLIPPED_REPLY,
      current_company: 'Morgenthaler & Partners',
    });
    expect(result.data?.current_company).toBe('Morgenthaler & Partners');
  });

  it('leaves current_company unset when no experience is current', () => {
    const result = LinkedInRichProfileSchema.safeParse({
      current_company: true,
      experiences: [{ company: 'Past Co', is_current: false }],
    });
    expect(result.success).toBe(true);
    expect(result.data?.current_company).toBeUndefined();
  });

  it.each([
    ['an object', { headline: { text: 'x' } }],
    ['an array', { location: ['Zürich'] }],
    ['a non-string company', { experiences: [{ company: true }] }],
    ['a missing company', { experiences: [{ title: 'No company' }] }],
  ])('still rejects %s', (_label, reply) => {
    expect(LinkedInRichProfileSchema.safeParse(reply).success).toBe(false);
  });

  it('lets the extractor return the profile without a retry', async () => {
    const chat = vi.fn(async () => JSON.stringify(SLIPPED_REPLY));
    const extractor = new LinkedInProfileLLMExtractor({
      chat,
    } as ProfileChatPort);

    const res = await extractor.extractRichProfile({ visibleText: 'x' });

    expect(res.success).toBe(true);
    expect(res.data?.current_company).toBe('Morgenthaler Law');
    expect(chat).toHaveBeenCalledTimes(1);
  });
});
