// SPDX-License-Identifier: EUPL-1.2
/**
 * Boolean predicates derived from {@link Field.check}.
 *
 * Lives separately from the Field modules to preserve the minimal 2-entry-
 * point interface contract — callers wanting a rich `FieldResult<T>` use
 * `Field.check`; callers wanting a one-shot boolean import from here.
 */
import type { CountryCode } from 'libphonenumber-js';

import { Email } from './Email';
import { Phone } from './Phone';
import { Url } from './URL';

export const isValidEmail = (input: unknown): boolean =>
  Email.check(input, { required: true }).ok;

export const isValidPhone = (
  input: unknown,
  defaultCountry?: CountryCode
): boolean => Phone.check(input, { required: true, defaultCountry }).ok;

export const isValidUrl = (input: unknown): boolean =>
  Url.check(input, { required: true }).ok;
