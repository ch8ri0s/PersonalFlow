/**
 * Contact Methods Manager - Utility functions for syncing contact methods
 * Extracted from ContactDetail.tsx to improve maintainability
 */

import { logger } from '../../utils/logger';

/**
 * Synchronize contact methods for a given contact and method type
 */
// eslint-disable-next-line complexity, sonarjs/cognitive-complexity, max-depth
export const syncContactMethods = async (
  contactId: string,
  methodType: string,
  newValues: string[],
  defaultSubtype: string
): Promise<void> => {
  try {
    // Get existing contact methods of this type
    logger.info(
      `Getting existing ${methodType} methods for contact ${contactId}`
    );
    const existingResult = await window.kg.invoke(
      'contact:getContactMethods',
      { contactId, methodType }
    );
    logger.info(`Existing ${methodType} methods result:`, existingResult);
    const existingMethods = existingResult?.success ? existingResult.data : [];

    // Remove contact methods that are no longer in the new values
    for (const existing of existingMethods) {
      if (!newValues.includes(existing.value)) {
        logger.info(`Removing ${methodType} method:`, existing);
        const removeResult = await window.kg.invoke(
          'contact:removeContactMethod',
          { methodId: existing.id }
        );
        logger.info(`Remove ${methodType} result:`, removeResult);

        if (!removeResult?.success) {
          throw new Error(
            `Failed to remove ${methodType}: ${removeResult?.error || removeResult?.message || 'Unknown error'}`
          );
        }
      }
    }

    // Add new contact methods that don't exist yet
    for (let i = 0; i < newValues.length; i++) {
      // eslint-disable-next-line security/detect-object-injection
      const value = newValues[i];
      const exists = existingMethods.some(
        (existing: any) => existing.value === value
      );

      if (!exists) {
        logger.info(`Adding new ${methodType}:`, {
          value,
          is_primary: i === 0,
        });
        const addResult = await window.kg.invoke(
          'contact:addContactMethod',
          {
            contactId,
            type: methodType,
            subtype: defaultSubtype,
            value: value,
            is_primary: i === 0,
          }
        );
        logger.info(`Add ${methodType} result:`, addResult);

        if (!addResult?.success) {
          throw new Error(
            `Failed to add ${methodType}: ${addResult?.error || addResult?.message || 'Unknown error'}`
          );
        }
      } else {
        // Update existing method priority if needed
        const existingMethod = existingMethods.find(
          (existing: any) => existing.value === value
        );
        const shouldBePrimary = i === 0;

        if (existingMethod && existingMethod.isPrimary !== shouldBePrimary) {
          const updateResult = await window.kg.invoke(
            'contact:updateContactMethod',
            {
              methodId: existingMethod.id,
              updates: {
                is_primary: shouldBePrimary,
              }
            }
          );
          logger.info(`Update ${methodType} priority result:`, updateResult);

          if (!updateResult?.success) {
            throw new Error(
              `Failed to update ${methodType} priority: ${updateResult?.error || updateResult?.message || 'Unknown error'}`
            );
          }
        }
      }
    }
  } catch (error) {
    logger.error(
      `Error syncing ${methodType} methods:`,
      error as Record<string, any> | undefined
    );
    throw error;
  }
};

/**
 * Synchronize contact methods with subtypes (e.g., phone numbers with mobile/work)
 */
// eslint-disable-next-line complexity
export const syncContactMethodsWithSubtype = async (
  contactId: string,
  methodType: string,
  newValues: { value: string; subtype: string }[]
): Promise<void> => {
  try {
    // Get existing contact methods of this type
    const existingResult = await window.kg.invoke(
      'contact:getContactMethods',
      { contactId, methodType }
    );
    const existingMethods = existingResult?.success ? existingResult.data : [];

    // Remove methods that are no longer present
    for (const existing of existingMethods) {
      const stillExists = newValues.some((nv) => nv.value === existing.value);
      if (!stillExists) {
        await window.kg.invoke('contact:removeContactMethod', { methodId: existing.id });
      }
    }

    // Add or update methods
    for (let i = 0; i < newValues.length; i++) {
      // eslint-disable-next-line security/detect-object-injection
      const { value, subtype } = newValues[i];
      const exists = existingMethods.some(
        (existing: any) => existing.value === value
      );

      if (!exists) {
        await window.kg.invoke('contact:addContactMethod', {
          contactId,
          type: methodType,
          subtype: subtype,
          value: value,
          is_primary: i === 0,
        });
      } else {
        // Update existing method priority if needed
        const existingMethod = existingMethods.find(
          (existing: any) => existing.value === value
        );
        const shouldBePrimary = i === 0;

        if (
          existingMethod &&
          (existingMethod.isPrimary !== shouldBePrimary ||
            existingMethod.subtype !== subtype)
        ) {
          await window.kg.invoke(
            'contact:updateContactMethod',
            {
              methodId: existingMethod.id,
              updates: {
                is_primary: shouldBePrimary,
                subtype: subtype,
              }
            }
          );
        }
      }
    }
  } catch (error) {
    logger.error(
      `Error syncing ${methodType} methods with subtype:`,
      error as Record<string, any> | undefined
    );
    throw error;
  }
};
