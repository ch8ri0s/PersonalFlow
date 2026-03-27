import { v } from 'convex/values';
import { internalMutation, internalQuery } from './_generated/server';

/**
 * Server-side bloom filter rebuild (called by scheduled action).
 *
 * This is a placeholder — the actual bloom filter construction will be
 * implemented in Story 20.1 (Bloom Filter Server-Side Generation).
 * For now we define the internal functions so the schema and type
 * generation work correctly.
 */

export const getAllHashes = internalQuery({
  args: {},
  handler: async (ctx) => {
    return ctx.db.query('identifier_hashes').collect();
  },
});

export const storeBloomFilter = internalMutation({
  args: {
    generation: v.number(),
    data: v.string(),
    salt: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert('bloom_filters', {
      generation: args.generation,
      data: args.data,
      salt: args.salt,
      created_at: Date.now(),
    });
  },
});

/**
 * Cleanup expired permission requests.
 * Called periodically to remove stale requests.
 */
export const cleanupExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query('permission_requests')
      .filter((q) =>
        q.and(
          q.eq(q.field('status'), 'pending'),
          q.lt(q.field('expires_at'), now),
        ),
      )
      .collect();

    for (const request of expired) {
      await ctx.db.patch(request._id, {
        status: 'denied',
        denied_at: now,
      });
    }

    return { expired_count: expired.length };
  },
});
