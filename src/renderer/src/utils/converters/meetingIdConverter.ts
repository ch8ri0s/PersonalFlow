// SPDX-License-Identifier: EUPL-1.2
/**
 * Meeting ID extraction utilities
 */

import { MeetingIDEntry } from '../../types/UnifiedContactModal';
import { generateContactMethodId } from '../contactValidation';
import { extractField } from './fieldExtractor';

/**
 * Determine meeting platform based on source or meeting ID format
 */
function determineMeetingPlatform(source: string): MeetingIDEntry['platform'] {
  const lowerSource = source.toLowerCase();

  if (lowerSource.includes('zoom')) return 'zoom';
  if (lowerSource.includes('teams') || lowerSource.includes('office365'))
    return 'teams';
  if (lowerSource.includes('google')) return 'google-meet';
  if (lowerSource.includes('webex')) return 'webex';

  return 'other';
}

/**
 * Extract meeting IDs from suggestion data
 */
export function extractMeetingIds(
  suggestionData: any,
  source: string
): MeetingIDEntry[] {
  const meetingIds: MeetingIDEntry[] = [];

  const meetingId = extractField(suggestionData, [
    'meetingId',
    'zoomId',
    'teamsId',
    'meetNumber',
  ]);

  if (meetingId) {
    meetingIds.push({
      id: generateContactMethodId('meeting'),
      platform: determineMeetingPlatform(source),
      meetingId,
      isPrimary: true,
    });
  }

  return meetingIds;
}
