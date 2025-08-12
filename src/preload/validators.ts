import { z } from 'zod';
import {
  ContactCreateInputSchema,
  ContactIdParamSchema,
  ContactUpdateArgsSchema,
} from '../contracts/contacts';

export const StrictContactCreateSchema = ContactCreateInputSchema.strict();
export const StrictContactIdSchema = ContactIdParamSchema;
export { ContactUpdateArgsSchema } from '../contracts/contacts';
