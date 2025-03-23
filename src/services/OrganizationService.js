/**
 * OrganizationService.js
 * Service for managing organization data
 */

const { v4: uuidv4 } = require('uuid');

class OrganizationService {
  /**
   * Create a new OrganizationService instance
   * @param {Object} databaseService - The database service
   */
  constructor(databaseService) {
    this.db = databaseService;
    this.initialized = false;
    this.tableName = 'organizations';
  }

  /**
   * Initialize the organization service
   * @returns {Promise<boolean>} - Initialization success status
   */
  async initialize() {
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
      console.log('OrganizationService initialized successfully');
      return true;
    } catch (error) {
      console.error('Failed to initialize OrganizationService:', error);
      return false;
    }
  }

  /**
   * Create a new organization
   * @param {Object} organizationData - Organization data to create
   * @returns {Promise<Object>} - Created organization
   */
  async createOrganization(organizationData) {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const organization = {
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
    const values = keys.map(key => organization[key]);
    
    const sql = `INSERT INTO ${this.tableName} (${keys.join(', ')}) VALUES (${placeholders})`;
    
    await this.db.dbRun(sql, values);
    
    return organization;
  }

  /**
   * Get an organization by ID
   * @param {string} id - Organization ID
   * @returns {Promise<Object|null>} - Organization data or null if not found
   */
  async getOrganization(id) {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const sql = `SELECT * FROM ${this.tableName} WHERE id = ?`;
    
    try {
      const organization = await this.db.dbGet(sql, [id]);
      return organization || null;
    } catch (error) {
      console.error(`Error getting organization ${id}:`, error);
      return null;
    }
  }

  /**
   * Get an organization by domain
   * @param {string} domain - Organization domain
   * @returns {Promise<Object|null>} - Organization data or null if not found
   */
  async getOrganizationByDomain(domain) {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const sql = `SELECT * FROM ${this.tableName} WHERE domain = ?`;
    
    try {
      const organization = await this.db.dbGet(sql, [domain]);
      return organization || null;
    } catch (error) {
      console.error(`Error getting organization by domain ${domain}:`, error);
      return null;
    }
  }

  /**
   * Get all organizations
   * @returns {Promise<Array>} - Array of organizations
   */
  async getAllOrganizations() {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const sql = `SELECT * FROM ${this.tableName} ORDER BY name ASC`;
    
    try {
      const organizations = await this.db.dbAll(sql);
      return organizations || [];
    } catch (error) {
      console.error('Error getting all organizations:', error);
      return [];
    }
  }

  /**
   * Update an organization
   * @param {string} id - Organization ID
   * @param {Object} organizationData - Updated organization data
   * @returns {Promise<Object|null>} - Updated organization or null if failed
   */
  async updateOrganization(id, organizationData) {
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
      const values = keys.map(key => organization[key]);
      values.push(id); // Add ID for WHERE clause
      
      const sql = `UPDATE ${this.tableName} SET ${setClause} WHERE id = ?`;
      
      await this.db.dbRun(sql, values);
      
      return organization;
    } catch (error) {
      console.error(`Error updating organization ${id}:`, error);
      return null;
    }
  }

  /**
   * Delete an organization
   * @param {string} id - Organization ID
   * @returns {Promise<boolean>} - Success status
   */
  async deleteOrganization(id) {
    if (!this.initialized) {
      await this.initialize();
    }
    
    try {
      const sql = `DELETE FROM ${this.tableName} WHERE id = ?`;
      await this.db.dbRun(sql, [id]);
      return true;
    } catch (error) {
      console.error(`Error deleting organization ${id}:`, error);
      return false;
    }
  }

  /**
   * Search organizations by name or domain
   * @param {string} query - Search query
   * @returns {Promise<Array>} - Array of matching organizations
   */
  async searchOrganizations(query) {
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
      console.error(`Error searching organizations for "${query}":`, error);
      return [];
    }
  }
}

module.exports = OrganizationService; 