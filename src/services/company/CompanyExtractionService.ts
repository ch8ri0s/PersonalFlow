// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyExtractionService - LEGACY STUB FOR TEST COMPATIBILITY
 *
 * WARNING: This is a stub implementation to support legacy tests.
 * The actual PersonalFlow architecture uses Knowledge Graph entities,
 * not standalone company services.
 *
 * For production code, use:
 * - EntityCRUDService for company CRUD operations
 * - DeduplicationService with CompanyDeduplicationStrategy
 * - EntitySearchService for company search
 *
 * DO NOT use this service in production code.
 */

import type { DatabaseService } from '../database';

export interface ExtractionResult {
  company_id: string;
  company_name: string;
  domain: string;
  website?: string;
  confidence_score: number;
  created_at: string;
  updated_at: string;
}

export interface EmailSignatureData {
  company_name?: string;
  title?: string;
  phone?: string;
  website?: string;
  address?: string;
}

export interface EmploymentLinkData {
  role?: string;
  department?: string;
  isPrimary?: boolean;
  detectionMethod?: string;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
}

export interface EmploymentLinkResult {
  employment_id: string;
  contact_id: string;
  company_id: string;
  role?: string;
  is_primary: boolean;
  is_current: boolean;
}

/**
 * Stub implementation for legacy test compatibility
 */
export class CompanyExtractionService {
  constructor(private db: DatabaseService) {}

  /**
   * Extract company from email address
   * @deprecated Use EntityCRUDService instead
   */
  async extractFromEmail(email: string): Promise<ExtractionResult | null> {
    if (!email || typeof email !== 'string') {
      throw new Error('Invalid email address');
    }

    // Basic email validation
    if (!email.includes('@')) {
      throw new Error('Invalid email format');
    }

    const [, domain] = email.split('@');
    if (!domain) {
      throw new Error('Invalid email domain');
    }

    // Personal email providers - don't extract
    const personalProviders = [
      'gmail.com',
      'yahoo.com',
      'hotmail.com',
      'outlook.com',
      'icloud.com',
      'protonmail.com',
      'mail.com',
      'aol.com',
    ];

    if (personalProviders.includes(domain.toLowerCase())) {
      return null;
    }

    // Empty/whitespace domains
    if (domain.trim() === '') {
      throw new Error('Invalid email domain');
    }

    // Create stub extraction result
    const companyName = domain
      .split('.')[0]
      .replace(/[-_]/g, ' ')
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');

    return {
      company_id: `company-${Date.now()}`,
      company_name: companyName,
      domain: domain,
      website: `https://${domain}`,
      confidence_score: 0.8,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Extract company from email signature
   * @deprecated Use EntityCRUDService instead
   */
  async extractFromSignature(
    signature: string
  ): Promise<EmailSignatureData | null> {
    if (
      !signature ||
      typeof signature !== 'string' ||
      signature.trim() === ''
    ) {
      return null;
    }

    // Stub implementation
    return {
      company_name: undefined,
      title: undefined,
      phone: undefined,
      website: undefined,
      address: undefined,
    };
  }

  /**
   * Link a contact to a company (create employment relationship)
   * @deprecated Use RelationshipCRUDService instead
   */
  async linkContactToCompany(
    contactId: string,
    companyId: string,
    data: EmploymentLinkData = {}
  ): Promise<EmploymentLinkResult> {
    if (!contactId || !companyId) {
      throw new Error('Contact ID and Company ID are required');
    }

    // Stub implementation - in production this would create a relation in the KG
    const employmentId = `employment-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    return {
      employment_id: employmentId,
      contact_id: contactId,
      company_id: companyId,
      role: data.role,
      is_primary: data.isPrimary ?? false,
      is_current: data.isCurrent ?? true,
    };
  }
}
