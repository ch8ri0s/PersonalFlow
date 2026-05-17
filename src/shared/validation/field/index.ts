// SPDX-License-Identifier: EUPL-1.2
export type {
  Field,
  FieldIssue,
  FieldIssueCode,
  FieldOptions,
  FieldResult,
} from './types';

export { SECURITY_LIMITS } from './limits';
export type { SecurityLimitKey } from './limits';

export { Email } from './Email';
export { Phone } from './Phone';
export type { PhoneCheckOptions } from './Phone';
export { Url } from './URL';
export { ContactName } from './ContactName';
export { Text, makeText } from './Text';
export type { TextOptions } from './Text';
export { File, makeFile } from './File';
export type { FileMeta, FileFieldOptions } from './File';

export { isValidEmail, isValidPhone, isValidUrl } from './predicates';
