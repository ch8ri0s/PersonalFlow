import { Organization } from '../types/database';
import { ServiceResult } from '../types/services';
import DatabaseService from './database';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export class OrganizationService {
  private initialized = false;

  constructor(private db: DatabaseService) {}

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Create organizations table
      await this.db.dbExec(`
        CREATE TABLE IF NOT EXISTS organizations (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          domain TEXT,
          description TEXT,
          industry TEXT,
          size TEXT,
          location TEXT,
          logo TEXT,
          website TEXT,
          linkedin TEXT,
          twitter TEXT,
          facebook TEXT,
          user_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);

      // Create user_organizations junction table
      await this.db.dbExec(`
        CREATE TABLE IF NOT EXISTS user_organizations (
          user_id TEXT NOT NULL,
          organization_id TEXT NOT NULL,
          role TEXT,
          created_at TEXT NOT NULL,
          PRIMARY KEY (user_id, organization_id)
        )
      `);

      this.initialized = true;
    } catch (error) {
      logger.error('Failed to initialize OrganizationService', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    // Cleanup if needed
  }

  async create(
    organization: Partial<Organization>
  ): Promise<ServiceResult<Organization>> {
    try {
      const id = organization.id || uuidv4();
      const now = new Date().toISOString();

      const newOrg: Organization = {
        id,
        name: organization.name || '',
        domain: organization.domain ?? undefined,
        description: organization.description ?? undefined,
        industry: organization.industry ?? undefined,
        size: organization.size ?? undefined,
        location: organization.location ?? undefined,
        logo: organization.logo ?? undefined,
        website: organization.website ?? undefined,
        linkedin: organization.linkedin ?? undefined,
        twitter: organization.twitter ?? undefined,
        facebook: organization.facebook ?? undefined,
        user_id: organization.user_id ?? undefined,
        created_at: now,
        updated_at: now,
        ...organization,
      };

      await this.db.dbRun(
        `INSERT INTO organizations (
          id, name, domain, description, industry, size, location,
          logo, website, linkedin, twitter, facebook, user_id,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newOrg.id,
          newOrg.name,
          newOrg.domain,
          newOrg.description,
          newOrg.industry,
          newOrg.size,
          newOrg.location,
          newOrg.logo,
          newOrg.website,
          newOrg.linkedin,
          newOrg.twitter,
          newOrg.facebook,
          newOrg.user_id,
          newOrg.created_at,
          newOrg.updated_at,
        ]
      );

      return { success: true, data: newOrg };
    } catch (error) {
      logger.error('Failed to create organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async update(
    id: string,
    updates: Partial<Organization>
  ): Promise<ServiceResult<Organization>> {
    try {
      const existing = await this.db.dbGet(
        'SELECT * FROM organizations WHERE id = ?',
        [id]
      );

      if (!existing) {
        return { success: false, error: 'Organization not found' };
      }

      const updated = {
        ...existing,
        ...updates,
        id: existing.id, // Preserve original ID
        created_at: existing.created_at, // Preserve creation date
        updated_at: new Date().toISOString(),
      };

      const fields = Object.keys(updates).filter(
        (k) => k !== 'id' && k !== 'created_at'
      );
      if (fields.length === 0) {
        return { success: true, data: existing };
      }

      const setClause = [...fields, 'updated_at']
        .map((f) => `${f} = ?`)
        .join(', ');
      const values = [...fields.map((f) => updated[f]), updated.updated_at, id];

      await this.db.dbRun(
        `UPDATE organizations SET ${setClause} WHERE id = ?`,
        values
      );

      return { success: true, data: updated };
    } catch (error) {
      logger.error('Failed to update organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async delete(id: string): Promise<ServiceResult<void>> {
    try {
      const result = await this.db.dbRun(
        'DELETE FROM organizations WHERE id = ?',
        [id]
      );

      if (result.changes === 0) {
        return { success: false, error: 'Organization not found' };
      }

      return { success: true };
    } catch (error) {
      logger.error('Failed to delete organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async get(id: string): Promise<ServiceResult<Organization>> {
    try {
      const org = await this.db.dbGet(
        'SELECT * FROM organizations WHERE id = ?',
        [id]
      );

      if (!org) {
        return { success: false, error: 'Organization not found' };
      }

      return { success: true, data: org };
    } catch (error) {
      logger.error('Failed to get organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async getAll(userId?: string): Promise<ServiceResult<Organization[]>> {
    try {
      let query = 'SELECT * FROM organizations';
      const params: any[] = [];

      if (userId) {
        query += ' WHERE user_id = ?';
        params.push(userId);
      }

      query += ' ORDER BY name ASC';

      const orgs = await this.db.dbAll(query, params);
      return { success: true, data: orgs };
    } catch (error) {
      logger.error('Failed to get organizations', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async search(query: string): Promise<ServiceResult<Organization[]>> {
    try {
      const searchPattern = `%${query}%`;
      const orgs = await this.db.dbAll(
        `SELECT * FROM organizations 
         WHERE name LIKE ? OR domain LIKE ? OR description LIKE ?
         ORDER BY name ASC`,
        [searchPattern, searchPattern, searchPattern]
      );

      return { success: true, data: orgs };
    } catch (error) {
      logger.error('Failed to search organizations', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async getByDomain(domain: string): Promise<ServiceResult<Organization>> {
    try {
      const org = await this.db.dbGet(
        'SELECT * FROM organizations WHERE domain = ?',
        [domain]
      );

      if (!org) {
        return { success: false, error: 'Organization not found' };
      }

      return { success: true, data: org };
    } catch (error) {
      logger.error('Failed to get organization by domain', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async createOrUpdate(
    organization: Partial<Organization>
  ): Promise<ServiceResult<Organization>> {
    try {
      if (organization.id) {
        const existing = await this.get(organization.id);
        if (existing.success) {
          return this.update(organization.id, organization);
        }
      }

      return this.create(organization);
    } catch (error) {
      logger.error('Failed to create or update organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async addUserToOrganization(
    userId: string,
    organizationId: string,
    role?: string
  ): Promise<ServiceResult<void>> {
    try {
      await this.db.dbRun(
        `INSERT OR REPLACE INTO user_organizations (user_id, organization_id, role, created_at)
         VALUES (?, ?, ?, ?)`,
        [userId, organizationId, role || 'member', new Date().toISOString()]
      );

      return { success: true };
    } catch (error) {
      logger.error('Failed to add user to organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async removeUserFromOrganization(
    userId: string,
    organizationId: string
  ): Promise<ServiceResult<void>> {
    try {
      await this.db.dbRun(
        'DELETE FROM user_organizations WHERE user_id = ? AND organization_id = ?',
        [userId, organizationId]
      );

      return { success: true };
    } catch (error) {
      logger.error('Failed to remove user from organization', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async getUserOrganizations(
    userId: string
  ): Promise<ServiceResult<Organization[]>> {
    try {
      const orgs = await this.db.dbAll(
        `SELECT o.* FROM organizations o
         JOIN user_organizations uo ON o.id = uo.organization_id
         WHERE uo.user_id = ?
         ORDER BY o.name ASC`,
        [userId]
      );

      return { success: true, data: orgs };
    } catch (error) {
      logger.error('Failed to get user organizations', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

export default OrganizationService;
