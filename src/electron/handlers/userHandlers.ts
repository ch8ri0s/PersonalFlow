/**
 * User profile IPC handlers
 * Handles all IPC requests related to user profiles and onboarding
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { UserService } from '../../types/services';
import { User } from '../../types/database';
import { Services } from '../../types/serviceManager';

interface UserResponse<T = User> {
  success: boolean;
  data?: T;
  message?: string;
}

interface OnboardingStatus {
  completed: boolean;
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
  getOnboardingStatus(): Promise<OnboardingStatus>;
  updateOnboardingStatus(
    step: string,
    completed: boolean
  ): Promise<OnboardingStatus>;
  updateProfile(profileData: Partial<User>): Promise<User>;
  setProfilePicture(imagePath: string): Promise<{ path: string }>;
}

/**
 * Register all user-related IPC handlers
 * @param ipcMain - The Electron IPC main instance
 * @param userService - The user service instance
 * @returns Array of registered event names
 */
export function registerUserHandlers(
  ipcMain: IpcMain,
  services: Services | { userService: ExtendedUserService }
): string[] {
  const userService = services.userService as ExtendedUserService;
  const registeredEvents: string[] = [];

  if (!userService) {
    logger.warn(
      'User service not available, skipping user handlers registration'
    );
    return registeredEvents;
  }

  // User profile handlers
  ipcMain.handle('get-current-user', async (_event) => {
    try {
      const user = await userService.getCurrentUser();
      return { success: true, data: user } as UserResponse;
    } catch (error) {
      logger.error('Error getting current user:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      } as UserResponse;
    }
  });
  registeredEvents.push('get-current-user');

  ipcMain.handle(
    'update-user-profile',
    async (_event, profileData: Partial<User>) => {
      try {
        const user = await userService.updateProfile(profileData);
        return { success: true, data: user } as UserResponse;
      } catch (error) {
        logger.error('Error updating user profile:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as UserResponse;
      }
    }
  );
  registeredEvents.push('update-user-profile');

  ipcMain.handle('get-onboarding-status', async (_event) => {
    try {
      const status = await userService.getOnboardingStatus();
      return { success: true, data: status } as UserResponse<OnboardingStatus>;
    } catch (error) {
      logger.error('Error getting onboarding status:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      } as UserResponse<OnboardingStatus>;
    }
  });
  registeredEvents.push('get-onboarding-status');

  ipcMain.handle(
    'update-onboarding-status',
    async (_event, step: string, completed: boolean) => {
      try {
        const status = await userService.updateOnboardingStatus(
          step,
          completed
        );
        return {
          success: true,
          data: status,
        } as UserResponse<OnboardingStatus>;
      } catch (error) {
        logger.error('Error updating onboarding status:', error);
        return {
          success: false,
          message: error instanceof Error ? error.message : String(error),
        } as UserResponse<OnboardingStatus>;
      }
    }
  );
  registeredEvents.push('update-onboarding-status');

  ipcMain.handle('set-profile-picture', async (_event, imagePath: string) => {
    try {
      const result = await userService.setProfilePicture(imagePath);
      return { success: true, data: result } as UserResponse<{ path: string }>;
    } catch (error) {
      logger.error('Error setting profile picture:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      } as UserResponse<{ path: string }>;
    }
  });
  registeredEvents.push('set-profile-picture');

  logger.info('User handlers registered successfully');
  return registeredEvents;
}
