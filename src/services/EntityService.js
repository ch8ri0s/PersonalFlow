import DatabaseService from './DatabaseService.js';
import { v4 as uuidv4 } from 'uuid';
import { ValidationError } from '../utils/errors.js';

class EntityService {
  constructor() {
    this.db = DatabaseService;
  }

  // Person Methods

  async createPerson(data) {
    this.validatePersonData(data);
    const id = uuidv4();
    const person = { id, ...data };
    
    await this.db.createEntity('people', person);

    if (data.companies) {
      for (const company of data.companies) {
        await this.db.createRelationship('people_companies', {
          person_id: id,
          company_id: company.id,
          role: company.role,
          is_primary: company.is_primary || false
        });
      }
    }

    if (data.tags) {
      await this.addTags('person', id, data.tags);
    }

    return this.getPerson(id);
  }

  async updatePerson(id, data) {
    this.validatePersonData(data, true);
    
    // Update basic person data
    await this.db.updateEntity('people', id, data);

    // Update company relationships if provided
    if (data.companies) {
      await this.cleanupRelationships('people_companies', 'person_id', id);
      for (const company of data.companies) {
        await this.db.createRelationship('people_companies', {
          person_id: id,
          company_id: company.id,
          role: company.role,
          is_primary: company.is_primary || false
        });
      }
    }

    // Update tags if provided
    if (data.tags) {
      await this.updateTags('person', id, data.tags);
    }

    return this.getPerson(id);
  }

  async getPerson(id) {
    return this.db.getPersonWithRelations(id);
  }

  async deletePerson(id) {
    return this.db.deleteEntity('people', id);
  }

  // Company Methods

  async createCompany(data) {
    this.validateCompanyData(data);
    const id = uuidv4();
    const company = { id, ...data };
    
    await this.db.createEntity('companies', company);

    if (data.tags) {
      await this.addTags('company', id, data.tags);
    }

    return this.getCompany(id);
  }

  async updateCompany(id, data) {
    this.validateCompanyData(data, true);
    await this.db.updateEntity('companies', id, data);

    if (data.tags) {
      await this.updateTags('company', id, data.tags);
    }

    return this.getCompany(id);
  }

  async getCompany(id) {
    return this.db.getCompanyWithRelations(id);
  }

  async deleteCompany(id) {
    return this.db.deleteEntity('companies', id);
  }

  // Deal Methods

  async createDeal(data) {
    this.validateDealData(data);
    const id = uuidv4();
    const deal = { id, ...data };
    
    await this.db.createEntity('deals', deal);

    if (data.participants) {
      for (const participant of data.participants) {
        await this.db.createRelationship('deal_participants', {
          deal_id: id,
          entity_type: participant.type,
          entity_id: participant.id,
          role: participant.role
        });
      }
    }

    return this.getDeal(id);
  }

  async updateDeal(id, data) {
    this.validateDealData(data, true);
    await this.db.updateEntity('deals', id, data);

    if (data.participants) {
      await this.cleanupRelationships('deal_participants', 'deal_id', id);
      for (const participant of data.participants) {
        await this.db.createRelationship('deal_participants', {
          deal_id: id,
          entity_type: participant.type,
          entity_id: participant.id,
          role: participant.role
        });
      }
    }

    return this.getDeal(id);
  }

  async getDeal(id) {
    return this.db.getDealWithParticipants(id);
  }

  async deleteDeal(id) {
    return this.db.deleteEntity('deals', id);
  }

  // Activity Methods

