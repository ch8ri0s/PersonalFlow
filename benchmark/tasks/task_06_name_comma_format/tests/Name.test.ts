// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { NameNormalizer } from './Name';

describe('NameNormalizer.parseFullName — comma format', () => {
  const n = new NameNormalizer();

  it('parses "Lastname, Firstname"', () => {
    expect(n.parseFullName('Garcia, Jose')).toEqual({
      firstName: 'jose',
      lastName: 'garcia',
      middleNames: [],
    });
  });

  it('parses comma format with middle names and a surname prefix', () => {
    expect(n.parseFullName('van der Berg, Jan Willem')).toEqual({
      firstName: 'jan',
      lastName: 'van der berg',
      middleNames: ['willem'],
    });
  });

  it('strips titles/accents inside comma format', () => {
    expect(n.parseFullName('García, Dr. José')).toEqual({
      firstName: 'jose',
      lastName: 'garcia',
      middleNames: [],
    });
  });

  it('keeps standard space-delimited parsing (regression)', () => {
    expect(n.parseFullName('Dr. José García')).toEqual({
      firstName: 'jose',
      lastName: 'garcia',
      middleNames: [],
    });
  });

  it('keeps standard two-token space parsing (regression)', () => {
    expect(n.parseFullName('John Smith')).toEqual({
      firstName: 'john',
      lastName: 'smith',
      middleNames: [],
    });
  });

  it('handles a single token', () => {
    expect(n.parseFullName('Cher')).toEqual({
      firstName: 'cher',
      lastName: '',
      middleNames: [],
    });
  });
});
