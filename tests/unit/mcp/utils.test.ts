import { describe, it, expect } from 'vitest';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../src/mcp/utils';

describe('MCP Utils', () => {
  describe('textResponse', () => {
    it('wraps data in MCP text content format', () => {
      const result = textResponse({ foo: 'bar' });
      expect(result.content).toHaveLength(1);
      expect(result.content[0].type).toBe('text');
      expect(JSON.parse(result.content[0].text)).toEqual({ foo: 'bar' });
      expect(result).not.toHaveProperty('isError');
    });

    it('pretty-prints JSON with 2-space indent', () => {
      const result = textResponse({ a: 1 });
      expect(result.content[0].text).toBe(JSON.stringify({ a: 1 }, null, 2));
    });

    it('handles null and empty objects', () => {
      expect(textResponse(null).content[0].text).toBe('null');
      expect(JSON.parse(textResponse({}).content[0].text)).toEqual({});
    });

    it('handles arrays', () => {
      const result = textResponse([1, 2, 3]);
      expect(JSON.parse(result.content[0].text)).toEqual([1, 2, 3]);
    });
  });

  describe('errorResponse', () => {
    it('wraps message in MCP error format', () => {
      const result = errorResponse('Something failed');
      expect(result.content).toHaveLength(1);
      expect(result.content[0].type).toBe('text');
      expect(result.content[0].text).toBe('Something failed');
      expect(result.isError).toBe(true);
    });

    it('preserves exact error message', () => {
      const msg = 'Error: Contact not found: abc-123';
      expect(errorResponse(msg).content[0].text).toBe(msg);
    });
  });

  describe('mapEntityToContact', () => {
    const entity = {
      id: 'ent-1',
      created_at: '2026-01-01T00:00:00Z',
      properties: {
        first_name: 'Marie',
        last_name: 'Dupont',
        company: 'Acme',
        job_title: 'CTO',
        tags: ['vip', 'tech'],
        emails: [{ address: 'marie@acme.com', type: 'work', is_primary: true }],
        phones: [{ number: '+33612345678', type: 'mobile', is_primary: true }],
        linkedin_url: 'https://linkedin.com/in/mariedupont',
      },
    };

    it('extracts core contact fields', () => {
      const result = mapEntityToContact(entity);
      expect(result.id).toBe('ent-1');
      expect(result.first_name).toBe('Marie');
      expect(result.last_name).toBe('Dupont');
      expect(result.company).toBe('Acme');
      expect(result.job_title).toBe('CTO');
      expect(result.tags).toEqual(['vip', 'tech']);
      expect(result.emails).toEqual(['marie@acme.com']);
    });

    // The keys the app's contact view and the gap engine read too, so a
    // contact the gap analysis says has a role or company shows it.
    it.each([
      [{ company_name: 'Bulle SA' }, 'Bulle SA', null],
      [{ current_position: 'Agent' }, null, 'Agent'],
      [{ title: 'Broker' }, null, 'Broker'],
      [{ current_position: 'Agent', title: 'Broker' }, null, 'Agent'],
      [
        {
          company: 'Acme',
          company_name: 'Other',
          job_title: 'CTO',
          title: 'X',
        },
        'Acme',
        'CTO',
      ],
      [
        { company: '', company_name: 'Bulle SA', job_title: '' },
        'Bulle SA',
        null,
      ],
    ])('falls back for %o', (properties, company, job_title) => {
      const result = mapEntityToContact({ id: 'c', properties });
      expect(result.company).toBe(company);
      expect(result.job_title).toBe(job_title);
    });

    it('does not include phones by default', () => {
      const result = mapEntityToContact(entity);
      expect(result).not.toHaveProperty('phones');
    });

    it('includes phones when requested', () => {
      const result = mapEntityToContact(entity, { phones: true });
      expect(result.phones).toEqual(['+33612345678']);
    });

    it('includes linkedin_url when requested', () => {
      const result = mapEntityToContact(entity, { linkedin: true });
      expect(result.linkedin_url).toBe('https://linkedin.com/in/mariedupont');
    });

    it('includes created_at when requested', () => {
      const result = mapEntityToContact(entity, { created_at: true });
      expect(result.created_at).toBe('2026-01-01T00:00:00Z');
    });

    it('handles missing properties gracefully', () => {
      const sparse_entity = { id: 'ent-2', properties: {} };
      const result = mapEntityToContact(sparse_entity);
      expect(result.first_name).toBe('');
      expect(result.last_name).toBe('');
      expect(result.company).toBeNull();
      expect(result.job_title).toBeNull();
      expect(result.tags).toEqual([]);
      expect(result.emails).toEqual([]);
    });

    it('handles null properties', () => {
      const result = mapEntityToContact({ id: 'x', properties: null });
      expect(result.id).toBe('x');
      expect(result.first_name).toBe('');
    });

    it('handles plain string emails (legacy format)', () => {
      const legacy = { id: 'e1', properties: { emails: ['test@test.com'] } };
      const result = mapEntityToContact(legacy);
      expect(result.emails).toEqual(['test@test.com']);
    });

    it('handles plain string phones (legacy format)', () => {
      const legacy = { id: 'e1', properties: { phones: ['+1234'] } };
      const result = mapEntityToContact(legacy, { phones: true });
      expect(result.phones).toEqual(['+1234']);
    });
  });
});
