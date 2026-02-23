// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../../utils/logger';

function extractEntityIdFromStats(statsData: any): string | null {
  const primary = statsData.primaryEntityId || statsData.mostConnectedEntityId;
  if (primary) return primary;

  const topEntities = statsData.topEntities;
  if (Array.isArray(topEntities) && topEntities[0]?.id) {
    return topEntities[0].id;
  }

  return null;
}

async function tryGetEntityFromStats(): Promise<string | null> {
  if (!window.kg?.getEntityStats) return null;

  const stats = await window.kg.getEntityStats();
  if (!stats?.success || !stats.data) return null;

  return extractEntityIdFromStats(stats.data);
}

async function tryGetEntityFromSearch(): Promise<string | null> {
  if (!window.kg?.searchEntities) return null;

  const res = await window.kg.searchEntities({ text: '', limit: 1 });
  if (res?.success && Array.isArray(res.data) && res.data[0]?.id) {
    return res.data[0].id;
  }

  return null;
}

export async function findDefaultEntity(): Promise<string | null> {
  try {
    const entityFromStats = await tryGetEntityFromStats();
    if (entityFromStats) return entityFromStats;

    const entityFromSearch = await tryGetEntityFromSearch();
    if (entityFromSearch) return entityFromSearch;

    return null;
  } catch (err) {
    logger.error('Failed to bootstrap default graph entity', { error: err });
    return null;
  }
}
