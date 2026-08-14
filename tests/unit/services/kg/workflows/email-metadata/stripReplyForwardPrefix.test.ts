// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { stripReplyForwardPrefix } from '../../../../../../src/services/kg/workflows/email-metadata/stripReplyForwardPrefix';

describe('stripReplyForwardPrefix', () => {
  it('leaves a clean subject untouched', () => {
    expect(stripReplyForwardPrefix('Project Falcon')).toEqual({
      stripped: 'Project Falcon',
      didStrip: false,
    });
  });

  it.each([
    ['Re: Project Falcon', 're'],
    ['Fwd: Project Falcon', 'fwd'],
    ['FW: Project Falcon', 'fw'],
    ['Rv: Project Falcon', 'rv'],
    ['Tr: Project Falcon', 'tr'],
    ['Aw: Project Falcon', 'aw'],
    ['Sv: Project Falcon', 'sv'],
    ['Antw: Project Falcon', 'antw'],
  ])('strips a single %s prefix (%s)', (subject) => {
    const result = stripReplyForwardPrefix(subject);
    expect(result.stripped).toBe('Project Falcon');
    expect(result.didStrip).toBe(true);
  });

  it('strips chained prefixes iteratively', () => {
    const result = stripReplyForwardPrefix('Re: Fwd: Re: Project Falcon');
    expect(result.stripped).toBe('Project Falcon');
    expect(result.didStrip).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(stripReplyForwardPrefix('RE: Hi').stripped).toBe('Hi');
    expect(stripReplyForwardPrefix('rE: Hi').stripped).toBe('Hi');
  });

  it('tolerates a numeric counter like "Re[2]:"', () => {
    expect(stripReplyForwardPrefix('Re[2]: Project Falcon').stripped).toBe(
      'Project Falcon'
    );
  });

  it('does not strip a tag that merely starts with "re"', () => {
    const result = stripReplyForwardPrefix('Revenue planning');
    expect(result.stripped).toBe('Revenue planning');
    expect(result.didStrip).toBe(false);
  });

  it('handles empty string', () => {
    expect(stripReplyForwardPrefix('')).toEqual({
      stripped: '',
      didStrip: false,
    });
  });
});
