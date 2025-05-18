import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import { DatabaseService, OrganizationService as OrganizationServiceType, ServiceResult } from '../types/services';
import { Organization } from '../types/database';

export default class OrganizationService implements OrganizationServiceType {
  private db: DatabaseService;
  private initialized = false;

  constructor(db: DatabaseService) {
    this.db = db;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    
    try {
      await this.ensureOrganizationTable();
      this.initialized = true;
      logger.info('Organization service initialized successfully');
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to initialize organization service:', { message: err.message });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('Organization service shut down');
  }

  async getAll(): Promise<Organization[]> {
    try {
      const sql = 'SELECT * FROM organizations ORDER BY name';
      return await this.db.dbAll(sql);
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to get all organizations:', { message: err.message });
      throw error;
    }
  }

  async getById(id: string): Promise<Organization | null> {
    try {
      const sql = 'SELECT * FROM organizations WHERE id = ?';
      const org = await this.db.dbGet(sql, [id]);
      return org || null;
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to get organization by ID:', { message: err.message });
      throw error;
    }
  }

  async getByUser(userId: string): Promise<Organization[]> {
    try {
      const sql = `
        SELECT o.* FROM organizations o
        INNER JOIN user_organizations uo ON o.id = uo.organization_id
        WHERE uo.user_id = ?
        ORDER BY o.name
      `;
      return await this.db.dbAll(sql, [userId]);
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to get organizations by user:', { message: err.message });
      throw error;
    }
  }

  async create(orgData: Partial<Organization>): Promise<ServiceResult<Organization>> {
    try {
      const id = orgData.id || uuidv4();
      const now = new Date().toISOString();
      
      const org: Organization = {
        id,
        name: orgData.name || '',
        domain: orgData.domain || null,
        description: orgData.description || '',
        industry: orgData.industry || '',
        size: orgData.size || '',
        location: orgData.location || '',
        logo: orgData.logo || '',
        website: orgData.website || '',
        linkedin: orgData.linkedin || '',
        twitter: orgData.twitter || '',
        facebook: orgData.facebook || '',
        created_at: now,
        updated_at: now
      };

      const sql = `INSERT INTO organizations (
        id, name, domain, description, industry, size, location, logo,
        website, linkedin, twitter, facebook, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

      await this.db.dbRun(sql, [
        org.id, org.name, org.domain, org.description, org.industry,
        org.size, org.location, org.logo, org.website, org.linkedin,
        org.twitter, org.facebook, org.created_at, org.updated_at
      ]);

      return { success: true, data: org };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to create organization:', { message: err.message });
      return { success: false, error: err.message };
    }
  }

  async update(id: string, orgData: Partial<Organization>): Promise<ServiceResult<Organization>> {
    try {
      const org = await this.getById(id);
      if (!org) {
        return { success: false, error: 'Organization not found' };
      }

      const updates = {
        ...orgData,
        updated_at: new Date().toISOString()
      };

      const fields = Object.keys(updates);
      const values = Object.values(updates);

      const sql = `UPDATE organizations SET ${fields.map(f => `${f} = ?`).join(', ')} WHERE id = ?`;
      await this.db.dbRun(sql, [...values, id]);

      const updatedOrg = await this.getById(id);
      return { success: true, data: updatedOrg! };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to update organization:', { message: err.message });
      return { success: false, error: err.message };
    }
  }

  async delete(id: string): Promise<ServiceResult<boolean>> {
    try {
      const sql = 'DELETE FROM organizations WHERE id = ?';
      const result = await this.db.dbRun(sql, [id]);
      return { success: true, data: result.changes > 0 };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to delete organization:', { message: err.message });
      return { success: false, error: err.message };
    }
  }

  async search(query: string): Promise<Organization[]> {
    try {
      const sql = `
        SELECT * FROM organizations 
        WHERE name LIKE ? OR description LIKE ? OR industry LIKE ?
        ORDER BY name
      `;
      const searchTerm = `%${query}%`;
      return await this.db.dbAll(sql, [searchTerm, searchTerm, searchTerm]);
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to search organizations:', { message: err.message });
      throw error;
    }
  }

  private async ensureOrganizationTable(): Promise<void> {
    const sql = `CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT UNIQUE,
      description TEXT,
      industry TEXT,
      size TEXT,
      location TEXT,
      logo TEXT,
      website TEXT,
      linkedin TEXT,
      twitter TEXT,
      facebook TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`;

    await this.db.dbExec(sql);

    const userOrgSql = `CREATE TABLE IF NOT EXISTS user_organizations (
      user_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, organization_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
    )`;

    await this.db.dbExec(userOrgSql);
  }
}
