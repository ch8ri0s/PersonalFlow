// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types for the UserService and its composed sub-services.
 *
 * Originally declared inline in `UserService.ts`; lifted here when
 * `UserSessionService` was extracted so both files can import the
 * shapes without a circular dependency. UserService.ts re-exports
 * everything for backward compatibility with the helper files in
 * `./helpers/` that already import from `'../UserService'`.
 */
import type { Entity } from './EntityService.types';

export interface UserOptions {
  username: string;
  email: string;
  full_name?: string;
  password_hash?: string;
  avatar_url?: string;
  timezone?: string;
  locale?: string;
  metadata?: Record<string, any>;
}

/**
 * The Settings → Profile update payload (`kg:user:update`, `userUpdateSchema`).
 * `name` is the display name, stored as `properties.full_name` (the entity
 * `name` column is derived from it on update).
 */
export interface UserProfileUpdate {
  name?: string;
  email?: string;
  avatar_url?: string;
  bio?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  location?: string;
  linkedin_url?: string;
  website?: string;
  timezone?: string;
}

/**
 * What `updateUser` merges into the user entity's properties: the account
 * fields plus the Settings → Profile fields (`name` already mapped to
 * `full_name`).
 */
export type UserPropertiesUpdate = Partial<UserOptions> &
  Omit<UserProfileUpdate, 'name'>;

export interface UserEntity extends Entity {
  properties: {
    username: string;
    email: string;
    full_name?: string;
    password_hash?: string;
    avatar_url?: string;
    timezone?: string;
    locale?: string;
    is_active?: boolean;
    last_login_at?: Date;
    email_verified?: boolean;
    two_factor_enabled?: boolean;
    created_at?: Date;
    updated_at?: Date;
    metadata?: Record<string, any>;
  };
}

export interface SessionOptions {
  user_id: string;
  session_token?: string;
  expires_at?: Date;
  metadata?: Record<string, any>;
}

export interface SessionEntity extends Entity {
  properties: {
    user_id: string;
    session_token: string;
    expires_at: Date;
    last_accessed_at?: Date;
    ip_address?: string;
    user_agent?: string;
    is_active?: boolean;
    metadata?: Record<string, any>;
  };
}

export interface AuthResult {
  user: UserEntity;
  session: SessionEntity;
  token: string;
}

export interface UserProfile {
  user: UserEntity;
  preferences: Record<string, any>;
  settings: Record<string, any>;
  consents: Array<{
    consent_type: string;
    granted: boolean;
    granted_at?: Date;
  }>;
  statistics: {
    total_contacts: number;
    total_companies: number;
    total_meetings: number;
    last_activity_at?: Date;
  };
}
