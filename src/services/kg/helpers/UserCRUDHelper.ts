// SPDX-License-Identifier: EUPL-1.2
/**
 * UserCRUDHelper - Helper functions for user CRUD operations
 * Extracted from UserService to reduce file size
 */

import type {
  UserOptions,
  UserEntity,
  UserPropertiesUpdate,
} from '../UserService.types';

/**
 * Build user entity data for creation
 */
export function buildUserEntityData(options: UserOptions): Record<string, any> {
  const {
    username,
    email,
    full_name,
    password_hash,
    avatar_url,
    timezone,
    locale,
    metadata,
  } = options;

  return {
    username,
    email,
    full_name,
    password_hash,
    avatar_url,
    timezone: timezone || 'UTC',
    locale: locale || 'en',
    is_active: true,
    email_verified: false,
    two_factor_enabled: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    metadata,
  };
}

/**
 * Check if user exists by username or email
 */
export async function checkUserExists(
  username: string,
  email: string,
  findByUsername: (username: string) => Promise<any>,
  findByEmail: (email: string) => Promise<any>
): Promise<void> {
  const existingByUsername = await findByUsername(username);
  if (existingByUsername.data) {
    throw new Error(`User with username '${username}' already exists`);
  }

  const existingByEmail = await findByEmail(email);
  if (existingByEmail.data) {
    throw new Error(`User with email '${email}' already exists`);
  }
}

/**
 * Build user update data
 */
export function buildUserUpdateData(
  existing: UserEntity,
  updates: UserPropertiesUpdate
): Record<string, any> {
  return {
    ...existing.properties,
    ...updates,
    updated_at: new Date().toISOString(),
  };
}
