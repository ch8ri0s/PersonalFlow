import { v } from 'convex/values';
import { mutation, query } from './_generated/server';

// ── Mutations ──────────────────────────────────────────────────

export const registerUser = mutation({
  args: {
    clerk_id: v.string(),
    public_key: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const existing = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) => q.eq('clerk_id', args.clerk_id))
      .unique();

    if (existing) throw new Error('User already registered');

    await ctx.db.insert('users', {
      clerk_id: args.clerk_id,
      public_key: args.public_key,
      is_discoverable: true,
      created_at: Date.now(),
    });
  },
});

export const publishHashes = mutation({
  args: {
    hashes: v.array(v.string()),
    generation: v.number(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user) throw new Error('User not registered');

    // Delete previous generation hashes for this user
    const oldHashes = await ctx.db
      .query('identifier_hashes')
      .withIndex('by_user_id', (q) => q.eq('user_id', user._id))
      .collect();

    for (const old of oldHashes) {
      await ctx.db.delete(old._id);
    }

    // Insert new hashes
    const now = Date.now();
    for (const hash of args.hashes) {
      await ctx.db.insert('identifier_hashes', {
        user_id: user._id,
        hash,
        generation: args.generation,
        created_at: now,
      });
    }
  },
});

export const requestPermission = mutation({
  args: {
    intermediary_id: v.id('users'),
    mutual_hash: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user) throw new Error('User not registered');

    const requestId = await ctx.db.insert('permission_requests', {
      requester_id: user._id,
      intermediary_id: args.intermediary_id,
      mutual_hash: args.mutual_hash,
      status: 'pending',
      expires_at: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    return { request_id: requestId };
  },
});

export const grantPermission = mutation({
  args: {
    request_id: v.id('permission_requests'),
    encrypted_card: v.string(),
    ephemeral_public_key: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const request = await ctx.db.get(args.request_id);
    if (!request) throw new Error('Request not found');
    if (request.status !== 'pending') {
      throw new Error(`Request is ${request.status}, not pending`);
    }

    // Verify the granter is the intermediary
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user || user._id !== request.intermediary_id) {
      throw new Error('Not authorized to grant this request');
    }

    await ctx.db.patch(args.request_id, { status: 'granted' });

    await ctx.db.insert('introduction_cards', {
      request_id: args.request_id,
      requester_id: request.requester_id,
      encrypted_card: args.encrypted_card,
      ephemeral_public_key: args.ephemeral_public_key,
      created_at: Date.now(),
    });
  },
});

export const denyPermission = mutation({
  args: {
    request_id: v.id('permission_requests'),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const request = await ctx.db.get(args.request_id);
    if (!request) throw new Error('Request not found');

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user || user._id !== request.intermediary_id) {
      throw new Error('Not authorized to deny this request');
    }

    await ctx.db.patch(args.request_id, {
      status: 'denied',
      denied_at: Date.now(),
    });
  },
});

export const publishCard = mutation({
  args: {
    request_id: v.id('permission_requests'),
    encrypted_card: v.string(),
    ephemeral_public_key: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user) throw new Error('User not registered');

    await ctx.db.insert('introduction_cards', {
      request_id: args.request_id,
      requester_id: user._id,
      encrypted_card: args.encrypted_card,
      ephemeral_public_key: args.ephemeral_public_key,
      created_at: Date.now(),
    });
  },
});

// ── Queries ────────────────────────────────────────────────────

export const getBloomFilter = query({
  args: {},
  handler: async (ctx) => {
    const latest = await ctx.db
      .query('bloom_filters')
      .withIndex('by_generation')
      .order('desc')
      .first();

    if (!latest) return null;

    return {
      data: latest.data,
      salt: latest.salt,
      generation: latest.generation,
    };
  },
});

export const getMatches = query({
  args: {
    candidate_hashes: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const results: { user_id: string; hash: string }[] = [];

    for (const hash of args.candidate_hashes) {
      const matches = await ctx.db
        .query('identifier_hashes')
        .withIndex('by_hash', (q) => q.eq('hash', hash))
        .collect();

      for (const match of matches) {
        results.push({
          user_id: match.user_id,
          hash: match.hash,
        });
      }
    }

    return results;
  },
});

export const getPendingRequests = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user) return [];

    return ctx.db
      .query('permission_requests')
      .withIndex('by_intermediary', (q) =>
        q.eq('intermediary_id', user._id).eq('status', 'pending'),
      )
      .collect();
  },
});

export const getIntroductions = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) =>
        q.eq('clerk_id', identity.subject),
      )
      .unique();

    if (!user) return [];

    return ctx.db
      .query('introduction_cards')
      .withIndex('by_requester', (q) =>
        q.eq('requester_id', user._id),
      )
      .collect();
  },
});
