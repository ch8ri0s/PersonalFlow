/**
 * Shared utility for converting between Company and Entity models
 * This eliminates duplication across all company services
 */

import { Company } from './CompanyService';
import { logger } from '../../utils/logger';
import { parseCompanyProperties } from '../../utils/jsonValidation';

export class CompanyEntityMixin {
  /**
   * Convert entity (from graph model) to Company interface
   */
  public entityToCompany(entity: any): Company | null {
    if (!entity) return null;
    
    // Handle both properties and metadata columns for compatibility
    // Safe JSON parsing with validation
    const properties = parseCompanyProperties(entity.properties || entity.metadata, {
      context: 'entity to company conversion',
      logErrors: true
    });
    return {
      id: entity.id,
      name: entity.name,
      domain: typeof properties.domain === 'string' ? properties.domain : undefined,
      industry: typeof properties.industry === 'string' ? properties.industry : undefined,
      sector: typeof properties.sector === 'string' ? properties.sector : undefined,
      size: typeof properties.size === 'string' ? properties.size : undefined,
      location: typeof properties.location === 'string' ? properties.location : undefined,
      website: typeof properties.website === 'string' ? properties.website : undefined,
      linkedin: typeof properties.linkedin === 'string' ? properties.linkedin : undefined,
      description: typeof properties.description === 'string' ? properties.description : undefined,
      logo_url: typeof properties.logo_url === 'string' ? properties.logo_url : undefined,
      confidence_score: typeof properties.confidence_score === 'number' ? properties.confidence_score : 1.0,
      ceo: typeof properties.ceo === 'string' ? properties.ceo : undefined,
      revenue: typeof properties.revenue === 'string' ? properties.revenue : undefined,
      country: typeof properties.country === 'string' ? properties.country : undefined,
      stock_symbol: typeof properties.stock_symbol === 'string' ? properties.stock_symbol : undefined,
      employees: typeof properties.employees === 'string' ? properties.employees : undefined,
      founded: typeof properties.founded === 'string' ? properties.founded : undefined,
      created_at: entity.created_at,
      updated_at: entity.updated_at
    };
  }

  /**
   * Convert Company to entity properties for storage
   */
  public companyToEntityProperties(company: Partial<Company>): { 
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
  public async getCompanyById(db: any, companyId: string): Promise<Company | null> {
    const entity = await db.dbGet(
      'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
      [companyId]
    );
    return this.entityToCompany(entity);
  }

  /**
   * Get all companies from entities table
   */
  public async getAllCompanies(db: any, orderBy: string = 'name ASC'): Promise<Company[]> {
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
  public async updateCompanyEntity(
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
    
    // Safe JSON parsing with validation
    const currentProperties = parseCompanyProperties(entity.properties, {
      context: 'company entity update',
      logErrors: true
    });
    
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
  public async createCompanyEntity(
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
    // Safe JSON parsing with validation
    const parsedProperties = parseCompanyProperties(entityData.properties, {
      context: 'company creation from entity',
      logErrors: true
    });
    return {
      id,
      name: entityData.name,
      description: typeof parsedProperties.description === 'string' ? parsedProperties.description : undefined,
      created_at: now,
      updated_at: now,
      domain: typeof parsedProperties.domain === 'string' ? parsedProperties.domain : undefined,
      industry: typeof parsedProperties.industry === 'string' ? parsedProperties.industry : undefined,
      sector: typeof parsedProperties.sector === 'string' ? parsedProperties.sector : undefined,
      size: typeof parsedProperties.size === 'string' ? parsedProperties.size : undefined,
      location: typeof parsedProperties.location === 'string' ? parsedProperties.location : undefined,
      website: typeof parsedProperties.website === 'string' ? parsedProperties.website : undefined,
      linkedin: typeof parsedProperties.linkedin === 'string' ? parsedProperties.linkedin : undefined,
      logo_url: typeof parsedProperties.logo_url === 'string' ? parsedProperties.logo_url : undefined,
      confidence_score: typeof parsedProperties.confidence_score === 'number' ? parsedProperties.confidence_score : 1.0,
      ceo: typeof parsedProperties.ceo === 'string' ? parsedProperties.ceo : undefined,
      revenue: typeof parsedProperties.revenue === 'string' ? parsedProperties.revenue : undefined,
      country: typeof parsedProperties.country === 'string' ? parsedProperties.country : undefined,
      stock_symbol: typeof parsedProperties.stock_symbol === 'string' ? parsedProperties.stock_symbol : undefined,
      employees: typeof parsedProperties.employees === 'string' ? parsedProperties.employees : undefined,
      founded: typeof parsedProperties.founded === 'string' ? parsedProperties.founded : undefined
    } as Company;
  }
}