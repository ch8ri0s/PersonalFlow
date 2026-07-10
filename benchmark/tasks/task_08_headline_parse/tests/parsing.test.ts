// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { parseHeadline, splitName } from './parsing';

describe('parseHeadline — i18n connectors & middot noise', () => {
  it('parses the French "chez" connector', () => {
    expect(parseHeadline('Directeur Technique chez Acme')).toEqual({
      jobTitle: 'Directeur Technique',
      company: 'Acme',
    });
  });

  it('parses the German "bei" connector', () => {
    expect(parseHeadline('Ingenieur bei Siemens')).toEqual({
      jobTitle: 'Ingenieur',
      company: 'Siemens',
    });
  });

  it('drops a trailing middot segment from the company', () => {
    expect(parseHeadline('Software Engineer at Acme · Remote')).toEqual({
      jobTitle: 'Software Engineer',
      company: 'Acme',
    });
  });

  it('uses only the pre-middot part when there is no separator', () => {
    expect(parseHeadline('Founder · Angel Investor')).toEqual({
      jobTitle: 'Founder',
      company: '',
    });
  });

  it('strips middot noise even with a country connector', () => {
    expect(parseHeadline('Ingenieur bei Siemens · Zürich')).toEqual({
      jobTitle: 'Ingenieur',
      company: 'Siemens',
    });
  });

  describe('regressions (existing behaviour preserved)', () => {
    it('handles " at "', () => {
      expect(parseHeadline('Software Engineer at Acme')).toEqual({
        jobTitle: 'Software Engineer',
        company: 'Acme',
      });
    });
    it('handles " @ "', () => {
      expect(parseHeadline('CEO @ Acme')).toEqual({
        jobTitle: 'CEO',
        company: 'Acme',
      });
    });
    it('handles a single pipe', () => {
      expect(parseHeadline('Software Engineer | Acme')).toEqual({
        jobTitle: 'Software Engineer',
        company: 'Acme',
      });
    });
    it('handles a single dash', () => {
      expect(parseHeadline('Software Engineer - Acme')).toEqual({
        jobTitle: 'Software Engineer',
        company: 'Acme',
      });
    });
    it('handles a comma', () => {
      expect(parseHeadline('Software Engineer, Acme')).toEqual({
        jobTitle: 'Software Engineer',
        company: 'Acme',
      });
    });
    it('treats a multi-pipe list as a whole job title', () => {
      expect(parseHeadline('Expert | Lead | Manager')).toEqual({
        jobTitle: 'Expert | Lead | Manager',
        company: '',
      });
    });
    it('falls back to the whole string with no separator', () => {
      expect(parseHeadline('Data Scientist')).toEqual({
        jobTitle: 'Data Scientist',
        company: '',
      });
    });
    it('splitName still works', () => {
      expect(splitName('Ada Lovelace')).toEqual({
        first: 'Ada',
        last: 'Lovelace',
      });
    });
  });
});
