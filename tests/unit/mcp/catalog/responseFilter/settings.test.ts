// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4 (D7): malformed stored settings resolve strict and are logged
 * once per host, column and raw value, with no value in the line.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  STRICTEST_FILTER_SETTINGS,
  createGrantSettingsResolver,
  lookupMatchingFor,
} from '../../../../../src/mcp/catalog/responseFilter';

describe('createGrantSettingsResolver', () => {
  it('passes a valid grant through without logging', () => {
    const report = vi.fn();
    const resolve = createGrantSettingsResolver(report);
    expect(
      resolve({
        host_id: 'cursor',
        redacted_fields: ['phone'],
        summaries_only: false,
      })
    ).toEqual({ redacted_fields: ['phone'], summaries_only: false });
    expect(report).not.toHaveBeenCalled();
  });

  it('malformed values: four default kinds, Summaries Only ON, one line per host and raw value', () => {
    const report = vi.fn();
    const resolve = createGrantSettingsResolver(report);
    const grant = {
      host_id: 'cursor',
      redacted_fields: 'x',
      summaries_only: 7,
    };
    expect(resolve(grant)).toEqual({
      redacted_fields: ['email', 'phone', 'notes', 'observations'],
      summaries_only: true,
    });
    resolve(grant);
    resolve({ ...grant });
    expect(report).toHaveBeenCalledTimes(2);
    expect(report.mock.calls.map(([line]) => line)).toEqual([
      'Agent host cursor: stored redacted_fields is malformed; the strict default applies',
      'Agent host cursor: stored summaries_only is malformed; the strict default applies',
    ]);
    // Another raw value or another host is a new line.
    resolve({ ...grant, summaries_only: 8 });
    resolve({ ...grant, host_id: 'goose' });
    expect(report).toHaveBeenCalledTimes(5);
    for (const [line] of report.mock.calls) {
      expect(line).not.toContain('7');
      expect(line).not.toContain('"x"');
    }
  });

  it('keys the log on the raw value the repository keeps: two raw values, two lines', () => {
    const report = vi.fn();
    const resolve = createGrantSettingsResolver(report);
    const grant = (raw: string) => ({
      host_id: 'cursor',
      redacted_fields: { malformed: raw },
      summaries_only: false,
    });
    resolve(grant('x'));
    resolve(grant('x'));
    expect(report).toHaveBeenCalledTimes(1);
    resolve(grant('{"oops"'));
    expect(report).toHaveBeenCalledTimes(2);
    for (const [line] of report.mock.calls) {
      expect(line).not.toContain('oops');
    }
  });

  it('a null grant (no snapshot) resolves to the strictest settings', () => {
    const resolve = createGrantSettingsResolver(vi.fn());
    expect(resolve(null)).toBe(STRICTEST_FILTER_SETTINGS);
  });

  it('a throwing logger never fails the resolution', () => {
    const resolve = createGrantSettingsResolver(() => {
      throw new Error('disk full');
    });
    expect(
      resolve({ host_id: 'cursor', redacted_fields: null, summaries_only: 0 })
        .redacted_fields
    ).toEqual(['email', 'phone', 'notes', 'observations']);
  });
});

describe('lookupMatchingFor (Story 90.6)', () => {
  it('matches only the kinds the response keeps', () => {
    expect(
      lookupMatchingFor({ redacted_fields: [], summaries_only: false })
    ).toEqual({ match_phones: true, match_emails: true });
    expect(
      lookupMatchingFor({ redacted_fields: ['phone'], summaries_only: false })
    ).toEqual({ match_phones: false, match_emails: true });
    expect(
      lookupMatchingFor({ redacted_fields: ['email'], summaries_only: false })
    ).toEqual({ match_phones: true, match_emails: false });
  });

  it('matches neither under Summaries Only or the strictest settings', () => {
    const none = { match_phones: false, match_emails: false };
    expect(
      lookupMatchingFor({ redacted_fields: [], summaries_only: true })
    ).toEqual(none);
    expect(lookupMatchingFor(STRICTEST_FILTER_SETTINGS)).toEqual(none);
  });
});
