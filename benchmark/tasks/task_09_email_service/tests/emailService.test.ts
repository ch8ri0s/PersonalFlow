// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect, beforeEach } from 'vitest';
import { EmailRepository } from './emailRepository';
import { ContactEmailService } from './emailService';

describe('ContactEmailService', () => {
  let repo: EmailRepository;
  let svc: ContactEmailService;
  beforeEach(() => {
    repo = new EmailRepository();
    svc = new ContactEmailService(repo);
  });

  it('normalizes and stores a new email', () => {
    const r = svc.addEmail('c1', '  ANN@X.com ');
    expect(r.success).toBe(true);
    expect(r.data?.address).toBe('ann@x.com');
    expect(r.data?.is_current).toBe(true);
    expect(r.data?.is_primary).toBe(false);
    expect(r.data?.contact_id).toBe('c1');
  });

  it('rejects invalid input via an error ServiceResult', () => {
    expect(svc.addEmail('c1', 'notanemail').success).toBe(false);
    expect(svc.addEmail('c1', '   ').success).toBe(false);
    const missing = svc.addEmail('', 'a@b.com');
    expect(missing.success).toBe(false);
    expect(typeof missing.error).toBe('string');
  });

  it('rejects a duplicate current address for the same contact', () => {
    expect(svc.addEmail('c1', 'a@x.com').success).toBe(true);
    expect(svc.addEmail('c1', 'A@X.com').success).toBe(false);
  });

  it('keeps at most one primary, demoting the previous one', () => {
    svc.addEmail('c1', 'a@x.com', { isPrimary: true });
    svc.addEmail('c1', 'b@x.com', { isPrimary: true });
    const list = svc.listCurrentEmails('c1').data!;
    const primaries = list.filter((r) => r.is_primary);
    expect(primaries).toHaveLength(1);
    expect(primaries[0].address).toBe('b@x.com');
  });

  it('lists current emails primary-first then alphabetically', () => {
    svc.addEmail('c1', 'z@x.com');
    svc.addEmail('c1', 'a@x.com', { isPrimary: true });
    svc.addEmail('c1', 'm@x.com');
    const list = svc.listCurrentEmails('c1').data!;
    expect(list.map((r) => r.address)).toEqual([
      'a@x.com',
      'm@x.com',
      'z@x.com',
    ]);
  });

  it('soft-deletes and hides an email, keeping the row in the repo', () => {
    const added = svc.addEmail('c1', 'a@x.com').data!;
    const del = svc.removeEmail(added.id, '2026-01-01T00:00:00Z');
    expect(del.success).toBe(true);
    expect(svc.listCurrentEmails('c1').data).toHaveLength(0);
    const stored = repo.findById(added.id)!;
    expect(stored.is_current).toBe(false);
    expect(stored.deleted_at).toBe('2026-01-01T00:00:00Z');
  });

  it('errors when removing an unknown or already-removed email', () => {
    expect(svc.removeEmail('nope', '2026-01-01T00:00:00Z').success).toBe(false);
    const a = svc.addEmail('c1', 'a@x.com').data!;
    svc.removeEmail(a.id, '2026-01-01T00:00:00Z');
    expect(svc.removeEmail(a.id, '2026-01-02T00:00:00Z').success).toBe(false);
  });
});
