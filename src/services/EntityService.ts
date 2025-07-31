import { v4 as uuidv4 } from 'uuid';
import { ValidationError } from '../utils/errors';
import {
  PersonData,
  CompanyData,
  DealData,
  ActivityData,
  ActivityTimelineOptions,
  ActivityStats,
} from '../types/entity';

// Define the service interface locally
interface EntityServiceInterface {
  createPerson(data: PersonData): Promise<PersonData>;
  updatePerson(id: string, data: Partial<PersonData>): Promise<PersonData>;
  getPerson(id: string): Promise<PersonData>;
  deletePerson(id: string): Promise<boolean>;
  createCompany(data: CompanyData): Promise<CompanyData>;
  updateCompany(id: string, data: Partial<CompanyData>): Promise<CompanyData>;
  getCompany(id: string): Promise<CompanyData>;
  deleteCompany(id: string): Promise<boolean>;
  createDeal(data: DealData): Promise<DealData>;
  updateDeal(id: string, data: Partial<DealData>): Promise<DealData>;
  getDeal(id: string): Promise<DealData>;
  deleteDeal(id: string): Promise<boolean>;
  createActivity(data: ActivityData): Promise<ActivityData>;
}

// Define an extended DatabaseService interface with the required methods
interface ExtendedDatabaseService {
  dbGet(query: string, params?: any[]): Promise<any>;
  dbAll(query: string, params?: any[]): Promise<any[]>;
  dbRun(query: string, params?: any[]): Promise<any>;

  // Entity-specific methods
  createEntity(table: string, data: any): Promise<any>;
  updateEntity(table: string, id: string, data: any): Promise<any>;
  deleteEntity(table: string, id: string): Promise<boolean>;
  createRelationship(table: string, data: any): Promise<any>;
  getPersonWithRelations(id: string): Promise<PersonData>;
  getCompanyWithRelations(id: string): Promise<CompanyData>;
  getDealWithParticipants(id: string): Promise<DealData>;
}

class EntityService implements EntityServiceInterface {
  private db: ExtendedDatabaseService;

  constructor(db: ExtendedDatabaseService) {
    this.db = db;
  }

  // Person Methods

  async createPerson(data: PersonData): Promise<PersonData> {
    this.validatePersonData(data);
    const id = uuidv4();
    const person = { id, ...data } as PersonData;

    await this.db.createEntity('people', person);

    if (data.companies) {
      for (const company of data.companies) {
        await this.db.createRelationship('relations', {
          id: uuidv4(),
          from_entity_id: id,
          to_entity_id: company.id,
          type: 'employment',
          properties: JSON.stringify({
            role: company.role,
            is_primary: company.is_primary || false,
            start_date: company.start_date || null,
            end_date: company.end_date || null,
          }),
          confidence: company.confidence_score || 1.0,
        });
      }
    }

    if (data.tags) {
      await this.addTags('person', id, data.tags);
    }

    return this.getPerson(id);
  }

  async updatePerson(
    id: string,
    data: Partial<PersonData>
  ): Promise<PersonData> {
    this.validatePersonData(data, true);

    // Update basic person data
    await this.db.updateEntity('people', id, data);

    // Update company relationships if provided
    if (data.companies) {
      await this.cleanupEmploymentRelationships(id);
      for (const company of data.companies) {
        await this.db.createRelationship('relations', {
          id: uuidv4(),
          from_entity_id: id,
          to_entity_id: company.id,
          type: 'employment',
          properties: JSON.stringify({
            role: company.role,
            is_primary: company.is_primary || false,
            start_date: company.start_date || null,
            end_date: company.end_date || null,
          }),
          confidence: company.confidence_score || 1.0,
        });
      }
    }

    // Update tags if provided
    if (data.tags) {
      await this.updateTags('person', id, data.tags);
    }

    return this.getPerson(id);
  }

  async getPerson(id: string): Promise<PersonData> {
    return this.db.getPersonWithRelations(id);
  }

  async deletePerson(id: string): Promise<boolean> {
    return this.db.deleteEntity('people', id);
  }

  // Company Methods

  async createCompany(data: CompanyData): Promise<CompanyData> {
    this.validateCompanyData(data);
    const id = uuidv4();
    const company = { id, ...data } as CompanyData;

    await this.db.createEntity('companies', company);

    if (data.tags) {
      await this.addTags('company', id, data.tags);
    }

    return this.getCompany(id);
  }

  async updateCompany(
    id: string,
    data: Partial<CompanyData>
  ): Promise<CompanyData> {
    this.validateCompanyData(data, true);
    await this.db.updateEntity('companies', id, data);

    if (data.tags) {
      await this.updateTags('company', id, data.tags);
    }

    return this.getCompany(id);
  }

  async getCompany(id: string): Promise<CompanyData> {
    return this.db.getCompanyWithRelations(id);
  }

  async deleteCompany(id: string): Promise<boolean> {
    return this.db.deleteEntity('companies', id);
  }

  // Deal Methods

