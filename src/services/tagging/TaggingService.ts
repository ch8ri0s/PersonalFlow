import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { v4 as uuidv4 } from 'uuid';
import { CompanyService, Company } from '../company/CompanyService';
import ContactService from '../ContactService';
import KnowledgeGraphService from '../KnowledgeGraphService';

// Wrapper function that provides default context for tagging services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'tagging_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'TaggingService')
  );
};

// Types
export interface Tag {
  id: string;
  name: string;
  slug: string;
  category?: string;
  color?: string;
  description?: string;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

export interface TagWithStats extends Tag {
  contact_count: number;
  company_count: number;
  last_used?: string;
}

export interface ContactTag {
  id: string;
  contact_id: string;
  tag_id: string;
  added_by?: string;
  confidence_score: number;
  source?: string;
  created_at: string;
}

export interface CompanyTag {
  id: string;
  company_id: string;
  tag_id: string;
  added_by?: string;
  confidence_score: number;
  source?: string;
  created_at: string;
}

export interface TagCluster {
  tag: Tag;
  contacts: string[];
  companies: string[];
  related_tags: Array<{
    tag: Tag;
    correlation_strength: number;
  }>;
}

export interface AutoTaggingResult {
  contact_id: string;
  suggested_tags: Array<{
    tag: Tag;
    confidence: number;
    reason: string;
  }>;
  applied_tags: Tag[];
  skipped_tags: Array<{
    tag: Tag;
    reason: string;
  }>;
}

export interface CompanyClusteringResult {
  company: Company;
  clusters: Array<{
    name: string;
    description: string;
    contacts: Array<{
      id: string;
      name: string;
      role?: string;
    }>;
    commonTags: Tag[];
  }>;
}

/**
 * TaggingService - Manages tags and provides intelligent contact clustering
 * 
 * This service enables:
 * - Tag management (CRUD operations)
 * - Auto-tagging based on company affiliation
 * - Industry/sector-based tagging
 * - Contact clustering for visualization
 * - Tag correlation analysis
 */
export class TaggingService extends DatabaseTransactionMixin {
  private companyService?: CompanyService;
  private contactService?: ContactService;
  private knowledgeGraphService?: KnowledgeGraphService;

  // System tag definitions for auto-tagging
  private readonly SYSTEM_TAGS = {
    // Company size tags
    ENTERPRISE: { name: 'Enterprise', category: 'company-size', color: '#1E40AF' },
    MID_MARKET: { name: 'Mid-Market', category: 'company-size', color: '#3B82F6' },
    SMB: { name: 'SMB', category: 'company-size', color: '#60A5FA' },
    STARTUP: { name: 'Startup', category: 'company-size', color: '#93C5FD' },
    
    // Relationship strength tags
    KEY_CONTACT: { name: 'Key Contact', category: 'relationship', color: '#DC2626' },
    CHAMPION: { name: 'Champion', category: 'relationship', color: '#EF4444' },
    INFLUENCER: { name: 'Influencer', category: 'relationship', color: '#F87171' },
    
    // Professional tags
    EXECUTIVE: { name: 'Executive', category: 'professional', color: '#7C3AED' },
    MANAGER: { name: 'Manager', category: 'professional', color: '#8B5CF6' },
    TECHNICAL: { name: 'Technical', category: 'professional', color: '#A78BFA' },
    SALES: { name: 'Sales', category: 'professional', color: '#C4B5FD' },
    
    // Industry tags (samples - would be expanded)
    TECH: { name: 'Technology', category: 'industry', color: '#059669' },
    FINANCE: { name: 'Finance', category: 'industry', color: '#10B981' },
    HEALTHCARE: { name: 'Healthcare', category: 'industry', color: '#34D399' },
    RETAIL: { name: 'Retail', category: 'industry', color: '#6EE7B7' },
  };

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    logger.info('Initializing TaggingService');
    await this.ensureSystemTags();
  }

  async shutdown(): Promise<void> {
    logger.info('TaggingService shut down');
  }

