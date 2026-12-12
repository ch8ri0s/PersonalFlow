// SPDX-License-Identifier: EUPL-1.2
/**
 * UserServiceHelpers - Helper functions for user service
 * Extracted from UserService to reduce file size
 */

import bcrypt from 'bcryptjs';

/**
 * Initialize default user preferences
 */
export async function initializeUserDefaults(
  userId: string,
  settingsService: any
): Promise<void> {
  // Set default UI preferences
  await settingsService.setPreferences({
    category: 'ui',
    preferences: {
      theme: 'light',
      language: 'en',
      sidebar_collapsed: false,
      notifications_enabled: true,
    },
    user_id: userId,
  });

  // Set default contacts preferences
  await settingsService.setPreferences({
    category: 'contacts',
    preferences: {
      auto_sync: true,
      show_duplicates_warning: true,
      default_view: 'grid',
    },
    user_id: userId,
  });

  // Record default consents
  await settingsService.recordConsent({
    consent_type: 'essential_functionality',
    granted: true,
    purpose: 'Enable core application functionality',
    user_id: userId,
  });
}

/**
 * Create the default admin user unless a User already exists (any user: the
 * app is single-user, so an existing user of any name counts).
 */
export async function initializeDefaultAdminUser(
  createUserFn: (options: any) => Promise<any>,
  findExistingUserFn: () => Promise<{ data?: unknown }>
): Promise<void> {
  const defaultUserResult = await findExistingUserFn();

  if (!defaultUserResult.data) {
    const hashedPassword = await bcrypt.hash('admin', 12);
    await createUserFn({
      username: 'admin',
      email: 'admin@localhost',
      full_name: 'Administrator',
      password_hash: hashedPassword,
      timezone: 'UTC',
      locale: 'en',
    });
  }
}
