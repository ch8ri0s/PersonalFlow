// SPDX-License-Identifier: EUPL-1.2
/**
 * Reminder entity and reminder service type definitions.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

// Reminder interface - represents a reminder entity
export interface Reminder {
  id: string;
  contact_id: string;
  remind_at: number; // Unix timestamp
  note?: string;
  completed: boolean;
  created_at: number;
  updated_at: number;
}

// Reminder service types
export interface ReminderService extends BaseService {
  create(data: {
    contact_id: string;
    remind_at: number;
    note?: string;
  }): Promise<ServiceResult<Reminder>>;
  update(
    id: string,
    data: {
      remind_at?: number;
      note?: string;
      completed?: boolean;
    }
  ): Promise<ServiceResult<Reminder>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getById(id: string): Promise<ServiceResult<Reminder | null>>;
  getAll(filters?: { completed?: boolean }): Promise<ServiceResult<Reminder[]>>;
  getUpcoming(limit?: number): Promise<ServiceResult<Reminder[]>>;
  getByContactId(contactId: string): Promise<ServiceResult<Reminder[]>>;
  save(reminderData: Partial<Reminder>): Promise<ServiceResult<Reminder>>;
}
