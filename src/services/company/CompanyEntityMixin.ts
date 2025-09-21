/**
 * Shared utility for converting between Company and Entity models
 * This eliminates duplication across all company services
 */

import { Company } from './CompanyService';
import { logger } from '../../utils/logger';

export class CompanyEntityMixin {
  /**
   * Convert entity (from graph model) to Company interface
   */
  protected entityToCompany(entity: any): Company | null {
    if (!entity) return null;
    
    // Handle both properties and metadata columns for compatibility
    // BUG FIX: Safe JSON parsing to prevent runtime errors
    let properties: Record<string, any> = {};
    try {
      properties = JSON.parse(entity.properties || entity.metadata || '{}');
    } catch (error) {
      logger.warn('Invalid JSON in entity properties, using empty object', { 
        entityId: entity.id, 
        rawProperties: entity.properties || entity.metadata,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      properties = {};
    }
    return {
      id: entity.id,
      name: entity.name,
      domain: properties.domain,
      industry: properties.industry,
      sector: properties.sector,
      size: properties.size,
      location: properties.location,
      website: properties.website,
      linkedin: properties.linkedin,
      description: properties.description,
      logo_url: properties.logo_url,
      confidence_score: properties.confidence_score || 1.0,
      ceo: properties.ceo,
      revenue: properties.revenue,
      country: properties.country,
      stock_symbol: properties.stock_symbol,
      employees: properties.employees,
      founded: properties.founded,
      created_at: entity.created_at,
      updated_at: entity.updated_at
    };
  }

  /**
   * Convert Company to entity properties for storage
   */
  protected companyToEntityProperties(company: Partial<Company>): { 
    name: string;
    properties: string;
  } {
    const properties = {
      description: company.description,
      domain: company.domain,
      industry: company.industry,
      sector: company.sector,
      size: company.size,
      location: company.location,
      website: company.website,
      linkedin: company.linkedin,
      logo_url: company.logo_url,
      confidence_score: company.confidence_score || 1.0,
      ceo: company.ceo,
      revenue: company.revenue,
      country: company.country,
      stock_symbol: company.stock_symbol,
      employees: company.employees,
      founded: company.founded
    };

    // Remove undefined values
    Object.keys(properties).forEach(key => {
      if (properties[key as keyof typeof properties] === undefined) {
        delete properties[key as keyof typeof properties];
      }
    });

    return {
      name: company.name || '',
      properties: JSON.stringify(properties)
    };
  }

  /**
   * Get company by ID from entities table
   */
  protected async getCompanyById(db: any, companyId: string): Promise<Company | null> {
    const entity = await db.dbGet(
      'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
      [companyId]
    );
    return this.entityToCompany(entity);
  }

  /**
   * Get all companies from entities table
   */
  protected async getAllCompanies(db: any, orderBy: string = 'name ASC'): Promise<Company[]> {
    // Validate and sanitize orderBy to prevent SQL injection
    const validOrderFields = ['name', 'created_at', 'updated_at', 'id'];
    const validOrderDirections = ['ASC', 'DESC'];
    
    const [field, direction = 'ASC'] = orderBy.split(' ');
    
    if (!validOrderFields.includes(field.toLowerCase()) || !validOrderDirections.includes(direction.toUpperCase())) {
      throw new Error(`Invalid order by clause: ${orderBy}. Must be one of: ${validOrderFields.join(', ')} followed by ASC or DESC`);
    }
    
    // Use parameterized query with safe column/direction whitelist
    // Since ORDER BY doesn't support parameters, we use a safe mapping
    const orderByMap: Record<string, string> = {
      'name ASC': 'name ASC',
      'name DESC': 'name DESC',
      'created_at ASC': 'created_at ASC',
      'created_at DESC': 'created_at DESC',
      'updated_at ASC': 'updated_at ASC', 
      'updated_at DESC': 'updated_at DESC'
    };
    
    const orderByClause = orderByMap[`${field.toLowerCase()} ${direction.toUpperCase()}`] || 'name ASC';
    
    const entities = await db.dbAll(
      `SELECT * FROM entities WHERE type = ? ORDER BY ${orderByClause}`,
      ['Company']
    );
    return entities.map((e: any) => this.entityToCompany(e)).filter(Boolean) as Company[];
  }

  /**
   * Update company entity properties
   */
  protected async updateCompanyEntity(
    db: any, 
    companyId: string, 
    updates: Partial<Company>
  ): Promise<void> {
    // Get current entity
    const entity = await db.dbGet(
      'SELECT properties FROM entities WHERE id = ? AND type = \'Company\'',
      [companyId]
    );
    
    if (!entity) {
      throw new Error(`Company entity not found: ${companyId}`);
    }
    
    // BUG FIX: Safe JSON parsing to prevent runtime errors
    let currentProperties = {};
    try {
      currentProperties = JSON.parse(entity.properties || '{}');
    } catch (error) {
      logger.warn('Invalid JSON in entity properties during update, using empty object', { 
        companyId, 
        rawProperties: entity.properties,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      currentProperties = {};
    }
    
    // Merge updates with current properties
    Object.entries(updates).forEach(([key, value]) => {
      if (key === 'name' || key === 'description') {
        // These go directly on the entity, not in properties
      } else if (value !== undefined) {
        currentProperties[key] = value;
      }
    });
    
    // Update entity
    await db.dbRun(
      `UPDATE entities 
       SET name = ?, properties = ?, updated_at = ? 
       WHERE id = ? AND type = 'Company'`,
      [
        updates.name || entity.name,
        JSON.stringify(currentProperties),
        new Date().toISOString(),
        companyId
      ]
    );
  }

  /**
   * Create new company entity
   */
  protected async createCompanyEntity(
    db: any, 
    companyData: Partial<Company>
  ): Promise<Company> {
    const entityData = this.companyToEntityProperties(companyData);
    const id = companyData.id || require('crypto').randomUUID();
    const now = new Date().toISOString();

    await db.dbRun(
      `INSERT INTO entities 
       (id, type, name, properties, created_at, updated_at)
       VALUES (?, 'Company', ?, ?, ?, ?)`,
      [
        id,
        entityData.name,
        entityData.properties,
        now,
        now
      ]
    );

    // Return the created company
    const createdCompany = await this.getCompanyById(db, id);
    if (createdCompany) {
      return createdCompany;
    }
    
    // Fallback: construct company object manually
    // BUG FIX: Safe JSON parsing to prevent runtime errors
    let parsedProperties: Record<string, any> = {};
    try {
      parsedProperties = JSON.parse(entityData.properties);
    } catch (error) {
      logger.warn('Invalid JSON in entity properties during company creation, using empty object', { 
        entityId: id, 
        rawProperties: entityData.properties,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      parsedProperties = {};
    }
    return {
      id,
      name: entityData.name,
      description: parsedProperties.description,
      created_at: now,
      updated_at: now,
      domain: parsedProperties.domain,
      industry: parsedProperties.industry,
      sector: parsedProperties.sector,
      size: parsedProperties.size,
      location: parsedProperties.location,
      website: parsedProperties.website,
      linkedin: parsedProperties.linkedin,
      logo_url: parsedProperties.logo_url,
      confidence_score: parsedProperties.confidence_score || 1.0,
      ceo: parsedProperties.ceo,
      revenue: parsedProperties.revenue,
      country: parsedProperties.country,
      stock_symbol: parsedProperties.stock_symbol,
      employees: parsedProperties.employees,
      founded: parsedProperties.founded
    } as Company;
  }
}