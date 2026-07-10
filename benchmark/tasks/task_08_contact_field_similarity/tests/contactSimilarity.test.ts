// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import {
  calculateNameSimilarity,
  calculateContactSimilarity,
} from './contactSimilarity';

const contact = (o: Partial<Record<string, string>> = {}) => ({
  email: '',
  phone: '',
  firstName: '',
  lastName: '',
  company: '',
  ...o,
});

describe('calculateNameSimilarity', () => {
  it('scores identical names as 1', () => {
    expect(calculateNameSimilarity('john', 'john')).toBe(1);
  });
  it('scores two empty names as 1 and one-empty as 0', () => {
    expect(calculateNameSimilarity('', '')).toBe(1);
    expect(calculateNameSimilarity('john', '')).toBe(0);
  });
  it('stays within [0,1]', () => {
    const s = calculateNameSimilarity('catherine', 'kathryn');
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(1);
  });
  it('rewards shared tokens regardless of order', () => {
    expect(calculateNameSimilarity('john smith', 'smith john')).toBeGreaterThan(
      calculateNameSimilarity('john smith', 'alan brown')
    );
  });
});

describe('calculateContactSimilarity', () => {
  it('scores identical contacts as 1', () => {
    const c = contact({
      email: 'a@y.com',
      phone: '123',
      firstName: 'Ann',
      lastName: 'Lee',
      company: 'Acme',
    });
    expect(calculateContactSimilarity(c, { ...c }).overall).toBe(1);
  });

  it('treats an exact shared email alone as full confidence', () => {
    const a = contact({ email: 'x@y.com' });
    const b = contact({ email: 'x@y.com' });
    expect(calculateContactSimilarity(a, b).overall).toBe(1);
  });

  it('applies the email-exact + surname floor (0.95)', () => {
    const a = contact({
      email: 'x@y.com',
      firstName: 'Robert',
      lastName: 'Smith',
    });
    const b = contact({
      email: 'x@y.com',
      firstName: 'Bob',
      lastName: 'Smith',
    });
    expect(calculateContactSimilarity(a, b).overall).toBeCloseTo(0.95, 5);
  });

  it('applies the same-name / different-email floor (0.87)', () => {
    const a = contact({ email: 'a@y.com', firstName: 'Ann', lastName: 'Lee' });
    const b = contact({ email: 'b@z.com', firstName: 'Ann', lastName: 'Lee' });
    expect(calculateContactSimilarity(a, b).overall).toBeCloseTo(0.87, 5);
  });

  it('only weights fields present in both contacts', () => {
    // Same email, no other fields present -> weight comes only from email.
    const r = calculateContactSimilarity(
      contact({ email: 'x@y.com' }),
      contact({ email: 'x@y.com' })
    );
    expect(r.fieldScores.email).toBe(1);
    expect(r.overall).toBe(1);
  });

  it('scores clearly different contacts low', () => {
    const a = contact({
      email: 'a@a.com',
      phone: '111',
      firstName: 'Ann',
      lastName: 'Lee',
      company: 'Acme',
    });
    const b = contact({
      email: 'b@b.com',
      phone: '222',
      firstName: 'Bob',
      lastName: 'Xu',
      company: 'Zeta',
    });
    expect(calculateContactSimilarity(a, b).overall).toBeLessThan(0.5);
  });
});
