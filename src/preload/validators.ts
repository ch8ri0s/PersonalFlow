import {
  ContactCreateInputSchema,
  ContactIdParamSchema,
} from '../contracts/contacts';

export const StrictContactCreateSchema = ContactCreateInputSchema.strict();
export const StrictContactIdSchema = ContactIdParamSchema;
export { ContactUpdateArgsSchema } from '../contracts/contacts';
