// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact email service: validates + normalizes email input, enforces the
 * single-primary invariant, and applies soft-delete, returning ServiceResult
 * envelopes. Persistence is delegated to the injected EmailRepository.
 */
import { ServiceResultBuilder, type ServiceResult } from './serviceResult';
import { EmailRepository, type EmailRow } from './emailRepository';

export class ContactEmailService {
  private readonly repo: EmailRepository;

  constructor(repo: EmailRepository) {
    this.repo = repo;
  }

  addEmail(
    contactId: string,
    address: string,
    options: { isPrimary?: boolean } = {}
  ): ServiceResult<EmailRow> {
    if (!contactId) {
      return ServiceResultBuilder.error('contactId is required');
    }

    const normalized = (address ?? '').trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) {
      return ServiceResultBuilder.error('invalid email address');
    }

    const current = this.currentRows(contactId);
    if (current.some((r) => r.address === normalized)) {
      return ServiceResultBuilder.error('email already exists for contact');
    }

    const isPrimary = options.isPrimary ?? false;
    if (isPrimary) {
      for (const r of current) {
        if (r.is_primary) this.repo.update(r.id, { is_primary: false });
      }
    }

    const row = this.repo.insert({
      contact_id: contactId,
      address: normalized,
      is_primary: isPrimary,
    });
    return ServiceResultBuilder.success(row);
  }

  listCurrentEmails(contactId: string): ServiceResult<EmailRow[]> {
    const rows = this.currentRows(contactId);
    rows.sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return a.address.localeCompare(b.address);
    });
    return ServiceResultBuilder.success(rows);
  }

  removeEmail(id: string, deletedAt: string): ServiceResult<{ id: string }> {
    const row = this.repo.findById(id);
    if (!row || !row.is_current || row.deleted_at) {
      return ServiceResultBuilder.error('email not found');
    }
    this.repo.update(id, { is_current: false, deleted_at: deletedAt });
    return ServiceResultBuilder.success({ id });
  }

  private currentRows(contactId: string): EmailRow[] {
    return this.repo
      .findByContact(contactId)
      .filter((r) => r.is_current && !r.deleted_at);
  }
}
