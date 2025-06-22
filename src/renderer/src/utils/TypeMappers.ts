import { Contact as DbContact, Organization as DbOrganization } from '../../../types/database';
import { Contact, Organization } from '../types/index';

export function toUIContact(dbContact: DbContact): Contact {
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
  } as Contact;
}

export function toDBContact(uiContact: Partial<Contact>, userId: string): Partial<DbContact> {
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

export const mapContactFromDb = (dbContact: DbContact): Contact => {
  // Extract fields that need special handling
  const {
    created_at,
    updated_at,
    user_id,
    org_id,
    ...rest
  } = dbContact;

  // Create the mapped contact with proper types
  const mappedContact: Contact = {
    id: dbContact.id,
    first_name: dbContact.first_name,
    last_name: dbContact.last_name,
    created_at: new Date(created_at).getTime(),
    updated_at: new Date(updated_at).getTime(),
    email: dbContact.email || undefined,
    phone: dbContact.phone || undefined,
    company: dbContact.company || undefined,
    job_title: dbContact.job_title || undefined,
    notes: dbContact.notes || undefined,
    linkedin: dbContact.linkedin || undefined,
    twitter: dbContact.twitter || undefined,
    website: dbContact.website || undefined,
    tags: dbContact.tags || [],
  };

  return mappedContact;
};

export const mapOrganizationFromDb = (dbOrganization: DbOrganization): Organization => {
  return {
    ...dbOrganization,
    created_at: new Date(dbOrganization.created_at).getTime(),
    updated_at: new Date(dbOrganization.updated_at).getTime(),
    // any other transformations
  };
}; 