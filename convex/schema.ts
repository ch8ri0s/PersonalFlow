import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  // Registered network users — linked to Clerk identity
  users: defineTable({
    clerk_id: v.string(),
    public_key: v.string(),
    is_discoverable: v.boolean(),
    created_at: v.number(),
  })
    .index('by_clerk_id', ['clerk_id']),

  // Hashed contact identifiers (SHA-256 of normalised emails)
  // The cloud never sees plaintext — only blind hashes
  identifier_hashes: defineTable({
    user_id: v.id('users'),
    hash: v.string(),
    generation: v.number(),
    created_at: v.number(),
  })
    .index('by_hash', ['hash'])
    .index('by_user_id', ['user_id']),

  // Precomputed Bloom filter for cheap client-side match checking
  bloom_filters: defineTable({
    generation: v.number(),
    data: v.string(),
    salt: v.string(),
    created_at: v.number(),
  })
    .index('by_generation', ['generation']),

  // N+2 introduction permission requests between users
  permission_requests: defineTable({
    requester_id: v.id('users'),
    intermediary_id: v.id('users'),
    mutual_hash: v.string(),
    status: v.union(
      v.literal('pending'),
      v.literal('granted'),
      v.literal('denied'),
    ),
    expires_at: v.number(),
    denied_at: v.optional(v.number()),
  })
    .index('by_intermediary', ['intermediary_id', 'status'])
    .index('by_requester', ['requester_id', 'status']),

  // Encrypted introduction cards exchanged after permission is granted
  introduction_cards: defineTable({
    request_id: v.id('permission_requests'),
    requester_id: v.id('users'),
    encrypted_card: v.string(),
    ephemeral_public_key: v.string(),
    created_at: v.number(),
  })
    .index('by_requester', ['requester_id']),
});
