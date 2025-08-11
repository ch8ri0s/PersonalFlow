/**
 * Contact-specific validation middlewares using Zod tuple schemas
 */
import {
  ContactCreateArgsSchema,
  ContactUpdateArgsSchema,
  ContactDeleteArgsSchema,
  ContactGetByIdArgsSchema,
  ContactGetAllArgsSchema,
  ContactSearchArgsSchema,
  ContactMergeDuplicateArgsSchema,
  ContactTagArgsSchema,
  ContactUpdateTagsArgsSchema,
} from '../../../contracts/contacts';
import { createValidationMiddleware } from './sharedMiddlewares';

// Create validation middlewares for each contact operation
export const validateContactCreateArgs = createValidationMiddleware(ContactCreateArgsSchema);
export const validateContactUpdateArgs = createValidationMiddleware(ContactUpdateArgsSchema);
export const validateContactDeleteArgs = createValidationMiddleware(ContactDeleteArgsSchema);
export const validateContactGetByIdArgs = createValidationMiddleware(ContactGetByIdArgsSchema);
export const validateContactGetAllArgs = createValidationMiddleware(ContactGetAllArgsSchema);
export const validateContactSearchArgs = createValidationMiddleware(ContactSearchArgsSchema);
export const validateContactMergeDuplicateArgs = createValidationMiddleware(ContactMergeDuplicateArgsSchema);
export const validateContactTagArgs = createValidationMiddleware(ContactTagArgsSchema);
export const validateContactUpdateTagsArgs = createValidationMiddleware(ContactUpdateTagsArgsSchema);

// Export a map for easy lookup by operation
export const contactValidationMiddlewares = {
  create: validateContactCreateArgs,
  update: validateContactUpdateArgs,
  delete: validateContactDeleteArgs,
  getById: validateContactGetByIdArgs,
  getAll: validateContactGetAllArgs,
  search: validateContactSearchArgs,
  mergeDuplicate: validateContactMergeDuplicateArgs,
  addTag: validateContactTagArgs,
  removeTag: validateContactTagArgs,
  getTags: validateContactGetByIdArgs, // Same as getById - just needs contactId
  updateTags: validateContactUpdateTagsArgs,
} as const;

export type ContactValidationOperation = keyof typeof contactValidationMiddlewares;