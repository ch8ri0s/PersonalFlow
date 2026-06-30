// SPDX-License-Identifier: EUPL-1.2
/**
 * UserQueryHelper - Helper functions for user queries
 * Extracted from UserService to reduce file size
 */

import type { UserEntity } from '../UserService.types';

/**
 * Build query options for user search
 */
export function buildUserQuery(options: {
  limit?: number;
  offset?: number;
  is_active?: boolean;
}): any {
  const query: any = {
    type: 'User',
    limit: options.limit || 10,
    offset: options.offset || 0,
  };

  if (options.is_active !== undefined) {
    query.properties = { is_active: options.is_active };
  }

  return query;
}

/**
 * Execute user query and return results
 */
export async function executeUserQuery(
  entityService: any,
  query: any
): Promise<UserEntity[]> {
  const result = await entityService.queryEntities(query, {
    service: 'UserService',
    operation: 'queryUsers',
  });

  return (result.data || []) as UserEntity[];
}