  /**
   * Create an activity with enhanced metadata
   * @param {Object} data - Activity data
   * @param {string} data.type - Activity type (e.g., 'note', 'email', 'meeting', 'call')
   * @param {string} data.entity_type - Type of entity this activity is related to
   * @param {string} data.entity_id - ID of the related entity
   * @param {string} data.title - Activity title
   * @param {string} [data.description] - Activity description
   * @param {Object} [data.metadata] - Additional metadata
   * @param {Object} [data.actor] - Actor who performed the activity
   * @param {string} [data.actor.id] - Actor's ID
   * @param {string} [data.actor.type] - Actor type ('user', 'system', 'ai')
   * @param {string} [data.actor.name] - Actor's name
   * @param {Object} [data.channel] - Communication channel details
   * @param {string} [data.channel.type] - Channel type ('email', 'meeting', 'call', 'note', 'ai')
   * @param {Object} [data.channel.metadata] - Channel-specific metadata
   * @param {Object} [data.ai_summary] - AI-generated summary
   * @returns {Promise<Object>} Created activity
   */
  async createActivity(data) {
    this.validateActivityData(data);
    
    const id = uuidv4();
    const now = new Date().toISOString();
    
    // Construct enhanced metadata
    const metadata = {
      ...data.metadata,
      actor: data.actor && {
        id: data.actor.id,
        type: data.actor.type || 'user',
        name: data.actor.name
      },
      channel: data.channel && {
        type: data.channel.type,
        metadata: data.channel.metadata || {}
      },
      ai_summary: data.ai_summary
    };

    // Remove extra fields from base activity data
    const activity = {
      id,
      type: data.type,
      entity_type: data.entity_type,
      entity_id: data.entity_id,
      title: data.title,
      description: data.description,
      metadata: JSON.stringify(metadata), // SQLite requires JSON to be stringified
      created_at: now
    };
    
    await this.db.createEntity('activities', activity);
    return this.getActivity(id);
  }

  /**
   * Parse JSON safely, returning a default value if parsing fails
   * @param {string} json - JSON string to parse
   * @param {*} defaultValue - Default value to return if parsing fails
   * @returns {*} Parsed JSON or default value
   */
  safeParseJson(json, defaultValue = {}) {
    if (!json) return defaultValue;
    try {
      return JSON.parse(json);
    } catch (error) {
      return defaultValue;
    }
  }

  /**
   * Get an activity by ID
   * @param {string} id - Activity ID
   * @returns {Promise<Object>} Activity with parsed metadata
   */
  async getActivity(id) {
    const activity = await this.db.dbGet('SELECT * FROM activities WHERE id = ?', [id]);
    if (!activity) return null;

    return {
      ...activity,
      metadata: this.safeParseJson(activity.metadata)
    };
  }

