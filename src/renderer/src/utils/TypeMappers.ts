import type { Contact as DBContact } from '../../../types/database';
import type { Contact as UIContact } from '../types';

export function toUIContact(dbContact: DBContact): UIContact {
  const {
    user_id,  // Exclude from UI contact
    org_id,   // Exclude from UI contact
    ...uiFields
  } = dbContact;

  // Convert null values to undefined for UI
  const cleanFields = Object.entries(uiFields).reduce((acc, [key, value]) => ({
    ...acc,
    [key]: value === null ? undefined : value
  }), {});

  return {
    ...cleanFields,
    // Convert timestamp strings to numbers for UI
    created_at: new Date(dbContact.created_at).getTime(),
    updated_at: new Date(dbContact.updated_at).getTime(),
  } as UIContact;
}

export function toDBContact(uiContact: Partial<UIContact>, userId: string): Partial<DBContact> {
  const {
    created_at,
    updated_at,
    full_name, // Remove computed field
    organization, // Remove UI-specific field
    ...dbFields
  } = uiContact;

  return {
    ...dbFields,
    // Add required database fields
    user_id: userId,
    // Convert timestamp numbers to ISO strings for DB
    ...(created_at && { created_at: new Date(created_at).toISOString() }),
    ...(updated_at && { updated_at: new Date(updated_at).toISOString() }),
  };
} 