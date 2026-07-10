// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory email repository — a stand-in for the SQLite-backed repository, with
 * the same snake_case row shape and soft-delete columns (is_current /
 * deleted_at). Returns copies so callers must go through its methods to mutate.
 * READ-ONLY context — do not edit.
 */
export interface EmailRow {
  id: string;
  contact_id: string;
  address: string;
  is_primary: boolean;
  is_current: boolean;
  deleted_at: string | null;
}

export class EmailRepository {
  private rows: EmailRow[] = [];
  private seq = 0;

  /** Insert a new current, non-deleted email row; returns the stored row. */
  insert(input: {
    contact_id: string;
    address: string;
    is_primary: boolean;
  }): EmailRow {
    const row: EmailRow = {
      id: `e${++this.seq}`,
      contact_id: input.contact_id,
      address: input.address,
      is_primary: input.is_primary,
      is_current: true,
      deleted_at: null,
    };
    this.rows.push(row);
    return { ...row };
  }

  /** All rows for a contact, INCLUDING soft-deleted ones (copies). */
  findByContact(contactId: string): EmailRow[] {
    return this.rows
      .filter((r) => r.contact_id === contactId)
      .map((r) => ({ ...r }));
  }

  findById(id: string): EmailRow | undefined {
    const r = this.rows.find((row) => row.id === id);
    return r ? { ...r } : undefined;
  }

  /** Patch a row in place; returns number of rows changed (0 or 1). */
  update(id: string, patch: Partial<EmailRow>): number {
    const r = this.rows.find((row) => row.id === id);
    if (!r) return 0;
    Object.assign(r, patch);
    return 1;
  }
}