  async createDeal(data: DealData): Promise<DealData> {
    this.validateDealData(data);
    const id = uuidv4();
    const deal = { id, ...data } as DealData;

    await this.db.createEntity('deals', deal);

    if (data.participants) {
      for (const participant of data.participants) {
        await this.db.createRelationship('deal_participants', {
          deal_id: id,
          entity_type: participant.type,
          entity_id: participant.id,
          role: participant.role,
        });
      }
    }

    return this.getDeal(id);
  }

  async updateDeal(id: string, data: Partial<DealData>): Promise<DealData> {
    this.validateDealData(data, true);
    await this.db.updateEntity('deals', id, data);

    if (data.participants) {
      await this.cleanupRelationships('deal_participants', 'deal_id', id);
      for (const participant of data.participants) {
        await this.db.createRelationship('deal_participants', {
          deal_id: id,
          entity_type: participant.type,
          entity_id: participant.id,
          role: participant.role,
        });
      }
    }

    return this.getDeal(id);
  }

  async getDeal(id: string): Promise<DealData> {
    return this.db.getDealWithParticipants(id);
  }

  async deleteDeal(id: string): Promise<boolean> {
    return this.db.deleteEntity('deals', id);
  }

  // Activity Methods

  /**
   * Create an activity with enhanced metadata
   * @param data - Activity data
   * @returns Created activity
   */
  async createActivity(data: ActivityData): Promise<ActivityData> {
    this.validateActivityData(data);

    const id = uuidv4();
    const now = new Date().toISOString();

    // Construct enhanced metadata
    const metadata: Record<string, any> = {
      ...data.metadata,
      actor: data.actor && {
        id: data.actor.id,
        type: data.actor.type || 'user',
        name: data.actor.name,
      },
      channel: data.channel && {
        type: data.channel.type,
        metadata: data.channel.metadata || {},
      },
      ai_summary: data.ai_summary,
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
      created_at: now,
    };

    await this.db.createEntity('activities', activity);
    return this.getActivity(id) as Promise<ActivityData>;
  }

  /**
   * Parse JSON safely, returning a default value if parsing fails
   * @param json - JSON string to parse
   * @param defaultValue - Default value to return if parsing fails
   * @returns Parsed JSON or default value
   */
  private safeParseJson(json: string | null, defaultValue: any = {}): any {
    if (!json) return defaultValue;
    try {
      return JSON.parse(json);
    } catch (error) {
      return defaultValue;
    }
  }

  /**
   * Get an activity by ID
   * @param id - Activity ID
   * @returns Activity with parsed metadata
   */
  async getActivity(id: string): Promise<ActivityData | null> {
    const activity = await this.db.dbGet(
      'SELECT * FROM activities WHERE id = ?',
      [id]
    );
    if (!activity) return null;

    return {
      ...activity,
      metadata: this.safeParseJson(activity.metadata),
    };
  }

  /**
   * Get activity timeline with enhanced metadata
   * @param entityType - Entity type
   * @param entityId - Entity ID
   * @param options - Query options
   * @returns List of activities
   */
  async getActivityTimeline(
    entityType: string,
    entityId: string,
    options: ActivityTimelineOptions = {}
  ): Promise<ActivityData[]> {
    const defaultOptions = {
      limit: 50,
      offset: 0,
      sort: 'desc',
      type: null,
    };

    const mergedOptions = { ...defaultOptions, ...options };

    // Build query
    let query = `
      SELECT * FROM activities
      WHERE entity_type = ? AND entity_id = ?
    `;

    const params: any[] = [entityType, entityId];

    // Add type filter
    if (mergedOptions.type) {
      if (Array.isArray(mergedOptions.type)) {
        const placeholders = mergedOptions.type.map(() => '?').join(',');
        query += ` AND type IN (${placeholders})`;
        params.push(...mergedOptions.type);
      } else {
        query += ' AND type = ?';
        params.push(mergedOptions.type);
      }
    }

    // Add sorting, limit, offset
    query += ` ORDER BY created_at ${
      mergedOptions.sort === 'asc' ? 'ASC' : 'DESC'
    }`;
    query += ` LIMIT ? OFFSET ?`;
    params.push(mergedOptions.limit, mergedOptions.offset);

    // Execute query
    const activities = await this.db.dbAll(query, params);

    // Parse metadata for each activity
    return activities.map((activity: any) => ({
      ...activity,
      metadata: this.safeParseJson(activity.metadata),
    }));
  }

