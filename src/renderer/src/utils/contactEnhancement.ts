/**
 * Contact enhancement utility
 * Delegates to the main process OAuth-based enhancement services
 */
import { Contact, EnhancementResult, Relationship } from '../../../types/database';
import { toast } from 'react-hot-toast';
import { logger } from './logger';

// Define types for enhancement result
export interface EnhancementResponse {
  success: boolean;
  data?: {
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  };
  message?: string;
}

/**
 * Enhance a contact through main process OAuth services
 *
 * @param contactId The ID of the contact to enhance
 * @param contact The contact to enhance
 * @returns Enhancement response with suggested changes
 */
export async function enhanceContact(contactId: string, contact: Contact): Promise<EnhancementResponse> {
  try {
    // All enhancement is handled through the main process with OAuth
    logger.info('[Enhancement] Calling enhanceContact with contact data:', {
      id: contact.id,
      hasFirstName: !!contact.first_name,
      hasLastName: !!contact.last_name,
      hasCompany: !!contact.company
    });

    const result = await window.kg.enhanceContact(contact);

    // Return the result from main process
    if (result && result.success) {
      return result;
    }

    // If main process failed, return error (no fallback for security)
    return {
      success: false,
      message: result?.message || 'Enhancement service not available. Please ensure LinkedIn OAuth is configured.'
    };
  } catch (error) {
    logger.error('Error enhancing contact:', { error });
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Failed to enhance contact. Please check OAuth configuration.'
    };
  }
}

/**
 * Legacy fallback function - DISABLED for security
 * All enhancement must go through OAuth-authenticated services
 *
 * @param contact The contact to enhance
 * @returns Error response indicating fallback is disabled
 */
export async function enhanceContactFallback(contact: Contact): Promise<EnhancementResponse> {
  logger.warn('[Enhancement] Fallback enhancement requested but disabled for security');

  return {
    success: false,
    message: 'Direct enhancement is disabled. Please use OAuth-authenticated LinkedIn integration.'
  };
}