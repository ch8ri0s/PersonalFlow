/** Truncate a UUID/entity ID for display (first 8 chars by default) */
export const truncateId = (id: string, length = 8): string =>
  id.substring(0, length);
