// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { EmailNormalizer } from './Email';

describe('EmailNormalizer.isSameInbox', () => {
  const n = new EmailNormalizer();

  it('treats gmail dots, +alias and googlemail as the same inbox', () => {
    expect(
      n.isSameInbox('John.Smith+news@gmail.com', 'johnsmith@googlemail.com')
    ).toBe(true);
  });

  it('ignores dots for gmail', () => {
    expect(n.isSameInbox('a.b.c@gmail.com', 'abc@gmail.com')).toBe(true);
  });

  it('keeps dots significant for non-gmail domains', () => {
    expect(n.isSameInbox('a.b@outlook.com', 'ab@outlook.com')).toBe(false);
  });

  it('strips +alias for any domain', () => {
    expect(n.isSameInbox('x+tag@company.com', 'x@company.com')).toBe(true);
  });

  it('is case- and whitespace-insensitive', () => {
    expect(n.isSameInbox('  X@Gmail.COM ', 'x@gmail.com')).toBe(true);
  });

  it('returns false for different mailboxes', () => {
    expect(n.isSameInbox('x@a.com', 'x@b.com')).toBe(false);
    expect(n.isSameInbox('alice@gmail.com', 'bob@gmail.com')).toBe(false);
  });

  it('returns false when either input is not an email', () => {
    expect(n.isSameInbox('notanemail', 'notanemail')).toBe(false);
    expect(n.isSameInbox('', 'x@a.com')).toBe(false);
    expect(n.isSameInbox('@a.com', 'x@a.com')).toBe(false);
  });

  it('does not break existing normalize behaviour (regression)', () => {
    expect(n.normalize('John+Work@GMAIL.COM')).toBe('john@gmail.com');
  });
});
