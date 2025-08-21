/**
 * Contact Handler Types
 * Shared types and interfaces for contact handlers
 */
import { Contact } from '../../../types/database';
import {
  ContactService as ContactServiceInterface,
  ServiceResult,
} from '../../../types/services';

export interface _ContactUpdateData {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  notes?: string[];
  linkedin?: string;
  twitter?: string;
  website?: string;
  description?: string;
  tags?: string[];
  updated_at?: string | number;
  [key: string]: any;
}

// Extended ContactService interface to include missing methods
export interface ExtendedContactService extends ContactServiceInterface {
  addTag: (id: string, tag: string) => Promise<ServiceResult<boolean>>;
  removeTag: (id: string, tag: string) => Promise<ServiceResult<boolean>>;
  getContactTags: (id: string) => Promise<ServiceResult<string[]>>;
  updateLastContacted: (id: string, date?: string) => Promise<ServiceResult<boolean>>;
  update: (
    id: string,
    data: Partial<Contact>
  ) => Promise<ServiceResult<Contact>>;
  addContactAddress: (contactId: string, addressData: any) => Promise<ServiceResult<string>>;
  updateContactAddress: (addressId: string, updates: any) => Promise<ServiceResult<boolean>>;
  removeContactAddress: (addressId: string) => Promise<ServiceResult<boolean>>;
  getContactAddresses: (contactId: string) => Promise<ServiceResult<any[]>>;
  addContactMethod: (
    contactId: string,
    method: any
  ) => Promise<ServiceResult<string>>;
  getContactMethods: (
    contactId: string,
    methodType?: string
  ) => Promise<ServiceResult<any[]>>;
  updateContactMethod: (
    methodId: string,
    updates: any
  ) => Promise<ServiceResult<boolean>>;
  removeContactMethod: (methodId: string) => Promise<ServiceResult<boolean>>;
  // Add missing import method
  import: (
    filePath: string,
    fileType: string,
    options?: any
  ) => Promise<ServiceResult<any>>;
  // Contact intelligence methods
  findDuplicates: (contactId?: string) => Promise<ServiceResult<any[]>>;
  getMergePreview: (contactIds: string[]) => Promise<ServiceResult<any>>;
  mergeDuplicateContacts: (duplicateId: string) => Promise<ServiceResult<any>>;
}
