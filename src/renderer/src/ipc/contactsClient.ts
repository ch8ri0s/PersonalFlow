// SPDX-License-Identifier: EUPL-1.2
import { api } from '../utils/api';
import {
  ContactEvents,
  ContactCreateInputSchema,
  ContactUpdateInputSchema,
  ContactIdParamSchema,
  type ContactCreateInput,
  type ContactUpdateInput,
  type ContactIdParam,
} from '../../../contracts/contacts';
import type { Contact } from '../types/contacts';

// Standard ServiceResult type used across the app
type ServiceResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

export const contactsClient = {
  async create(data: ContactCreateInput): Promise<ServiceResult<Contact>> {
    const parsed = ContactCreateInputSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.create, parsed.data);
  },

  async update(input: ContactUpdateInput): Promise<ServiceResult<Contact>> {
    const parsed = ContactUpdateInputSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.update, parsed.data.id, parsed.data.data);
  },

  async delete(input: ContactIdParam): Promise<ServiceResult<boolean>> {
    const parsed = ContactIdParamSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.delete, parsed.data.id);
  },

  async getById(input: ContactIdParam): Promise<ServiceResult<Contact>> {
    const parsed = ContactIdParamSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.getById, parsed.data.id);
  },

  async getAll(): Promise<ServiceResult<Contact[]>> {
    return api.invoke(ContactEvents.getAll);
  },

  async mergeDuplicate(
    duplicateId: string,
    customMerge?: any
  ): Promise<ServiceResult<Contact>> {
    // light guard
    if (!duplicateId) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.mergeDuplicate, {
      duplicateId,
      customMerge,
    });
  },
};

export default contactsClient;
