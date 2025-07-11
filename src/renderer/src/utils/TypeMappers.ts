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
    // Keep timestamp strings as strings to match Contact interface
    created_at: dbContact.created_at,
    updated_at: dbContact.updated_at,
    user_id: dbContact.id, // Map database id to user_id for UI compatibility
    id: dbContact.id,
    first_name: dbContact.first_name,
    last_name: dbContact.last_name,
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
    // Keep timestamp strings as strings
    ...(created_at && { created_at }),
    ...(updated_at && { updated_at }),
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
    user_id: dbContact.id, // Use the contact ID as user_id for UI compatibility
    created_at: created_at, // Keep as string
    updated_at: updated_at, // Keep as string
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