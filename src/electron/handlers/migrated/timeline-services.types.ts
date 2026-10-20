// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the timeline IPC handler (Story 11-3).
 */
import type { RecordTimelineService } from '../../../services/kg/records/RecordTimelineService';

export interface TimelineHandlerServices {
  recordTimelineService?: Pick<RecordTimelineService, 'getTimeline'> | null;
}
