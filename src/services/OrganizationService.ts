import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import { DatabaseService } from '../types/services';

interface Organization {
  id: string;
  name: string;
  domain: string | null;
  description: string;
  industry: string;
  size: string;
  location: string;
  logo: string;
  website: string;
  linkedin: string;
  twitter: string;
  facebook: string;
  created_at: string;
  updated_at: string;
}

interface OrganizationData {
  id?: string;
  name?: string;
  domain?: string | null;
  description?: string;
  industry?: string;
  size?: string;
  location?: string;
  logo?: string;
  website?: string;
  linkedin?: string;
  twitter?: string;
  facebook?: string;
  createdAt?: string;
  updatedAt?: string;
}

class OrganizationService {
  private db: DatabaseService;
  private initialized: boolean;
  private tableName: string;

  /**
   * Create a new OrganizationService instance
   * @param databaseService - The database service
   */
  constructor(databaseService: DatabaseService) {
    this.db = databaseService;
    this.initialized = false;
    this.tableName = 'organizations';
  }

  /**
   * Initialize the organization service
   * @returns Initialization success status
   */
  async initialize(): Promise<boolean> {
    if (this.initialized) return true;
    
    try {
      // Create organizations table if it doesn't exist
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS ${this.tableName} (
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
        )
      `);
      
      this.initialized = true;
      logger.info('OrganizationService initialized successfully');
      return true;
    } catch (error) {
      logger.error('Error initializing OrganizationService:', { error });
      return false;
    }
  }

  /**
   * Shutdown the organization service
   * @returns Shutdown success status
   */
  async shutdown(): Promise<boolean> {
    try {
      // Release any resources held by the service
      this.initialized = false;
      
      // Log the successful shutdown
      logger.info('OrganizationService shut down successfully');
      return true;
    } catch (error) {
      logger.error('Error shutting down OrganizationService:', { error });
      return false;
    }
  }

  /**
   * Create a new organization
   * @param organizationData - Organization data to create
   * @returns Created organization
   */
  async createOrganization(organizationData: OrganizationData): Promise<Organization> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const organization: Organization = {
      id: organizationData.id || uuidv4(),
      name: organizationData.name || '',
      domain: organizationData.domain || null,
      description: organizationData.description || '',
      industry: organizationData.industry || '',
      size: organizationData.size || '',
      location: organizationData.location || '',
      logo: organizationData.logo || '',
      website: organizationData.website || '',
      linkedin: organizationData.linkedin || '',
      twitter: organizationData.twitter || '',
      facebook: organizationData.facebook || '',
      created_at: organizationData.createdAt || new Date().toISOString(),
      updated_at: organizationData.updatedAt || new Date().toISOString()
    };
    
    const keys = Object.keys(organization);
    const placeholders = keys.map(() => '?').join(', ');
    const values = keys.map(key => organization[key as keyof Organization]);
    
    const sql = `INSERT INTO ${this.tableName} (${keys.join(', ')}) VALUES (${placeholders})`;
    
    await this.db.dbRun(sql, values);
    
    return organization;
  }

  /**
   * Get an organization by ID
   * @param id - Organization ID
   * @returns Organization data or null if not found
   */
  async getOrganization(id: string): Promise<Organization | null> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const sql = `SELECT * FROM ${this.tableName} WHERE id = ?`;
    
    try {
      const organization = await this.db.dbGet(sql, [id]);
      return organization || null;
    } catch (error) {
      logger.error(`Error getting organization ${id}:`, { error });
      return null;
    }
  }

  /**
   * Get an organization by domain
   * @param domain - Organization domain
   * @returns Organization data or null if not found
   */
  async getOrganizationByDomain(domain: string): Promise<Organization | null> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const sql = `SELECT * FROM ${this.tableName} WHERE domain = ?`;
    
    try {
      const organization = await this.db.dbGet(sql, [domain]);
      return organization || null;
    } catch (error) {
      logger.error(`Error getting organization by domain ${domain}:`, { error });
      return null;
    }
  }

  /**
   * Get all organizations (to match interface definition)
   * @returns Array of organizations
   */
  async getAll(): Promise<Organization[]> {
    return this.getAllOrganizations();
  }

  /**
   * Get all organizations
   * @returns Array of organizations
   */
  async getAllOrganizations(): Promise<Organization[]> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const sql = `SELECT * FROM ${this.tableName} ORDER BY name ASC`;
    
    try {
      const organizations = await this.db.dbAll(sql);
      return organizations || [];
    } catch (error) {
      logger.error('Error getting all organizations:', { error });
      return [];
    }
  }

  /**
   * Update an organization
   * @param id - Organization ID
   * @param organizationData - Updated organization data
   * @returns Updated organization or null if failed
   */
  async updateOrganization(id: string, organizationData: OrganizationData): Promise<Organization | null> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    try {
      // Get current organization
      const currentOrganization = await this.getOrganization(id);
      
      if (!currentOrganization) {
        throw new Error(`Organization with ID ${id} not found`);
      }
      
      // Merge with updates
      const organization = {
        ...currentOrganization,
        ...organizationData,
        id, // Ensure ID doesn't change
        updated_at: new Date().toISOString()
      };
      
      // Prepare SQL
      const keys = Object.keys(organization).filter(key => key !== 'id');
      const setClause = keys.map(key => `${key} = ?`).join(', ');
      const values = keys.map(key => organization[key as keyof Organization]);
      values.push(id); // Add ID for WHERE clause
      
      const sql = `UPDATE ${this.tableName} SET ${setClause} WHERE id = ?`;
      
      await this.db.dbRun(sql, values);
      
      return organization;
    } catch (error) {
      logger.error(`Error updating organization ${id}:`, { error });
      return null;
    }
  }

  /**
   * Delete an organization
   * @param id - Organization ID
   * @returns Success status
   */
  async deleteOrganization(id: string): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    try {
      const sql = `DELETE FROM ${this.tableName} WHERE id = ?`;
      await this.db.dbRun(sql, [id]);
      return true;
    } catch (error) {
      logger.error(`Error deleting organization ${id}:`, { error });
      return false;
    }
  }

  /**
   * Search organizations by name or domain
   * @param query - Search query
   * @returns Array of matching organizations
   */
  async searchOrganizations(query: string): Promise<Organization[]> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const searchTerm = `%${query}%`;
    
    const sql = `
      SELECT * FROM ${this.tableName} 
      WHERE name LIKE ? OR domain LIKE ? OR industry LIKE ? OR location LIKE ?
      ORDER BY name ASC
    `;
    
    try {
      const organizations = await this.db.dbAll(sql, [searchTerm, searchTerm, searchTerm, searchTerm]);
      return organizations || [];
    } catch (error) {
      logger.error(`Error searching organizations for "${query}":`, { error });
      return [];
    }
  }
}

export default OrganizationService; 