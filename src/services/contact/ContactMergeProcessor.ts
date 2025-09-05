import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { ContactService } from '../ContactService';
import type { StreamlinedContactData, WorkflowResult, WorkflowOptions } from './StreamlinedContactWorkflow';

/**
 * Handles contact merging operations
 * Merges new contact data with existing duplicate contacts
 */
export class ContactMergeProcessor {
  constructor(private contactService: ContactService) {}

  /**
   * Executes the merge workflow by updating the best matching duplicate
   * with new contact information
   */
  async executeMergeWorkflow(
    contactData: StreamlinedContactData,
    duplicateResult: { possibleDuplicates: any[] },
    options: WorkflowOptions // eslint-disable-line no-unused-vars
  ): Promise<ServiceResult<WorkflowResult>> {
    // Find the highest confidence duplicate
    const bestMatch = duplicateResult.possibleDuplicates.reduce((best, current) => 
      (current.confidence || 0) > (best.confidence || 0) ? current : best
    );

    logger.info('ContactMergeProcessor: Merging with existing contact', { 
      existingContactId: bestMatch.id,
      confidence: bestMatch.confidence 
    });

    try {
      // Update the existing contact with new information
      const updateResult = await this.contactService.updateContact(bestMatch.id, {
        first_name: contactData.firstName,
        last_name: contactData.lastName,
        job_title: contactData.jobTitle || bestMatch.job_title,
        company: contactData.company || bestMatch.company,
        notes: contactData.notes || bestMatch.notes,
        linkedin: contactData.linkedinUrl || bestMatch.linkedin,
        // Merge email and phone arrays
        emails: this.mergeContactMethods(
          contactData.emails || [], 
          bestMatch.emails || []
        ),
        phones: this.mergeContactMethods(
          contactData.phones || [], 
          bestMatch.phones || []
        )
      });

      if (updateResult) {
        logger.info('ContactMergeProcessor: Successfully merged contact', {
          contactId: bestMatch.id,
          updatedFields: Object.keys(contactData).filter(key => contactData[key as keyof StreamlinedContactData])
        });

        return ServiceResultBuilder.success({
          success: true,
          contactId: bestMatch.id,
          isNewContact: false,
          duplicateAction: 'merged'
        });
      }

      return ServiceResultBuilder.error('Failed to merge with existing contact');

    } catch (error: any) {
      logger.error('ContactMergeProcessor: Merge workflow failed', { error });
      return ServiceResultBuilder.error(`Merge workflow failed: ${error.message}`);
    }
  }

  /**
   * Merges contact methods (emails/phones) by combining new and existing
   * while avoiding duplicates
   */
  private mergeContactMethods(newMethods: any[], existingMethods: any[]): any[] {
    const merged = [...existingMethods];
    const existingValues = new Set(existingMethods.map(m => m.value?.toLowerCase()));

    // Add new methods that don't already exist
    for (const newMethod of newMethods) {
      if (newMethod.value && !existingValues.has(newMethod.value.toLowerCase())) {
        merged.push(newMethod);
        existingValues.add(newMethod.value.toLowerCase());
      }
    }

    return merged;
  }

  /**
   * Validates that merge data is properly formatted
   */
  static validateMergeData(contactData: StreamlinedContactData): string[] {
    const errors: string[] = [];

    if (!contactData.firstName?.trim()) {
      errors.push('First name is required for merge');
    }

    if (!contactData.lastName?.trim()) {
      errors.push('Last name is required for merge');
    }

    // Validate emails
    if (contactData.emails?.length) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      contactData.emails.forEach((email, index) => {
        if (email.value && !emailRegex.test(email.value)) {
          errors.push(`Invalid email format at index ${index}: ${email.value}`);
        }
      });
    }

    // Validate phones
    if (contactData.phones?.length) {
      const phoneRegex = /^[+]?[\d\s\-().]+$/;
      contactData.phones.forEach((phone, index) => {
        if (phone.value && !phoneRegex.test(phone.value)) {
          errors.push(`Invalid phone format at index ${index}: ${phone.value}`);
        }
      });
    }

    return errors;
  }
}