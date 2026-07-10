// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { PhoneNormalizer } from './Phone';

describe('PhoneNormalizer — Liechtenstein (+423)', () => {
  const n = new PhoneNormalizer();

  it('extracts the 3-digit Liechtenstein country code', () => {
    expect(n.extractCountryCode('+423 660 12 34')).toBe('+423');
  });

  it('parses +423 into country code and national number', () => {
    const p = n.parse('+423 660 12 34');
    expect(p.countryCode).toBe('+423');
    expect(p.nationalNumber).toBe('6601234');
  });

  it('normalizes the 00423 international prefix form', () => {
    expect(n.normalize('00423 660 12 34')).toBe('+4236601234');
  });

  it('treats +423 and 00423 forms as equal', () => {
    expect(n.areEqual('+423 660 12 34', '00423 660 12 34')).toBe(true);
  });

  it('does NOT confuse Liechtenstein with Austria (+43)', () => {
    expect(n.extractCountryCode('+43 660 123 456')).toBe('+43');
    expect(n.parse('+43 660 123 456').countryCode).toBe('+43');
  });

  it('keeps existing Swiss behaviour intact (regression)', () => {
    expect(n.normalize('079 123 45 67')).toBe('+41791234567');
    expect(n.extractCountryCode('+41 79 123 45 67')).toBe('+41');
  });
});
