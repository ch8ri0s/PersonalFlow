// SPDX-License-Identifier: EUPL-1.2
/**
 * UserStatisticsHelper - Helper for gathering user statistics
 * Extracted from UserService to reduce file size
 */

import type { UserProfile } from '../UserService.types';

/**
 * Get user statistics from entity service
 */
export async function getUserStatisticsData(
  userId: string,
  entityService: any
): Promise<UserProfile['statistics']> {
  // Count user's entities
  const contactsResult = await entityService.queryEntities(
    {
      type: 'Contact',
      properties: { created_by: userId },
    },
    {
      service: 'UserService',
      operation: 'getUserStatistics',
    }
  );

  const companiesResult = await entityService.queryEntities(
    {
      type: 'Company',
      properties: { created_by: userId },
    },
    {
      service: 'UserService',
      operation: 'operation',
    }
  );

  const meetingsResult = await entityService.queryEntities({
    type: 'Meeting',
    properties: { created_by: userId },
  });

  // Get last activity time
  const recentEntitiesResult = await entityService.queryEntities({
    properties: { created_by: userId },
    limit: 1,
  });

  const lastActivityAt =
    recentEntitiesResult.data && recentEntitiesResult.data.length > 0
      ? recentEntitiesResult.data[0].created_at
      : undefined;

  return {
    total_contacts: contactsResult.data?.length || 0,
    total_companies: companiesResult.data?.length || 0,
    total_meetings: meetingsResult.data?.length || 0,
    last_activity_at: lastActivityAt,
  };
}

/**
 * Build user profile from components
 */
export function buildUserProfile(
  user: any,
  preferences: Record<string, any>,
  settings: Record<string, any>,
  consents: any[],
  statistics: UserProfile['statistics']
): UserProfile {
  const formattedConsents = consents.map((consent: any) => ({
    consent_type: consent.properties.consent_type,
    granted: consent.properties.granted,
    granted_at: consent.properties.granted_at
      ? new Date(consent.properties.granted_at)
      : undefined,
  }));

  return {
    user,
    preferences,
    settings,
    consents: formattedConsents,
    statistics: statistics || {
      total_contacts: 0,
      total_companies: 0,
      total_meetings: 0,
    },
  };
}

/**
 * Get user preferences from settings service
 */
export async function getUserPreferences(
  userId: string,
  settingsService: any
): Promise<Record<string, any>> {
  const result = await settingsService.getAllPreferences(userId);
  return result.data || {};
}

/**
 * Get user settings from settings service
 */
export async function getUserSettings(
  userId: string,
  settingsService: any
): Promise<Record<string, any>> {
  const result = await settingsService.getAllSettings(userId);
  return result.data || {};
}

/**
 * Get user consents from settings service
 */
export async function getUserConsents(
  userId: string,
  settingsService: any
): Promise<any[]> {
  const result = await settingsService.getUserConsents(userId);
  return result.data || [];
}
