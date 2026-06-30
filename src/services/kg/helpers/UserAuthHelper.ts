// SPDX-License-Identifier: EUPL-1.2
/**
 * UserAuthHelper - Helper functions for user authentication
 * Extracted from UserService to reduce file size
 */

import bcrypt from 'bcryptjs';
import type {
  UserEntity,
  SessionEntity,
  AuthResult,
} from '../UserService.types';

/**
 * Find user by username or email
 */
export async function findUserForAuth(
  username: string,
  findByUsername: (username: string) => Promise<any>,
  findByEmail: (email: string) => Promise<any>
): Promise<UserEntity | null> {
  let userResult = await findByUsername(username);
  if (!userResult.data) {
    userResult = await findByEmail(username);
  }
  return userResult.data;
}

/**
 * Verify user account is active
 */
export function verifyUserActive(user: UserEntity | null): void {
  if (!user) {
    throw new Error('User not found');
  }

  if (!user.properties.is_active) {
    throw new Error('User account is inactive');
  }
}

/**
 * Verify password hash
 */
export async function verifyPassword(
  password: string,
  passwordHash: string | undefined
): Promise<void> {
  if (!passwordHash) {
    throw new Error('Invalid credentials');
  }

  const isValidPassword = await bcrypt.compare(password, passwordHash);
  if (!isValidPassword) {
    throw new Error('Invalid credentials');
  }
}

/**
 * Build authentication result
 */
export function buildAuthResult(
  user: UserEntity,
  session: SessionEntity
): AuthResult {
  return {
    user,
    session,
    token: session.properties.session_token,
  };
}

/**
 * Update user last login time
 */
export function buildLoginUpdate(user: UserEntity): Record<string, any> {
  return {
    ...user.properties.metadata,
    last_login_at: new Date().toISOString(),
  };
}