  /**
   * Get activity statistics for an entity
   * @param entityType - Entity type
   * @param entityId - Entity ID
   * @returns Activity statistics
   */
  async getActivityStats(
    entityType: string,
    entityId: string
  ): Promise<ActivityStats> {
    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total FROM activities
      WHERE entity_type = ? AND entity_id = ?
    `;
    const countResult = await this.db.dbGet(countQuery, [entityType, entityId]);

    // Get counts by type
    const typeCountQuery = `
      SELECT type, COUNT(*) as count FROM activities
      WHERE entity_type = ? AND entity_id = ?
      GROUP BY type
    `;
    const typeCounts = await this.db.dbAll(typeCountQuery, [
      entityType,
      entityId,
    ]);

    // Format by_type object
    const byType: Record<string, number> = {};
    typeCounts.forEach((item: any) => {
      byType[item.type] = item.count;
    });

    // Get most recent activity
    const recentQuery = `
      SELECT * FROM activities
      WHERE entity_type = ? AND entity_id = ?
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const recentActivity = await this.db.dbGet(recentQuery, [
      entityType,
      entityId,
    ]);

    // Format activity if exists
    const formattedActivity = recentActivity
      ? {
          ...recentActivity,
          metadata: this.safeParseJson(recentActivity.metadata),
        }
      : undefined;

    return {
      total: countResult.total,
      by_type: byType,
      recent_activity: formattedActivity,
    };
  }

  // Tag methods

  /**
   * Add tags to an entity
   * @param entityType - Entity type
   * @param entityId - Entity ID
   * @param tags - Array of tags
   */
  async addTags(
    entityType: string,
    entityId: string,
    tags: string[]
  ): Promise<void> {
    for (const tag of tags) {
      await this.db.createRelationship('entity_tags', {
        entity_type: entityType,
        entity_id: entityId,
        tag,
      });
    }
  }

  /**
   * Update tags for an entity (clear existing and add new)
   * @param entityType - Entity type
   * @param entityId - Entity ID
   * @param tags - Array of tags
   */
  async updateTags(
    entityType: string,
    entityId: string,
    tags: string[]
  ): Promise<void> {
    // Delete existing tags
    await this.db.dbRun(
      'DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?',
      [entityType, entityId]
    );

    // Add new tags
    await this.addTags(entityType, entityId, tags);
  }

  /**
   * Delete all relationships for an entity
   * @param table - Relationship table name
   * @param keyField - Field name for entity ID
   * @param keyValue - Entity ID
   */
  async cleanupRelationships(
    table: string,
    keyField: string,
    keyValue: string
  ): Promise<void> {
    await this.db.dbRun(`DELETE FROM ${table} WHERE ${keyField} = ?`, [
      keyValue,
    ]);
  }

  /**
   * Delete employment relationships for a person
   * @param personId - Person entity ID
   */
  async cleanupEmploymentRelationships(personId: string): Promise<void> {
    await this.db.dbRun(
      'DELETE FROM relations WHERE from_entity_id = ? AND type = ?',
      [personId, 'employment']
    );
  }

  // Validation methods

  /**
   * Validate person data
   * @param data - Person data
   * @param isUpdate - Whether this is an update operation
   */
  private validatePersonData(
    data: Partial<PersonData>,
    isUpdate = false
  ): void {
    const requiredFields = isUpdate ? [] : ['first_name'];
    const errors: string[] = [];

    for (const field of requiredFields) {
      if (!(field in data) || !data[field as keyof PersonData]) {
        errors.push(`${field} is required`);
      }
    }

    if (data.email && !this.isValidEmail(data.email)) {
      errors.push('Email format is invalid');
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  /**
   * Validate company data
   * @param data - Company data
   * @param isUpdate - Whether this is an update operation
   */
  private validateCompanyData(
    data: Partial<CompanyData>,
    isUpdate = false
  ): void {
    const requiredFields = isUpdate ? [] : ['name'];
    const errors: string[] = [];

    for (const field of requiredFields) {
      if (!(field in data) || !data[field as keyof CompanyData]) {
        errors.push(`${field} is required`);
      }
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  /**
   * Validate deal data
   * @param data - Deal data
   * @param isUpdate - Whether this is an update operation
   */
  private validateDealData(data: Partial<DealData>, isUpdate = false): void {
    const requiredFields = isUpdate ? [] : ['name'];
    const errors: string[] = [];

    for (const field of requiredFields) {
      if (!(field in data) || !data[field as keyof DealData]) {
        errors.push(`${field} is required`);
      }
    }

    if (data.value && typeof data.value !== 'number') {
      errors.push('Value must be a number');
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  /**
   * Validate activity data
   * @param data - Activity data
   */
  private validateActivityData(data: Partial<ActivityData>): void {
    const requiredFields = ['type', 'entity_type', 'entity_id', 'title'];
    const errors: string[] = [];

    for (const field of requiredFields) {
      if (!(field in data) || !data[field as keyof ActivityData]) {
        errors.push(`${field} is required`);
      }
    }

    if (data.actor) {
      const actor = data.actor;
      if (actor.type && !['user', 'system', 'ai'].includes(actor.type)) {
        errors.push('Invalid actor type');
      }
    }

    if (data.channel) {
      const channel = data.channel;
      if (!['email', 'meeting', 'call', 'note', 'ai'].includes(channel.type)) {
        errors.push('Invalid channel type');
      }
    }

    if (errors.length > 0) {
      throw new ValidationError(errors.join(', '));
    }
  }

  /**
   * Validate email format
   * @param email - Email to validate
   * @returns Whether email is valid
   */
  private isValidEmail(email: string): boolean {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  }
}

export default EntityService;
