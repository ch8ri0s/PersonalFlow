// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger `hello`: a mutual HMAC challenge-response (Story 70.1, AD-21).
 *
 *   1. proxy  → `hello {protocol, host, profile, client_nonce}`
 *   2. ledger → `{server_nonce, ledger_proof}`,
 *               ledger_proof = HMAC(key, "ledger|" + client_nonce + "|" + server_nonce)
 *   3. proxy  → `hello {server_nonce, proxy_proof}`,
 *               proxy_proof  = HMAC(key, "proxy|" + server_nonce + "|" + client_nonce)
 *   4. ledger → `{session_id, protocol}`
 *
 * HMAC is SHA-256 over the UTF-8 string shown, with nonces as they travel on
 * the wire (64 lowercase hex characters = 32 CSPRNG bytes). Proofs are hex.
 * The key never crosses the wire; step 2 lets the proxy check that it talks
 * to the holder of the key, step 3 lets the ledger check the proxy.
 *
 * Freshness: a `server_nonce` is good for {@link HELLO_FRESHNESS_MS} after it
 * is issued and for one answer only. Client nonces are single use as well.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { isAssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { isAgentProfile } from '../../../mcp/catalog/types';
import type { AgentProfile } from '../../../mcp/catalog/types';

/** Current wire protocol version (N). The ledger also accepts N − 1. */
export const LEDGER_PROTOCOL_VERSION = 1;

/** Protocol versions the ledger accepts: N and N − 1. */
export const ACCEPTED_PROTOCOL_VERSIONS: readonly number[] = [
  LEDGER_PROTOCOL_VERSION,
  LEDGER_PROTOCOL_VERSION - 1,
];

/** Nonce length in bytes. */
export const NONCE_BYTES = 32;

/**
 * How long a connection has to finish `hello`, and how long an issued
 * `server_nonce` stays answerable.
 */
export const HELLO_FRESHNESS_MS = 10_000;

const HEX_32_BYTES = /^[0-9a-f]{64}$/;

/** Why a `hello` was refused (audited; closed set, no free text). */
export type HelloRefusalReason =
  | 'not_hello'
  | 'invalid_frame'
  | 'protocol_mismatch'
  | 'invalid_host'
  | 'invalid_profile'
  | 'invalid_nonce'
  | 'replayed'
  | 'nonce_mismatch'
  | 'expired'
  | 'bad_proof'
  | 'hello_timeout'
  | 'frame_too_large';

export const HelloStartSchema = z.object({
  protocol: z.number().int(),
  host: z.string(),
  profile: z.string(),
  client_nonce: z.string(),
});

export const HelloProofSchema = z.object({
  server_nonce: z.string(),
  proxy_proof: z.string(),
});

/** 32 CSPRNG bytes, hex encoded. */
export function generateNonce(): string {
  return randomBytes(NONCE_BYTES).toString('hex');
}

export function isWireNonce(value: string): boolean {
  return HEX_32_BYTES.test(value);
}

export function computeLedgerProof(
  key: Buffer,
  clientNonce: string,
  serverNonce: string
): string {
  return hmacHex(key, `ledger|${clientNonce}|${serverNonce}`);
}

export function computeProxyProof(
  key: Buffer,
  serverNonce: string,
  clientNonce: string
): string {
  return hmacHex(key, `proxy|${serverNonce}|${clientNonce}`);
}

function hmacHex(key: Buffer, message: string): string {
  return createHmac('sha256', key).update(message, 'utf8').digest('hex');
}

/** Constant-time comparison with a length check first. */
export function proofsMatch(expected: string, received: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Single-use nonce book for one ledger run (one key). Entries older than
 * twice the freshness window are pruned: an expired nonce is refused by the
 * freshness check anyway.
 */
export class NonceLedger {
  private readonly consumed = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  has(nonce: string): boolean {
    return this.consumed.has(nonce);
  }

  consume(nonce: string): void {
    this.prune();
    this.consumed.set(nonce, this.now());
  }

  private prune(): void {
    const horizon = this.now() - 2 * HELLO_FRESHNESS_MS;
    for (const [nonce, at] of this.consumed) {
      if (at >= horizon) break; // insertion order == time order
      this.consumed.delete(nonce);
    }
  }
}

/** A validated step-1 frame. */
export interface HelloStart {
  protocol: number;
  host_id: AssistantHostId;
  profile: AgentProfile;
  client_nonce: string;
}

export type HelloStartOutcome =
  | { ok: true; hello: HelloStart }
  | {
      ok: false;
      reason: HelloRefusalReason;
      /** The host, when the frame named a valid one. */
      host_id: AssistantHostId | null;
    };

/** Validates step 1 (`hello {protocol, host, profile, client_nonce}`). */
export function validateHelloStart(
  params: unknown,
  nonces: NonceLedger
): HelloStartOutcome {
  const parsed = HelloStartSchema.safeParse(params);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid_frame', host_id: null };
  }
  const { protocol, host, profile, client_nonce } = parsed.data;
  const host_id = isAssistantHostId(host) ? host : null;
  if (!ACCEPTED_PROTOCOL_VERSIONS.includes(protocol)) {
    return { ok: false, reason: 'protocol_mismatch', host_id };
  }
  if (!host_id) return { ok: false, reason: 'invalid_host', host_id };
  if (!isAgentProfile(profile)) {
    return { ok: false, reason: 'invalid_profile', host_id };
  }
  if (!isWireNonce(client_nonce)) {
    return { ok: false, reason: 'invalid_nonce', host_id };
  }
  if (nonces.has(client_nonce)) {
    return { ok: false, reason: 'replayed', host_id };
  }
  nonces.consume(client_nonce);
  return { ok: true, hello: { protocol, host_id, profile, client_nonce } };
}

/** The challenge the ledger issued on one connection. */
export interface IssuedChallenge {
  server_nonce: string;
  issued_at: number;
}

export interface VerifyHelloProofInput {
  params: unknown;
  key: Buffer;
  hello: HelloStart;
  challenge: IssuedChallenge;
  nonces: NonceLedger;
  now: number;
  /** How long the challenge stays answerable; the connection timer's value. */
  freshness_ms: number;
}

export type HelloProofOutcome =
  { ok: true } | { ok: false; reason: HelloRefusalReason };

/**
 * Verifies step 3. The issued `server_nonce` is consumed whatever the
 * outcome, so one challenge can be answered once only.
 */
export function verifyHelloProof(
  input: VerifyHelloProofInput
): HelloProofOutcome {
  const { challenge, nonces } = input;
  const parsed = HelloProofSchema.safeParse(input.params);
  const answered = parsed.success ? parsed.data.server_nonce : null;
  const replayed =
    answered !== null &&
    answered !== challenge.server_nonce &&
    nonces.has(answered);
  nonces.consume(challenge.server_nonce);

  if (!parsed.success) return { ok: false, reason: 'invalid_frame' };
  if (replayed) return { ok: false, reason: 'replayed' };
  if (answered !== challenge.server_nonce) {
    return { ok: false, reason: 'nonce_mismatch' };
  }
  if (input.now - challenge.issued_at > input.freshness_ms) {
    return { ok: false, reason: 'expired' };
  }
  const expected = computeProxyProof(
    input.key,
    challenge.server_nonce,
    input.hello.client_nonce
  );
  if (!proofsMatch(expected, parsed.data.proxy_proof)) {
    return { ok: false, reason: 'bad_proof' };
  }
  return { ok: true };
}
