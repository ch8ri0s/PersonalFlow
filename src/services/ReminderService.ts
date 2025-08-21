/**
 * ReminderService - Handles reminder CRUD operations
 */
import { DatabaseService as DatabaseServiceType, ServiceResult, Reminder } from '../types/services';

// Re-export for backwards compatibility
export type { Reminder };
import { DatabaseTransactionMixin } from './DatabaseTransactionMixin';
import { v4 as uuidv4 } from 'uuid';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { logger } from '../utils/logger';

export interface ReminderCreateData {
  contact_id: string;
  remind_at: number;
  note?: string;
}

export interface ReminderUpdateData {
  remind_at?: number;
  note?: string;
  completed?: boolean;
}

export class ReminderService extends DatabaseTransactionMixin {

  constructor(db: DatabaseServiceType) {
    super(db);
  }

  async initialize(): Promise<ServiceResult<void>> {
    try {
      // ReminderService doesn't need special initialization beyond database connection
      // The database tables should already be created via migrations
      logger.info('ReminderService initialized successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to initialize ReminderService', { error });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async shutdown(): Promise<ServiceResult<void>> {
    try {
      // ReminderService doesn't maintain any persistent connections to shut down
      logger.info('ReminderService shutdown successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to shutdown ReminderService', { error });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async create(data: ReminderCreateData): Promise<ServiceResult<Reminder>> {
    try {
      const id = uuidv4();
      const now = Date.now();
      
      const reminder: Reminder = {
        id,
        contact_id: data.contact_id,
        remind_at: data.remind_at,
        note: data.note || undefined,
        completed: false,
        created_at: now,
        updated_at: now
      };

      const query = `
        INSERT INTO reminders (id, contact_id, remind_at, note, completed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `;

      await this.db.dbRun(query, [
        reminder.id,
        reminder.contact_id,
        reminder.remind_at,
        reminder.note,
        reminder.completed ? 1 : 0,
        reminder.created_at,
        reminder.updated_at
      ]);

      logger.info('Reminder created successfully', { reminderId: id });
      return ServiceResultBuilder.success(reminder);
    } catch (error) {
      logger.error('Failed to create reminder', { error });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async update(id: string, data: ReminderUpdateData): Promise<ServiceResult<Reminder>> {
    try {
      const existingResult = await this.getById(id);
      if (!existingResult.success || !existingResult.data) {
        return ServiceResultBuilder.error('Reminder not found');
      }

      const existing = existingResult.data;
      const updateFields: string[] = [];
      const updateValues: any[] = [];

      if (data.remind_at !== undefined) {
        updateFields.push('remind_at = ?');
        updateValues.push(data.remind_at);
      }
      if (data.note !== undefined) {
        updateFields.push('note = ?');
        updateValues.push(data.note);
      }
      if (data.completed !== undefined) {
        updateFields.push('completed = ?');
        updateValues.push(data.completed ? 1 : 0);
      }

      if (updateFields.length === 0) {
        return ServiceResultBuilder.success(existing);
      }

      updateFields.push('updated_at = ?');
      updateValues.push(Date.now());
      updateValues.push(id);

      const query = `UPDATE reminders SET ${updateFields.join(', ')} WHERE id = ?`;
      await this.db.dbRun(query, updateValues);

      const updatedResult = await this.getById(id);
      if (!updatedResult.success || !updatedResult.data) {
        return ServiceResultBuilder.error('Failed to retrieve updated reminder');
      }

      logger.info('Reminder updated successfully', { reminderId: id });
      return ServiceResultBuilder.success(updatedResult.data);
    } catch (error) {
      logger.error('Failed to update reminder', { error, reminderId: id });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async delete(id: string): Promise<ServiceResult<boolean>> {
    try {
      const query = 'DELETE FROM reminders WHERE id = ?';
      const result = await this.db.dbRun(query, [id]);
      
      const success = result.changes > 0;
      if (success) {
        logger.info('Reminder deleted successfully', { reminderId: id });
      } else {
        logger.warn('No reminder found to delete', { reminderId: id });
      }

      return ServiceResultBuilder.success(success);
    } catch (error) {
      logger.error('Failed to delete reminder', { error, reminderId: id });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async getById(id: string): Promise<ServiceResult<Reminder | null>> {
    try {
      const query = 'SELECT * FROM reminders WHERE id = ?';
      const row = await this.db.dbGet(query, [id]);
      
      if (!row) {
        return ServiceResultBuilder.success(null);
      }
      
      const reminder = this.mapRowToReminder(row);
      return ServiceResultBuilder.success(reminder);
    } catch (error) {
      logger.error('Failed to get reminder by ID', { error, reminderId: id });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async getAll(filters?: { completed?: boolean }): Promise<ServiceResult<Reminder[]>> {
    try {
      let query = 'SELECT * FROM reminders';
      const params: any[] = [];

      if (filters?.completed !== undefined) {
        query += ' WHERE completed = ?';
        params.push(filters.completed ? 1 : 0);
      }

      query += ' ORDER BY remind_at ASC';

      const rows = await this.db.dbAll(query, params);
      const reminders = rows.map(row => this.mapRowToReminder(row));
      return ServiceResultBuilder.success(reminders);
    } catch (error) {
      logger.error('Failed to get all reminders', { error });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async getUpcoming(limit: number = 10): Promise<ServiceResult<Reminder[]>> {
    try {
      const now = Date.now();
      const query = `
        SELECT * FROM reminders 
        WHERE completed = 0 AND remind_at >= ? 
        ORDER BY remind_at ASC 
        LIMIT ?
      `;
      
      const rows = await this.db.dbAll(query, [now, limit]);
      const reminders = rows.map(row => this.mapRowToReminder(row));
      return ServiceResultBuilder.success(reminders);
    } catch (error) {
      logger.error('Failed to get upcoming reminders', { error });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async getByContactId(contactId: string): Promise<ServiceResult<Reminder[]>> {
    try {
      const query = `
        SELECT * FROM reminders 
        WHERE contact_id = ? 
        ORDER BY remind_at ASC
      `;
      
      const rows = await this.db.dbAll(query, [contactId]);
      const reminders = rows.map(row => this.mapRowToReminder(row));
      return ServiceResultBuilder.success(reminders);
    } catch (error) {
      logger.error('Failed to get reminders by contact ID', { error, contactId });
      return ServiceResultBuilder.fromError(error);
    }
  }

  async save(reminderData: Partial<Reminder>): Promise<ServiceResult<Reminder>> {
    if (reminderData.id) {
      // Update existing reminder
      const { id, ...updateData } = reminderData;
      return this.update(id, updateData);
    } else {
      // Create new reminder
      if (!reminderData.contact_id || !reminderData.remind_at) {
        return ServiceResultBuilder.error('Missing required fields: contact_id and remind_at');
      }
      
      return this.create({
        contact_id: reminderData.contact_id,
        remind_at: reminderData.remind_at,
        note: reminderData.note
      });
    }
  }

  private mapRowToReminder(row: any): Reminder {
    return {
      id: row.id,
      contact_id: row.contact_id,
      remind_at: row.remind_at,
      note: row.note,
      completed: Boolean(row.completed),
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
} 