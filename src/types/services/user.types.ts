// SPDX-License-Identifier: EUPL-1.2
/**
 * User service type definitions.
 */
import type { User } from '../database';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

// User service types
export interface UserService extends BaseService {
  initialize(): Promise<ServiceResult<void>>;
  getCurrentUser(): Promise<ServiceResult<User>>;
  getById(id: string): Promise<ServiceResult<User | null>>;
  create(userData: Partial<User>): Promise<ServiceResult<User>>;
  update(id: string, userData: Partial<User>): Promise<ServiceResult<User>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getOnboardingStatus(): Promise<
    ServiceResult<{ completed: boolean; step: number }>
  >;
  updateOnboardingStatus(
    step: number,
    completed: boolean
  ): Promise<ServiceResult<User>>;
  updateProfile(profileData: Partial<User>): Promise<ServiceResult<User>>;
  setProfilePicture(
    imagePath: string
  ): Promise<ServiceResult<{ path: string }>>;
  getAll(): Promise<ServiceResult<User[]>>;
  updatePreferences(
    preferences: Record<string, any>
  ): Promise<ServiceResult<User>>;
  getPreferences(): Promise<ServiceResult<Record<string, any>>>;
  getPreference(
    key: string,
    defaultValue?: any
  ): Promise<ServiceResult<unknown>>;
  setPreference(key: string, value: any): Promise<ServiceResult<User>>;
  completeOnboarding(): Promise<ServiceResult<User>>;
  shutdown(): Promise<ServiceResult<void>>;
}
