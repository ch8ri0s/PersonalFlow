// SPDX-License-Identifier: EUPL-1.2
import { searchClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';

async function tryGetEntityFromSearch(): Promise<string | null> {
  const res = await searchClient.fullText({ query: '', limit: 1 });
  if (res?.success && Array.isArray(res.data) && res.data[0]?.id) {
    return (res.data[0] as { id: string }).id;
  }

  return null;
}

export async function findDefaultEntity(): Promise<string | null> {
  try {
    const entityFromSearch = await tryGetEntityFromSearch();
    if (entityFromSearch) return entityFromSearch;

    return null;
  } catch (err) {
    logger.error('Failed to bootstrap default graph entity', { error: err });
    return null;
  }
}
