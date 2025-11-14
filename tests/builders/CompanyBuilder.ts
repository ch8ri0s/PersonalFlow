/**
 * CompanyBuilder - Test data builder for Company entities
 *
 * Provides fluent API for creating Company entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple company
 * const company = new CompanyBuilder()
 *   .withName('Acme Corp')
 *   .build();
 *
 * @example
 * // Company with all fields
 * const company = new CompanyBuilder()
 *   .withName('TechStart Inc')
 *   .withIndustry('Software')
 *   .withSize('50-200')
 *   .withLocation('San Francisco', 'USA')
 *   .withWebsite('https://techstart.com')
 *   .withDescription('Leading AI startup')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class CompanyBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Company';
  private name?: string;
  private data: Record<string, any> = {
    name: 'Test Company',
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set company name
   */
  withName(name: string): this {
    this.data.name = name;
    return this;
  }

  /**
   * Set company industry
   */
  withIndustry(industry: string): this {
    this.data.industry = industry;
    return this;
  }

  /**
   * Set company size (e.g., '1-10', '50-200', '1000+')
   */
  withSize(size: string): this {
    this.data.size = size;
    return this;
  }

  /**
   * Set company employee count
   */
  withEmployeeCount(count: number): this {
    this.data.employee_count = count;
    return this;
  }

  /**
   * Set company location
   */
  withLocation(city?: string, country?: string): this {
    if (city) this.data.city = city;
    if (country) this.data.country = country;
    return this;
  }

  /**
   * Set company headquarters address
   */
  withAddress(address: string): this {
    this.data.address = address;
    return this;
  }

  /**
   * Set company website
   */
  withWebsite(website: string): this {
    this.data.website = website;
    return this;
  }

  /**
   * Set company description
   */
  withDescription(description: string): this {
    this.data.description = description;
    return this;
  }

  /**
   * Set company LinkedIn URL
   */
  withLinkedIn(url: string): this {
    this.data.linkedin_url = url;
    return this;
  }

  /**
   * Set company founding year
   */
  withFounded(year: number): this {
    this.data.founded_year = year;
    return this;
  }

  /**
   * Set company type (e.g., 'Private', 'Public', 'Non-Profit')
   */
  withType(type: string): this {
    this.data.company_type = type;
    return this;
  }

  /**
   * Set company revenue
   */
  withRevenue(revenue: string): this {
    this.data.revenue = revenue;
    return this;
  }

  /**
   * Set company specialties
   */
  withSpecialties(specialties: string[]): this {
    this.data.specialties = specialties;
    return this;
  }

  /**
   * Set parent company ID (for subsidiaries)
   */
  withParentCompany(parentId: string): this {
    this.data.parent_company_id = parentId;
    return this;
  }

  /**
   * Set company stock ticker
   */
  withTicker(ticker: string): this {
    this.data.stock_ticker = ticker;
    return this;
  }

  /**
   * Set company phone number
   */
  withPhone(phone: string): this {
    this.data.phone = phone;
    return this;
  }

  /**
   * Set company email
   */
  withEmail(email: string): this {
    this.data.email = email;
    return this;
  }

  /**
   * Set company tags
   */
  withTags(tags: string[]): this {
    this.data.tags = tags;
    return this;
  }

  /**
   * Set confidence score (0-1)
   */
  withConfidence(confidence: number): this {
    this.confidence = Math.max(0, Math.min(1, confidence));
    return this;
  }

  /**
   * Set source of company data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this company
   */
  withUserId(userId: string): this {
    this.userId = userId;
    return this;
  }

  /**
   * Set custom entity ID (useful for relationships)
   */
  withId(id: string): this {
    this.id = id;
    return this;
  }

  /**
   * Set custom property
   */
  withProperty(key: string, value: any): this {
    this.data[key] = value;
    return this;
  }

  /**
   * Set multiple custom properties
   */
  withProperties(properties: Record<string, any>): this {
    this.data = { ...this.data, ...properties };
    return this;
  }

  /**
   * Build the CreateEntityOptions object
   */
  build(): CreateEntityOptions {
    return {
      type: this.type,
      name: this.name,
      data: this.data,
      confidence: this.confidence,
      source: this.source,
      userId: this.userId,
    };
  }

  /**
   * Build entity data only (for direct entity creation)
   */
  buildData(): Record<string, any> {
    return { ...this.data };
  }

  /**
   * Build with explicit name override
   */
  buildWithName(name: string): CreateEntityOptions {
    return {
      ...this.build(),
      name,
    };
  }
}

/**
 * Quick helper for creating default company
 */
export function createTestCompany(overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new CompanyBuilder();
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const company = builder.build();
  return { ...company, ...overrides };
}
