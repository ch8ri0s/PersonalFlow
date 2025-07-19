import { logger } from '../../utils/logger';
import { DatabaseService } from '../../types/services';
import { ServiceResult } from '../../types/services';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { sanitizeContactForLog } from '../../utils/piiSanitizer';

/**
 * ContactTagService - Manages contact tags and categorization
 */
export class ContactTagService extends DatabaseTransactionMixin {
  constructor(db: DatabaseService) {
    super(db);
  }

  /**
   * Add a tag to a contact
   */
  async addTag(contactId: string, tag: string): Promise<ServiceResult<boolean>> {
    try {
      // Validate tag
      const trimmedTag = tag.trim();
      if (!trimmedTag || trimmedTag.length === 0) {
        return {
          success: false,
          error: 'Tag cannot be empty',
          code: 400
        };
      }

      if (trimmedTag.length > 50) {
        return {
          success: false,
          error: 'Tag too long (max 50 characters)',
          code: 400
        };
      }

      // Get current tags
      const currentTagsResult = await this.getContactTags(contactId);
      const currentTags = currentTagsResult || [];

      // Check if tag already exists
      if (currentTags.includes(trimmedTag)) {
        return {
          success: true,
          data: false // Not added because already exists
        };
      }

      // Add tag
      currentTags.push(trimmedTag);
      await this.updateTags(contactId, currentTags);

      logger.info('Tag added to contact', {
        contactId: sanitizeContactForLog({ id: contactId }),
        tag: trimmedTag
      });

      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to add tag', { 
        error,
        contactId: sanitizeContactForLog({ id: contactId }),
        tag 
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to add tag'
      };
    }
  }

  /**
   * Remove a tag from a contact
   */
  async removeTag(contactId: string, tag: string): Promise<ServiceResult<boolean>> {
    try {
      // Get current tags
      const currentTagsResult = await this.getContactTags(contactId);
      const currentTags = currentTagsResult || [];

      // Filter out the tag
      const updatedTags = currentTags.filter(t => t !== tag);

      if (updatedTags.length === currentTags.length) {
        return {
          success: true,
          data: false // Not removed because didn't exist
        };
      }

      // Update tags
      await this.updateTags(contactId, updatedTags);

      logger.info('Tag removed from contact', {
        contactId: sanitizeContactForLog({ id: contactId }),
        tag
      });

      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to remove tag', { 
        error,
        contactId: sanitizeContactForLog({ id: contactId }),
        tag 
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to remove tag'
      };
    }
  }

  /**
   * Get all tags for a contact
   */
  async getContactTags(contactId: string): Promise<string[]> {
    try {
      const result = await this.db.dbGet(
        'SELECT tags FROM contact_tags WHERE contact_id = ?',
        [contactId]
      );

      if (!result || !result.tags) {
        return [];
      }

      // Parse JSON tags array
      try {
        const tags = JSON.parse(result.tags);
        return Array.isArray(tags) ? tags : [];
      } catch {
        return [];
      }
    } catch (error) {
      logger.error('Failed to get contact tags', { 
        error,
        contactId: sanitizeContactForLog({ id: contactId })
      });
      return [];
    }
  }

  /**
   * Update all tags for a contact
   */
  async updateTags(contactId: string, tags: string[]): Promise<ServiceResult<boolean>> {
    try {
      // Validate tags
      const validatedTags: string[] = [];
      for (const tag of tags) {
        const trimmed = tag.trim();
        if (trimmed.length > 0 && trimmed.length <= 50) {
          validatedTags.push(trimmed);
        }
      }

      // Remove duplicates
      const uniqueTags = [...new Set(validatedTags)];

      const tagsJson = JSON.stringify(uniqueTags);
      const now = new Date().toISOString();

      // Upsert tags
      await this.db.dbRun(
        `INSERT OR REPLACE INTO contact_tags (contact_id, tags, updated_at) 
         VALUES (?, ?, ?)`,
        [contactId, tagsJson, now]
      );

      logger.info('Contact tags updated', {
        contactId: sanitizeContactForLog({ id: contactId }),
        tagCount: uniqueTags.length
      });

      return { success: true, data: true };
    } catch (error) {
      logger.error('Failed to update contact tags', { 
        error,
        contactId: sanitizeContactForLog({ id: contactId })
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update tags'
      };
    }
  }

  /**
   * Get all unique tags in the system
   */
  async getAllTags(): Promise<string[]> {
    try {
      const results = await this.db.dbAll('SELECT tags FROM contact_tags');
      const allTags = new Set<string>();

      for (const result of results) {
        if (result.tags) {
          try {
            const tags = JSON.parse(result.tags);
            if (Array.isArray(tags)) {
              tags.forEach(tag => allTags.add(tag));
            }
          } catch {
            // Skip invalid JSON
          }
        }
      }

      return Array.from(allTags).sort();
    } catch (error) {
      logger.error('Failed to get all tags', { error });
      return [];
    }
  }

  /**
   * Get contacts by tag
   */
  async getContactsByTag(tag: string): Promise<string[]> {
    try {
      const results = await this.db.dbAll('SELECT contact_id, tags FROM contact_tags');
      const contactIds: string[] = [];

      for (const result of results) {
        if (result.tags) {
          try {
            const tags = JSON.parse(result.tags);
            if (Array.isArray(tags) && tags.includes(tag)) {
              contactIds.push(result.contact_id);
            }
          } catch {
            // Skip invalid JSON
          }
        }
      }

      return contactIds;
    } catch (error) {
      logger.error('Failed to get contacts by tag', { error, tag });
      return [];
    }
  }

  /**
   * Rename a tag across all contacts
   */
  async renameTag(oldTag: string, newTag: string): Promise<ServiceResult<number>> {
    try {
      const newTagTrimmed = newTag.trim();
      if (!newTagTrimmed || newTagTrimmed.length === 0) {
        return {
          success: false,
          error: 'New tag cannot be empty',
          code: 400
        };
      }

      if (newTagTrimmed.length > 50) {
        return {
          success: false,
          error: 'Tag too long (max 50 characters)',
          code: 400
        };
      }

      // Get all contacts with the old tag
      const contactIds = await this.getContactsByTag(oldTag);
      let updatedCount = 0;

      await this.db.beginTransaction();

      try {
        for (const contactId of contactIds) {
          const tags = await this.getContactTags(contactId);
          const updatedTags = tags.map(t => t === oldTag ? newTagTrimmed : t);
          
          // Remove duplicates that might occur
          const uniqueTags = [...new Set(updatedTags)];
          
          await this.updateTags(contactId, uniqueTags);
          updatedCount++;
        }

        await this.db.commitTransaction();

        logger.info('Tag renamed across contacts', {
          oldTag,
          newTag: newTagTrimmed,
          affectedContacts: updatedCount
        });

        return { success: true, data: updatedCount };
      } catch (error) {
        await this.db.rollbackTransaction();
        throw error;
      }
    } catch (error) {
      logger.error('Failed to rename tag', { error, oldTag, newTag });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to rename tag'
      };
    }
  }

  /**
   * Delete a tag from all contacts
   */
  async deleteTag(tag: string): Promise<ServiceResult<number>> {
    try {
      // Get all contacts with this tag
      const contactIds = await this.getContactsByTag(tag);
      let updatedCount = 0;

      await this.db.beginTransaction();

      try {
        for (const contactId of contactIds) {
          const result = await this.removeTag(contactId, tag);
          if (result.success && result.data) {
            updatedCount++;
          }
        }

        await this.db.commitTransaction();

        logger.info('Tag deleted from all contacts', {
          tag,
          affectedContacts: updatedCount
        });

        return { success: true, data: updatedCount };
      } catch (error) {
        await this.db.rollbackTransaction();
        throw error;
      }
    } catch (error) {
      logger.error('Failed to delete tag', { error, tag });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete tag'
      };
    }
  }
}