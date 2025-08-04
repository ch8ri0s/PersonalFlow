/**
 * User profile IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to user profiles and onboarding using HandlerFactory
 */
import { IpcMain } from 'electron';
import { logger, logError } from '../../utils/logger';
import { UserService } from '../../types/services';
import { User } from '../../types/database';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory, EntityConfig } from './UnifiedHandlerFactory';

interface UserResponse<T = User> {
  success: boolean;
  data?: T;
  message?: string;
}

interface OnboardingStatus {
  completed: boolean;
  step: number;
  currentStep: string;
  steps: {
    [key: string]: {
      completed: boolean;
      date: string | null;
    };
  };
}

// Extend UserService interface with methods used in handlers  
interface ExtendedUserService extends UserService {
  getOnboardingStatus(): Promise<{ completed: boolean; step: number }>;
  updateOnboardingStatus(step: number, completed: boolean): Promise<User>;
  updateProfile(profileData: Partial<User>): Promise<User>;
  setProfilePicture(imagePath: string): Promise<{ path: string }>;
  getAll(): Promise<User[]>;
}

/**
 * User validation functions
 */
const validateUserCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Require at least username and email
  if (!data.username || typeof data.username !== 'string') return false;
  if (!data.email || typeof data.email !== 'string') return false;
  
  return true;
};

const validateUserUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // At least one field must be provided for update
  const updateableFields = [
    'username', 'email', 'name', 'language', 'avatar_url',
    'preferences', 'onboarding_completed', 'onboarding_step'
  ];
  
  return updateableFields.some(field => field in data);
};

export const USER_EVENTS = {
  CREATE: 'user:create',
  UPDATE: 'user:update',
  DELETE: 'user:delete',
  GET_ALL: 'user:getAll',
  GET_BY_ID: 'user:getById',
  GET_CURRENT: 'user:getCurrent',
  UPDATE_PROFILE: 'user:updateProfile',
  SET_PROFILE_PICTURE: 'user:setProfilePicture',
  GET_ONBOARDING_STATUS: 'user:getOnboardingStatus',
  UPDATE_ONBOARDING_STATUS: 'user:updateOnboardingStatus',
  UPDATE_PREFERENCES: 'user:updatePreferences'
};

/**
 * Register all user-related IPC handlers using HandlerFactory pattern
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services instance containing userService
 * @returns Array of registered event names
 */
export function registerUserHandlers(
  ipcMain: IpcMain,
  services: Services | { userService: ExtendedUserService }
): string[] {
  const userService = services.userService as ExtendedUserService;
  const registeredEvents: string[] = [];

  if (!userService) {
    throw new Error('User service is required');
  }

  try {
    // Configuration for user entity
    const userConfig: EntityConfig = {
      entityName: 'User',
      eventPrefix: 'user',
      requiredCreateFields: ['username', 'email'],
      validateCreate: validateUserCreate,
      validateUpdate: validateUserUpdate
    };

    // Create standard CRUD handlers
    const crudEvents = HandlerFactory.createCrudHandlers<User>(
      ipcMain,
      userService,
      userConfig
    );
    registeredEvents.push(...crudEvents);

    // Create user-specific custom handlers

    // GET_CURRENT handler
    const getCurrentEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      USER_EVENTS.GET_CURRENT,
      () => {
        logger.debug('Getting current user');
        return userService.getCurrentUser();
      },
      {
        context: 'User Handler',
        operation: 'Get Current User'
      }
    );
    registeredEvents.push(getCurrentEvent);

    // UPDATE_PROFILE handler
    const updateProfileEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      USER_EVENTS.UPDATE_PROFILE,
      (profileData: Partial<User>) => {
        logger.info('Updating user profile:', profileData);
        return userService.updateProfile(profileData);
      },
      {
        context: 'User Handler',
        operation: 'Update User Profile',
        requiredParams: ['profileData'],
        validateParams: (args) => {
          const [profileData] = args;
          return profileData && typeof profileData === 'object';
        }
      }
    );
    registeredEvents.push(updateProfileEvent);

    // SET_PROFILE_PICTURE handler
    const setProfilePictureEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      USER_EVENTS.SET_PROFILE_PICTURE,
      (imagePath: string) => {
        logger.info('Setting profile picture:', { imagePath });
        return userService.setProfilePicture(imagePath);
      },
      {
        context: 'User Handler',
        operation: 'Set Profile Picture',
        requiredParams: ['imagePath'],
        validateParams: (args) => {
          const [imagePath] = args;
          return typeof imagePath === 'string' && imagePath.length > 0;
        }
      }
    );
    registeredEvents.push(setProfilePictureEvent);

    // GET_ONBOARDING_STATUS handler
    const getOnboardingStatusEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      USER_EVENTS.GET_ONBOARDING_STATUS,
      () => {
        logger.debug('Getting onboarding status');
        return userService.getOnboardingStatus();
      },
      {
        context: 'User Handler',
        operation: 'Get Onboarding Status'
      }
    );
    registeredEvents.push(getOnboardingStatusEvent);

    // UPDATE_ONBOARDING_STATUS handler
    const updateOnboardingStatusEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      USER_EVENTS.UPDATE_ONBOARDING_STATUS,
      (step: number, completed: boolean) => {
        logger.info('Updating onboarding status:', { step, completed });
        return userService.updateOnboardingStatus(step, completed);
      },
      {
        context: 'User Handler',
        operation: 'Update Onboarding Status',
        requiredParams: ['step', 'completed'],
        validateParams: (args) => {
          const [step, completed] = args;
          return typeof step === 'number' && typeof completed === 'boolean';
        }
      }
    );
    registeredEvents.push(updateOnboardingStatusEvent);

    // UPDATE_PREFERENCES handler
    const updatePreferencesEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      USER_EVENTS.UPDATE_PREFERENCES,
      (preferences: Record<string, any>) => {
        logger.info('Updating user preferences:', preferences);
        // Assuming updateProfile can handle preferences update
        return userService.updateProfile({ preferences });
      },
      {
        context: 'User Handler',
        operation: 'Update User Preferences',
        requiredParams: ['preferences'],
        validateParams: (args) => {
          const [preferences] = args;
          return preferences && typeof preferences === 'object';
        }
      }
    );
    registeredEvents.push(updatePreferencesEvent);

    logger.info('User handlers registered successfully using factory pattern:', {
      totalEvents: registeredEvents.length,
      events: registeredEvents
    });

    return registeredEvents;

  } catch (error) {
    const err = error as Error;
    logger.error('Failed to register user handlers:', { 
      error: err.message, 
      stack: err.stack 
    });
    throw error;
  }
}

export default registerUserHandlers;