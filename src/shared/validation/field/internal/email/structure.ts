// SPDX-License-Identifier: EUPL-1.2
import { SECURITY_LIMITS } from '../../limits';

const EMAIL_REGEX =
  /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

export interface EmailStructureFailure {
  code: 'length' | 'format';
  message: string;
}

export function checkEmailStructure(
  email: string
): EmailStructureFailure | null {
  if (email.length > SECURITY_LIMITS.MAX_EMAIL_LENGTH) {
    return {
      code: 'length',
      message: `Email address is too long (max ${SECURITY_LIMITS.MAX_EMAIL_LENGTH} characters)`,
    };
  }

  if (!email.includes('@')) {
    return { code: 'format', message: 'Email must contain an @ symbol' };
  }

  if (email.includes('..')) {
    return {
      code: 'format',
      message: 'Email cannot contain consecutive dots',
    };
  }

  const atIndex = email.indexOf('@');
  if (atIndex > SECURITY_LIMITS.MAX_EMAIL_LOCAL_LENGTH) {
    return {
      code: 'length',
      message: `Email local part is too long (max ${SECURITY_LIMITS.MAX_EMAIL_LOCAL_LENGTH} characters before @)`,
    };
  }

  const domain = email.substring(atIndex + 1);
  if (domain.length === 0) {
    return { code: 'format', message: 'Email must have a domain after @' };
  }

  if (!domain.includes('.')) {
    return {
      code: 'format',
      message: 'Email domain must include a TLD (e.g., .com, .org)',
    };
  }

  if (!EMAIL_REGEX.test(email)) {
    return { code: 'format', message: 'Invalid email format' };
  }

  return null;
}