  /**
   * Set service dependencies for integration
   */
  setServices(services: {
    companyService?: CompanyService;
    contactService?: ContactService;
    knowledgeGraphService?: KnowledgeGraphService;
  }): void {
    this.companyService = services.companyService;
    this.contactService = services.contactService;
    this.knowledgeGraphService = services.knowledgeGraphService;
  }

  /**
   * Ensure system tags exist in the database
   */
  private async ensureSystemTags(): Promise<void> {
    await this.withTransaction(async (db) => {
      for (const [key, tagDef] of Object.entries(this.SYSTEM_TAGS)) {
        const slug = this.generateSlug(tagDef.name);
        const existing = await this.db.dbGet(
          'SELECT id FROM tags WHERE slug = ?',
          [slug]
        );
        
        if (!existing) {
          await this.db.dbRun(
            `INSERT INTO tags (id, name, slug, category, color, description, is_system)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              uuidv4(),
              tagDef.name,
              slug,
              tagDef.category,
              tagDef.color,
              `System tag for ${tagDef.category}`,
              1
            ]
          );
        }
      }
    });
  }

  // =================== Core Tag Operations ===================

  /**
   * Create a new tag
   */
  async createTag(data: {
    name: string;
    category?: string;
    color?: string;
    description?: string;
  }): Promise<ServiceResult<Tag>> {
    return withServiceErrorHandling(async () => {
      const slug = this.generateSlug(data.name);
      
      // Check for duplicate
      const existing = await this.db.dbGet(
        'SELECT * FROM tags WHERE slug = ?',
        [slug]
      );
      
      if (existing) {
        throw new Error('Tag with this name already exists');
      }

      const tag: Tag = {
        id: uuidv4(),
        name: data.name,
        slug,
        category: data.category,
        color: data.color || this.generateColor(data.name),
        description: data.description,
        is_system: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      await this.db.dbRun(
        `INSERT INTO tags (id, name, slug, category, color, description, is_system, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [tag.id, tag.name, tag.slug, tag.category, tag.color, tag.description, tag.is_system ? 1 : 0, tag.created_at, tag.updated_at]
      );

      logger.info('Tag created', { tagId: tag.id, name: tag.name });
      return tag;
    });
  }

  /**
   * Get tag by ID
   */
  async getTag(tagId: string): Promise<ServiceResult<TagWithStats>> {
    return withServiceErrorHandling(async () => {
      const tag = await this.db.dbGet(
        `SELECT t.*,
                COUNT(DISTINCT ct.contact_id) as contact_count,
                COUNT(DISTINCT cot.company_id) as company_count,
                MAX(ct.created_at, cot.created_at) as last_used
         FROM tags t
         LEFT JOIN contact_tags ct ON t.id = ct.tag_id
         LEFT JOIN company_tags cot ON t.id = cot.tag_id
         WHERE t.id = ?
         GROUP BY t.id`,
        [tagId]
      );

      if (!tag) {
        throw new Error('Tag not found');
      }

      return tag;
    });
  }

  /**
   * Update tag
   */
  async updateTag(
    tagId: string,
    updates: Partial<Omit<Tag, 'id' | 'slug' | 'is_system' | 'created_at'>>
  ): Promise<ServiceResult<Tag>> {
    return withServiceErrorHandling(async () => {
      const existing = await this.db.dbGet(
        'SELECT * FROM tags WHERE id = ?',
        [tagId]
      );

      if (!existing) {
        throw new Error('Tag not found');
      }

      if (existing.is_system) {
        throw new Error('Cannot modify system tags');
      }

      const updatedTag = {
        ...existing,
        ...updates,
        updated_at: new Date().toISOString()
      };

      if (updates.name && updates.name !== existing.name) {
        updatedTag.slug = this.generateSlug(updates.name);
      }

      await this.db.dbRun(
        `UPDATE tags 
         SET name = ?, slug = ?, category = ?, color = ?, description = ?, updated_at = ?
         WHERE id = ?`,
        [
          updatedTag.name,
          updatedTag.slug,
          updatedTag.category,
          updatedTag.color,
          updatedTag.description,
          updatedTag.updated_at,
          tagId
        ]
      );

      return updatedTag;
    });
  }

  /**
   * Delete tag
   */
  async deleteTag(tagId: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(async () => {
      const tag = await this.db.dbGet(
        'SELECT * FROM tags WHERE id = ?',
        [tagId]
      );

      if (!tag) {
        throw new Error('Tag not found');
      }

      if (tag.is_system) {
        throw new Error('Cannot delete system tags');
      }

      await this.withTransaction(async (db) => {
        // Delete tag associations
        await this.db.dbRun('DELETE FROM contact_tags WHERE tag_id = ?', [tagId]);
        await this.db.dbRun('DELETE FROM company_tags WHERE tag_id = ?', [tagId]);
        
        // Delete the tag
        await this.db.dbRun('DELETE FROM tags WHERE id = ?', [tagId]);
      });

      logger.info('Tag deleted', { tagId });
    });
  }

  /**
   * List all tags with statistics
   */
  async listTags(filters?: {
    category?: string;
    search?: string;
    includeSystem?: boolean;
  }): Promise<ServiceResult<TagWithStats[]>> {
    return withServiceErrorHandling(async () => {
      let query = `
        SELECT t.*,
               COUNT(DISTINCT ct.contact_id) as contact_count,
               COUNT(DISTINCT cot.company_id) as company_count,
               MAX(ct.created_at, cot.created_at) as last_used
        FROM tags t
        LEFT JOIN contact_tags ct ON t.id = ct.tag_id
        LEFT JOIN company_tags cot ON t.id = cot.tag_id
        WHERE 1=1
      `;
      const params: any[] = [];

      if (filters?.category) {
        query += ' AND t.category = ?';
        params.push(filters.category);
      }

      if (filters?.search) {
        query += ' AND (t.name LIKE ? OR t.description LIKE ?)';
        params.push(`%${filters.search}%`, `%${filters.search}%`);
      }

      if (!filters?.includeSystem) {
        query += ' AND t.is_system = 0';
      }

      query += ' GROUP BY t.id ORDER BY t.name';

      const tags = await this.db.dbAll(query, params);
      return tags;
    });
  }

  // =================== Contact Tagging ===================

  /**
   * Add tags to a contact
   */
  async addContactTags(
    contactId: string,
    tagIds: string[],
    options?: {
      confidence?: number;
      source?: string;
    }
  ): Promise<ServiceResult<ContactTag[]>> {
    return withServiceErrorHandling(async () => {
      const contactTags: ContactTag[] = [];

      await this.withTransaction(async (db) => {
        for (const tagId of tagIds) {
          // Check if tag exists
          const tag = await this.db.dbGet('SELECT id FROM tags WHERE id = ?', [tagId]);
          if (!tag) {
            logger.warn('Tag not found, skipping', { tagId });
            continue;
          }

          // Check if already tagged
          const existing = await this.db.dbGet(
            'SELECT id FROM contact_tags WHERE contact_id = ? AND tag_id = ?',
            [contactId, tagId]
          );

          if (!existing) {
            const contactTag: ContactTag = {
              id: uuidv4(),
              contact_id: contactId,
              tag_id: tagId,
              confidence_score: options?.confidence || 1.0,
              source: options?.source || 'manual',
              created_at: new Date().toISOString()
            };

            await this.db.dbRun(
              `INSERT INTO contact_tags (id, contact_id, tag_id, confidence_score, source, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                contactTag.id,
                contactTag.contact_id,
                contactTag.tag_id,
                contactTag.confidence_score,
                contactTag.source,
                contactTag.created_at
              ]
            );

            contactTags.push(contactTag);
          }
        }
      });

      logger.info('Contact tags added', { contactId, tagCount: contactTags.length });
      return contactTags;
    });
  }

  /**
   * Remove tags from a contact
   */
  async removeContactTags(contactId: string, tagIds: string[]): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(async () => {
      const placeholders = tagIds.map(() => '?').join(',');
      await this.db.dbRun(
        `DELETE FROM contact_tags WHERE contact_id = ? AND tag_id IN (${placeholders})`,
        [contactId, ...tagIds]
      );

      logger.info('Contact tags removed', { contactId, tagCount: tagIds.length });
    });
  }

  /**
   * Get all tags for a contact
   */
  async getContactTags(contactId: string): Promise<ServiceResult<Tag[]>> {
    return withServiceErrorHandling(async () => {
      const tags = await this.db.dbAll(
        `SELECT t.* FROM tags t
         INNER JOIN contact_tags ct ON t.id = ct.tag_id
         WHERE ct.contact_id = ?
         ORDER BY ct.created_at DESC`,
        [contactId]
      );

      return tags;
    });
  }

  // =================== Company Tagging ===================

  /**
   * Add tags to a company
   */
  async addCompanyTags(
    companyId: string,
    tagIds: string[],
    options?: {
      confidence?: number;
      source?: string;
    }
  ): Promise<ServiceResult<CompanyTag[]>> {
    return withServiceErrorHandling(async () => {
      const companyTags: CompanyTag[] = [];

      await this.withTransaction(async (db) => {
        for (const tagId of tagIds) {
          // Check if tag exists
          const tag = await this.db.dbGet('SELECT id FROM tags WHERE id = ?', [tagId]);
          if (!tag) {
            logger.warn('Tag not found, skipping', { tagId });
            continue;
          }

          // Check if already tagged
          const existing = await this.db.dbGet(
            'SELECT id FROM company_tags WHERE company_id = ? AND tag_id = ?',
            [companyId, tagId]
          );

          if (!existing) {
            const companyTag: CompanyTag = {
              id: uuidv4(),
              company_id: companyId,
              tag_id: tagId,
              confidence_score: options?.confidence || 1.0,
              source: options?.source || 'manual',
              created_at: new Date().toISOString()
            };

            await this.db.dbRun(
              `INSERT INTO company_tags (id, company_id, tag_id, confidence_score, source, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                companyTag.id,
                companyTag.company_id,
                companyTag.tag_id,
                companyTag.confidence_score,
                companyTag.source,
                companyTag.created_at
              ]
            );

            companyTags.push(companyTag);
          }
        }
      });

      logger.info('Company tags added', { companyId, tagCount: companyTags.length });
      return companyTags;
    });
  }

  /**
   * Get all tags for a company
   */
  async getCompanyTags(companyId: string): Promise<ServiceResult<Tag[]>> {
    return withServiceErrorHandling(async () => {
      const tags = await this.db.dbAll(
        `SELECT t.* FROM tags t
         INNER JOIN company_tags ct ON t.id = ct.tag_id
         WHERE ct.company_id = ?
         ORDER BY ct.created_at DESC`,
        [companyId]
      );

      return tags;
    });
  }

  // =================== Auto-Tagging & Intelligence ===================

  /**
   * Auto-tag contacts based on company affiliation and other signals
   */
  async autoTagContact(contactId: string): Promise<ServiceResult<AutoTaggingResult>> {
    return withServiceErrorHandling(async () => {
      if (!this.contactService || !this.companyService) {
        throw new Error('Required services not available');
      }

      const result: AutoTaggingResult = {
        contact_id: contactId,
        suggested_tags: [],
        applied_tags: [],
        skipped_tags: []
      };

      // Get contact details
      const contactResult = await this.contactService.getById(contactId);
      if (!contactResult.success || !contactResult.data) {
        throw new Error('Contact not found');
      }
      const contact = contactResult.data;

      // Get employment information
      const employments = await this.db.dbAll(
        `SELECT e.*, c.* FROM employments e
         INNER JOIN companies c ON e.company_id = c.id
         WHERE e.contact_id = ? AND e.is_current = 1`,
        [contactId]
      );

      // Apply company-based tags
      for (const employment of employments) {
        // Company size tagging
        const sizeTag = await this.getCompanySizeTag(employment);
        if (sizeTag) {
          result.suggested_tags.push({
            tag: sizeTag,
            confidence: 0.9,
            reason: `Works at ${employment.size_range || 'sized'} company`
          });
        }

        // Industry tagging
        if (employment.industry) {
          const industryTag = await this.getIndustryTag(employment.industry);
          if (industryTag) {
            result.suggested_tags.push({
              tag: industryTag,
              confidence: 0.85,
              reason: `Works in ${employment.industry} industry`
            });
          }
        }

        // Role-based tagging
        if (employment.custom_title) {
          const roleTag = await this.getRoleTag(employment.custom_title);
          if (roleTag) {
            result.suggested_tags.push({
              tag: roleTag,
              confidence: 0.8,
              reason: `Role: ${employment.custom_title}`
            });
          }
        }
      }

      // Apply high-confidence tags automatically
      const autoApplyThreshold = 0.85;
      for (const suggestion of result.suggested_tags) {
        if (suggestion.confidence >= autoApplyThreshold) {
          const addResult = await this.addContactTags(
            contactId,
            [suggestion.tag.id],
            {
              confidence: suggestion.confidence,
              source: 'auto-tagging'
            }
          );
          
          if (addResult.success) {
            result.applied_tags.push(suggestion.tag);
          }
        }
      }

      logger.info('Auto-tagging completed', {
        contactId,
        suggested: result.suggested_tags.length,
        applied: result.applied_tags.length
      });

      return result;
    });
  }

  /**
   * Auto-tag all contacts in a company
   */
  async autoTagCompanyContacts(companyId: string): Promise<ServiceResult<AutoTaggingResult[]>> {
    return withServiceErrorHandling(async () => {
      // Get all contacts in the company
      const contacts = await this.db.dbAll(
        `SELECT DISTINCT contact_id FROM employments WHERE company_id = ? AND is_current = 1`,
        [companyId]
      );

      const results: AutoTaggingResult[] = [];
      for (const contact of contacts) {
        const result = await this.autoTagContact(contact.contact_id);
        if (result.success && result.data) {
          results.push(result.data);
        }
      }

      return results;
    });
  }

  // =================== Clustering & Analysis ===================

  /**
   * Get contact clusters based on tags
   */
  async getTagClusters(options?: {
    minClusterSize?: number;
    categories?: string[];
  }): Promise<ServiceResult<TagCluster[]>> {
    return withServiceErrorHandling(async () => {
      const minSize = options?.minClusterSize || 2;
      
      let query = `
        SELECT t.*,
               GROUP_CONCAT(DISTINCT ct.contact_id) as contact_ids,
               GROUP_CONCAT(DISTINCT cot.company_id) as company_ids,
               COUNT(DISTINCT ct.contact_id) as contact_count,
               COUNT(DISTINCT cot.company_id) as company_count
        FROM tags t
        LEFT JOIN contact_tags ct ON t.id = ct.tag_id
        LEFT JOIN company_tags cot ON t.id = cot.tag_id
        WHERE 1=1
      `;
      
      const params: any[] = [];
      
      if (options?.categories && options.categories.length > 0) {
        const placeholders = options.categories.map(() => '?').join(',');
        query += ` AND t.category IN (${placeholders})`;
        params.push(...options.categories);
      }
      
      query += ` GROUP BY t.id HAVING (contact_count + company_count) >= ?`;
      params.push(minSize);

      const tagGroups = await this.db.dbAll(query, params);

      const clusters: TagCluster[] = [];
      for (const group of tagGroups) {
        const cluster: TagCluster = {
          tag: {
            id: group.id,
            name: group.name,
            slug: group.slug,
            category: group.category,
            color: group.color,
            description: group.description,
            is_system: group.is_system,
            created_at: group.created_at,
            updated_at: group.updated_at
          },
          contacts: group.contact_ids ? group.contact_ids.split(',') : [],
          companies: group.company_ids ? group.company_ids.split(',') : [],
          related_tags: await this.findRelatedTags(group.id)
        };
        clusters.push(cluster);
      }

      return clusters;
    });
  }

  /**
   * Cluster contacts by company with intelligent grouping
   */
  async getCompanyContactClusters(companyId: string): Promise<ServiceResult<CompanyClusteringResult>> {
    return withServiceErrorHandling(async () => {
      if (!this.companyService) {
        throw new Error('Company service not available');
      }

      // Get company details
      const companyResult = await this.companyService.getById(companyId);
      if (!companyResult.success || !companyResult.data) {
        throw new Error('Company not found');
      }
      const company = companyResult.data;

      // Get all contacts in the company with their tags
      const contacts = await this.db.dbAll(
        `SELECT c.*, e.custom_title as role,
                GROUP_CONCAT(t.name) as tag_names,
                GROUP_CONCAT(t.category) as tag_categories
         FROM contacts c
         INNER JOIN employments e ON c.id = e.contact_id
         LEFT JOIN contact_tags ct ON c.id = ct.contact_id
         LEFT JOIN tags t ON ct.tag_id = t.id
         WHERE e.company_id = ? AND e.is_current = 1
         GROUP BY c.id`,
        [companyId]
      );

      // Group contacts into clusters
      const clusters: Map<string, any> = new Map();

      // Cluster by department/role
      for (const contact of contacts) {
        const tagCategories = contact.tag_categories ? contact.tag_categories.split(',') : [];
        const departmentKey = this.determineDepartment(contact.role, tagCategories);
        
        if (!clusters.has(departmentKey)) {
          clusters.set(departmentKey, {
            name: departmentKey,
            description: `${departmentKey} team members`,
            contacts: [],
            commonTags: []
          });
        }

        clusters.get(departmentKey)!.contacts.push({
          id: contact.id,
          name: `${contact.first_name} ${contact.last_name}`,
          role: contact.role
        });
      }

      // Find common tags for each cluster
      for (const [key, cluster] of clusters) {
        const contactIds = cluster.contacts.map((c: any) => c.id);
        if (contactIds.length > 0) {
          const placeholders = contactIds.map(() => '?').join(',');
          const commonTags = await this.db.dbAll(
            `SELECT t.*, COUNT(ct.contact_id) as frequency
             FROM tags t
             INNER JOIN contact_tags ct ON t.id = ct.tag_id
             WHERE ct.contact_id IN (${placeholders})
             GROUP BY t.id
             HAVING frequency >= ?
             ORDER BY frequency DESC
             LIMIT 5`,
            [...contactIds, Math.ceil(contactIds.length * 0.5)]
          );
          cluster.commonTags = commonTags;
        }
      }

      const result: CompanyClusteringResult = {
        company,
        clusters: Array.from(clusters.values())
      };

      return result;
    });
  }

  // =================== Helper Methods ===================

  private generateSlug(name: string): string {
    return name.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private generateColor(name: string): string {
    // Generate a consistent color based on the name
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = hash % 360;
    return `hsl(${hue}, 70%, 50%)`;
  }

  private async getCompanySizeTag(employment: any): Promise<Tag | null> {
    const sizeMap: Record<string, string> = {
      '1-10': 'Startup',
      '11-50': 'SMB',
      '51-200': 'SMB',
      '201-500': 'Mid-Market',
      '501-1000': 'Mid-Market',
      '1001-5000': 'Enterprise',
      '5001+': 'Enterprise'
    };

    const tagName = sizeMap[employment.size_range];
    if (!tagName) return null;

    const tag = await this.db.dbGet(
      'SELECT * FROM tags WHERE name = ? AND is_system = 1',
      [tagName]
    );

    return tag;
  }

  private async getIndustryTag(industry: string): Promise<Tag | null> {
    // Try to find an exact match first
    let tag = await this.db.dbGet(
      'SELECT * FROM tags WHERE name = ? AND category = ?',
      [industry, 'industry']
    );

    if (!tag) {
      // Create a new industry tag if it doesn't exist
      const createResult = await this.createTag({
        name: industry,
        category: 'industry',
        description: `Industry: ${industry}`
      });
      
      if (createResult.success && createResult.data) {
        tag = createResult.data;
      }
    }

    return tag;
  }

  private async getRoleTag(title: string): Promise<Tag | null> {
    const titleLower = title.toLowerCase();
    
    // Map common titles to tags
    if (titleLower.includes('ceo') || titleLower.includes('chief executive')) {
      return await this.db.dbGet('SELECT * FROM tags WHERE name = ? AND is_system = 1', ['Executive']);
    }
    if (titleLower.includes('cto') || titleLower.includes('cio') || titleLower.includes('chief')) {
      return await this.db.dbGet('SELECT * FROM tags WHERE name = ? AND is_system = 1', ['Executive']);
    }
    if (titleLower.includes('manager') || titleLower.includes('director') || titleLower.includes('vp')) {
      return await this.db.dbGet('SELECT * FROM tags WHERE name = ? AND is_system = 1', ['Manager']);
    }
    if (titleLower.includes('engineer') || titleLower.includes('developer') || titleLower.includes('architect')) {
      return await this.db.dbGet('SELECT * FROM tags WHERE name = ? AND is_system = 1', ['Technical']);
    }
    if (titleLower.includes('sales') || titleLower.includes('account')) {
      return await this.db.dbGet('SELECT * FROM tags WHERE name = ? AND is_system = 1', ['Sales']);
    }

    return null;
  }

  private async findRelatedTags(tagId: string): Promise<Array<{ tag: Tag; correlation_strength: number }>> {
    // Find tags that frequently appear together
    const relatedTags = await this.db.dbAll(
      `SELECT t2.*, COUNT(*) as co_occurrence
       FROM contact_tags ct1
       INNER JOIN contact_tags ct2 ON ct1.contact_id = ct2.contact_id
       INNER JOIN tags t2 ON ct2.tag_id = t2.id
       WHERE ct1.tag_id = ? AND ct2.tag_id != ?
       GROUP BY t2.id
       ORDER BY co_occurrence DESC
       LIMIT 5`,
      [tagId, tagId]
    );

    // Calculate correlation strength
    const totalContacts = await this.db.dbGet(
      'SELECT COUNT(DISTINCT contact_id) as total FROM contact_tags WHERE tag_id = ?',
      [tagId]
    );

    return relatedTags.map(rt => ({
      tag: {
        id: rt.id,
        name: rt.name,
        slug: rt.slug,
        category: rt.category,
        color: rt.color,
        description: rt.description,
        is_system: rt.is_system,
        created_at: rt.created_at,
        updated_at: rt.updated_at
      },
      correlation_strength: totalContacts?.total ? rt.co_occurrence / totalContacts.total : 0
    }));
  }

  private determineDepartment(role: string | null, tagCategories: string[]): string {
    if (!role) return 'General';
    
    const roleLower = role.toLowerCase();
    
    if (roleLower.includes('engineer') || roleLower.includes('developer') || tagCategories.includes('technical')) {
      return 'Engineering';
    }
    if (roleLower.includes('sales') || roleLower.includes('account')) {
      return 'Sales';
    }
    if (roleLower.includes('market') || roleLower.includes('growth')) {
      return 'Marketing';
    }
    if (roleLower.includes('product')) {
      return 'Product';
    }
    if (roleLower.includes('hr') || roleLower.includes('human') || roleLower.includes('people')) {
      return 'People & Culture';
    }
    if (roleLower.includes('finance') || roleLower.includes('cfo')) {
      return 'Finance';
    }
    if (roleLower.includes('legal') || roleLower.includes('counsel')) {
      return 'Legal';
    }
    if (roleLower.includes('chief') || roleLower.includes('executive') || tagCategories.includes('executive')) {
      return 'Executive';
    }
    
    return 'Operations';
  }
}

export default TaggingService;