  /**
   * Get activity timeline with enhanced metadata
   * @param {string} entityType - Entity type
   * @param {string} entityId - Entity ID
   * @param {Object} options - Query options
   * @returns {Promise<Array>} List of activities
   */
  async getActivityTimeline(entityType, entityId, options = {}) {
    const { 
      limit = 20, 
      offset = 0,
      types = null,
      channels = null
    } = options;

    let query = `
      SELECT a.*,
        json_object(
          'type', a.entity_type,
          'id', a.entity_id,
          'name', CASE 
            WHEN a.entity_type = 'person' THEN (
              SELECT first_name || ' ' || last_name FROM people WHERE id = a.entity_id
            )
            WHEN a.entity_type = 'company' THEN (
              SELECT name FROM companies WHERE id = a.entity_id
            )
          END
        ) as entity
      FROM activities a
      WHERE a.entity_type = ? AND a.entity_id = ?
    `;

    const params = [entityType, entityId];

    // Add type filter if specified
    if (types && types.length > 0) {
      query += ` AND a.type IN (${types.map(() => '?').join(',')})`;
      params.push(...types);
    }

    // Add channel filter if specified
    if (channels && channels.length > 0) {
      query += ` AND json_extract(a.metadata, '$.channel.type') IN (${channels.map(() => '?').join(',')})`;
      params.push(...channels);
    }

    query += ` ORDER BY a.created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const activities = await this.db.dbAll(query, params);

    // Parse metadata and entity JSON for each activity
    return activities.map(activity => ({
      ...activity,
      metadata: this.safeParseJson(activity.metadata),
      entity: this.safeParseJson(activity.entity, null)
    }));
  }

  /**
   * Get activity statistics for an entity
   * @param {string} entityType - Entity type
   * @param {string} entityId - Entity ID
   * @returns {Promise<Object>} Activity statistics
   */
  async getActivityStats(entityType, entityId) {
    const stats = await this.db.dbGet(`
      SELECT 
        COUNT(*) as total_activities,
        json_group_array(DISTINCT type) as activity_types,
        json_group_array(DISTINCT json_extract(metadata, '$.channel.type')) as channel_types,
        COUNT(CASE WHEN json_extract(metadata, '$.ai_summary') IS NOT NULL THEN 1 END) as ai_summaries_count
      FROM activities
      WHERE entity_type = ? AND entity_id = ?
    `, [entityType, entityId]);

    if (!stats) {
      return {
        total_activities: 0,
        activity_types: [],
        channel_types: [],
        ai_summaries_count: 0
      };
    }

    return {
      ...stats,
      activity_types: this.safeParseJson(stats.activity_types, []),
      channel_types: this.safeParseJson(stats.channel_types, []).filter(Boolean)
    };
  }

  // Tag Methods

  async addTags(entityType, entityId, tags) {
    for (const tagName of tags) {
      // Get or create tag
      let tagId = await this.db.get('SELECT id FROM tags WHERE name = ?', [tagName]);
      if (!tagId) {
        tagId = uuidv4();
        await this.db.createEntity('tags', { id: tagId, name: tagName });
      }

      // Create entity-tag relationship
      await this.db.createRelationship('entity_tags', {
        entity_type: entityType,
        entity_id: entityId,
        tag_id: tagId
      });
    }
  }

  async updateTags(entityType, entityId, tags) {
    await this.cleanupRelationships('entity_tags', ['entity_type', 'entity_id'], [entityType, entityId]);
    await this.addTags(entityType, entityId, tags);
  }

  // Relationship Methods

  /**
   * Clean up existing relationships for an entity
   * @param {string} table - The relationship table name
   * @param {string|string[]} keyField - The field(s) to match on
   * @param {string|string[]} keyValue - The value(s) to match
   */
  async cleanupRelationships(table, keyField, keyValue) {
    if (Array.isArray(keyField)) {
      // Handle multiple conditions
      const conditions = keyField.map((field, index) => `${field} = ?`).join(' AND ');
      await this.db.run(`DELETE FROM ${table} WHERE ${conditions}`, keyValue);
    } else {
      // Handle single condition
      await this.db.run(`DELETE FROM ${table} WHERE ${keyField} = ?`, [keyValue]);
    }
  }

  // Validation Methods

  validatePersonData(data, isUpdate = false) {
    const requiredFields = isUpdate ? [] : ['first_name', 'last_name'];
    const errors = [];

    for (const field of requiredFields) {
      if (!data[field]) {
        errors.push(`${field} is required`);
      }
    }

    if (data.email && !this.isValidEmail(data.email)) {
      errors.push('Invalid email format');
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  validateCompanyData(data, isUpdate = false) {
    const requiredFields = isUpdate ? [] : ['name'];
    const errors = [];

    for (const field of requiredFields) {
      if (!data[field]) {
        errors.push(`${field} is required`);
      }
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  validateDealData(data, isUpdate = false) {
    const requiredFields = isUpdate ? [] : ['name', 'value', 'status'];
    const errors = [];

    for (const field of requiredFields) {
      if (!data[field]) {
        errors.push(`${field} is required`);
      }
    }

    if (data.value && typeof data.value !== 'number') {
      errors.push('value must be a number');
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  validateActivityData(data) {
    const requiredFields = ['type', 'entity_type', 'entity_id', 'title'];
    const errors = [];

    for (const field of requiredFields) {
      if (!data[field]) {
        errors.push(`${field} is required`);
      }
    }

    // Validate actor if provided
    if (data.actor) {
      if (!data.actor.id) errors.push('actor.id is required when actor is provided');
      if (!data.actor.type) errors.push('actor.type is required when actor is provided');
      if (!['user', 'system', 'ai'].includes(data.actor.type)) {
        errors.push('actor.type must be one of: user, system, ai');
      }
    }

    // Validate channel if provided
    if (data.channel) {
      if (!data.channel.type) errors.push('channel.type is required when channel is provided');
      if (!['email', 'meeting', 'call', 'note', 'ai'].includes(data.channel.type)) {
        errors.push('channel.type must be one of: email, meeting, call, note, ai');
      }
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}

export default new EntityService(); 