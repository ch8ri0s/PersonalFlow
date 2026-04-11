// SPDX-License-Identifier: EUPL-1.2
import { searchClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';

type SearchEntity = { id: string; name: string; type: string };

export async function performEntitySearch(
  searchQuery: string,
  tNetwork: (key: string) => string
): Promise<SearchEntity[]> {
  try {
    const res = await searchClient.fullText({
      query: searchQuery,
      limit: 8,
    });

    if (res?.success && Array.isArray(res.data)) {
      return res.data.map((e: any) => ({
        id: e.id,
        name: e.name || e.title || tNetwork('untitled'),
        type: e.type || tNetwork('entity'),
      }));
    }

    return [];
  } catch (err) {
    logger.error('Search failed', { error: err });
    return [];
  }
}
