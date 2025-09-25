import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
// WorkflowStepData type - was in deleted ContactWorkflowOrchestrator
interface WorkflowStepData {
  contact: any;
  companyData?: any;
  [key: string]: any;
}

/**
 * Validator for contact workflow data
 * Extracted from ContactWorkflowOrchestrator to follow Single Responsibility Principle
 */
export class ContactValidator {
  /**
   * Validate workflow data before processing
   */
  async validateWorkflowData(workflowData: WorkflowStepData): Promise<ServiceResult<void>> {
    if (!workflowData.information) {
      return ServiceResultBuilder.error('Information step data is required');
    }

    const { firstName, lastName, emails = [] } = workflowData.information;
    if (!firstName?.trim() || !lastName?.trim()) {
      return ServiceResultBuilder.error('First name and last name are required');
    }

    // Email is optional - validate format if provided
    if (emails && emails.length > 0) {
      const validEmails = emails.filter(e => e.value?.trim());
      const invalidEmails = validEmails.filter(e => 
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.value)
      );
      
      if (invalidEmails.length > 0) {
        return ServiceResultBuilder.error('Please provide valid email addresses');
      }
    }

    return ServiceResultBuilder.success(undefined as any);
  }

  /**
   * Validate contact information data
   */
  validateContactInformation(informationData: WorkflowStepData['information']): ServiceResult<void> {
    if (!informationData) {
      return ServiceResultBuilder.error('Contact information is required');
    }

    if (!informationData.firstName?.trim()) {
      return ServiceResultBuilder.error('First name is required');
    }

    if (!informationData.lastName?.trim()) {
      return ServiceResultBuilder.error('Last name is required');
    }

    // Validate emails if provided
    if (informationData.emails?.length) {
      const emailValidation = this.validateEmails(informationData.emails);
      if (!emailValidation.success) {
        return emailValidation;
      }
    }

    // Validate phones if provided
    if (informationData.phones?.length) {
      const phoneValidation = this.validatePhones(informationData.phones);
      if (!phoneValidation.success) {
        return phoneValidation;
      }
    }

    return ServiceResultBuilder.success(undefined as any);
  }

  /**
   * Validate email format
   */
  private validateEmails(emails: Array<{ value: string; isPrimary?: boolean }>): ServiceResult<void> {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    
    for (const email of emails) {
      if (!email.value?.trim()) {
        return ServiceResultBuilder.error('Email address cannot be empty');
      }
      
      if (!emailRegex.test(email.value)) {
        return ServiceResultBuilder.error(`Invalid email format: ${email.value}`);
      }
    }

    return ServiceResultBuilder.success(undefined as any);
  }

  /**
   * Validate phone format
   */
  private validatePhones(
    phones: Array<{ value: string; isPrimary?: boolean; type?: string }>
  ): ServiceResult<void> {
    const phoneRegex = /^[\+]?[\d\s\-\(\)\.]+$/;
    
    for (const phone of phones) {
      if (!phone.value?.trim()) {
        return ServiceResultBuilder.error('Phone number cannot be empty');
      }
      
      // Basic phone number validation (allows various formats)
      if (!phoneRegex.test(phone.value)) {
        return ServiceResultBuilder.error(`Invalid phone format: ${phone.value}`);
      }

      // Check minimum length (at least 7 digits for valid phone numbers)
      const digitsOnly = phone.value.replace(/\D/g, '');
      if (digitsOnly.length < 7) {
        return ServiceResultBuilder.error(`Phone number too short: ${phone.value}`);
      }
    }

    return ServiceResultBuilder.success(undefined as any);
  }

  /**
   * Validate company data
   */
  validateCompanyData(companyData: WorkflowStepData['company']): ServiceResult<void> {
    if (!companyData?.company) {
      return ServiceResultBuilder.error('Company data is required');
    }

    if (!companyData.company.name?.trim()) {
      return ServiceResultBuilder.error('Company name is required');
    }

    // Validate employment data if provided
    if (companyData.employment) {
      if (!companyData.employment.title?.trim()) {
        return ServiceResultBuilder.error('Job title is required when providing employment information');
      }

      // Validate dates if provided
      if (companyData.employment.startDate) {
        const startDate = new Date(companyData.employment.startDate);
        if (isNaN(startDate.getTime())) {
          return ServiceResultBuilder.error('Invalid start date format');
        }
      }

      if (companyData.employment.endDate) {
        const endDate = new Date(companyData.employment.endDate);
        if (isNaN(endDate.getTime())) {
          return ServiceResultBuilder.error('Invalid end date format');
        }

        // Check that end date is after start date
        if (companyData.employment.startDate) {
          const startDate = new Date(companyData.employment.startDate);
          if (endDate <= startDate) {
            return ServiceResultBuilder.error('End date must be after start date');
          }
        }
      }
    }

    return ServiceResultBuilder.success(undefined as any);
  }

  /**
   * Validate deduplication data
   */
  validateDeduplicationData(deduplicationData: WorkflowStepData['deduplication']): ServiceResult<void> {
    if (!deduplicationData) {
      return ServiceResultBuilder.success(undefined as any);
    }

    if (deduplicationData.action === 'merge' && !deduplicationData.contactId) {
      return ServiceResultBuilder.error('Contact ID is required for merge action');
    }

    if (deduplicationData.confidence !== undefined && 
        (deduplicationData.confidence < 0 || deduplicationData.confidence > 100)) {
      return ServiceResultBuilder.error('Confidence score must be between 0 and 100');
    }

    return ServiceResultBuilder.success(undefined as any);
  }
}