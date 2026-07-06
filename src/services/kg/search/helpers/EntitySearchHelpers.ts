// SPDX-License-Identifier: EUPL-1.2
import type { Entity, EntityType } from '../../EntityService.types';
import type { RequestContext } from '../../../../types/RequestContext';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

/**
 * Helper methods for EntitySearchService to reduce file size
 */
export class EntitySearchHelpers {
  /**
   * Find phone entities by original and normalized phone numbers
   */
  static async findPhoneEntities(
    phone: string,
    context: RequestContext,
    findByPropertyFn: (
      type: EntityType,
      path: string,
      value: string,
      ctx: RequestContext
    ) => Promise<ServiceResult<Entity[]>>
  ): Promise<Entity[]> {
    const phoneEntities = await findByPropertyFn(
      'Phone' as EntityType,
      'number',
      phone,
      context
    );
    const contactsWithPhone = await findByPropertyFn(
      'Contact' as EntityType,
      'phone',
      phone,
      context
    );

    return [...(phoneEntities.data || []), ...(contactsWithPhone.data || [])];
  }

  /**
   * Find phone entities using normalized phone number
   */
  static async findNormalizedPhoneEntities(
    originalPhone: string,
    normalizedPhone: string,
    context: RequestContext,
    findByPropertyFn: (
      type: EntityType,
      path: string,
      value: string,
      ctx: RequestContext
    ) => Promise<ServiceResult<Entity[]>>
  ): Promise<Entity[]> {
    if (normalizedPhone === originalPhone) {
      return [];
    }

    const normalizedPhoneEntities = await findByPropertyFn(
      'Phone' as EntityType,
      'number',
      normalizedPhone,
      context
    );
    const normalizedContactsWithPhone = await findByPropertyFn(
      'Contact' as EntityType,
      'phone',
      normalizedPhone,
      context
    );

    return [
      ...(normalizedPhoneEntities.data || []),
      ...(normalizedContactsWithPhone.data || []),
    ];
  }

  /**
   * Remove duplicate entities from an array
   */
  static deduplicateEntities(entities: Entity[]): Entity[] {
    return entities.filter(
      (entity, index, self) =>
        index === self.findIndex((e) => e.id === entity.id)
    );
  }

  /**
   * Parse properties from database row
   */
  static parseRowProperties(row: any): Record<string, any> {
    return JSON.parse(row.properties || '{}');
  }

  /**
   * Validate property path to prevent SQL injection
   */
  static validatePropertyPath(propertyPath: string): string {
    const sanitized = propertyPath.replace(/[^a-zA-Z0-9_.-]/g, '');
    if (sanitized !== propertyPath) {
      throw new Error('Invalid property path: contains illegal characters');
    }
    return sanitized;
  }

  /**
   * Navigate through a nested property path
   */
  static navigatePropertyPath(
    properties: Record<string, any>,
    path: string
  ): any {
    const pathParts = path.split('.');
    let currentValue: any = properties;

    for (const part of pathParts) {
      if (currentValue === null || currentValue === undefined) {
        return undefined;
      }
      currentValue = currentValue[part];
    }

    return currentValue;
  }
}
