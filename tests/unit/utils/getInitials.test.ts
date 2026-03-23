import { describe, it, expect } from 'vitest';
import { getInitials } from '../../../src/renderer/src/utils/getInitials';

describe('getInitials', () => {
  it('returns first and last initials for multi-word names', () => {
    expect(getInitials('John Doe')).toBe('JD');
    expect(getInitials('Alice Bob Charlie')).toBe('AC');
  });

  it('returns single initial for single-word names', () => {
    expect(getInitials('Alice')).toBe('A');
  });

  it('returns U for empty string', () => {
    expect(getInitials('')).toBe('U');
  });

  it('returns U for whitespace-only string', () => {
    expect(getInitials('   ')).toBe('U');
    expect(getInitials('\t\n')).toBe('U');
  });

  it('uppercases initials', () => {
    expect(getInitials('john doe')).toBe('JD');
    expect(getInitials('alice')).toBe('A');
  });

  it('handles extra whitespace between words', () => {
    expect(getInitials('  John   Doe  ')).toBe('JD');
  });
});
