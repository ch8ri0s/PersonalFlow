// SPDX-License-Identifier: EUPL-1.2
/**
 * The pure half of the ledger `hello` (Story 70.1, AD-21), shared by the
 * ledger in Electron main and the stdio proxy (Story 70.5), so both sides
 * compute the same proofs from one source.
 *
 *   ledger_proof = HMAC(key, "ledger|" + client_nonce + "|" + server_nonce)
 *   proxy_proof  = HMAC(key, "proxy|" + server_nonce + "|" + client_nonce)
 *
 * HMAC is SHA-256 over the UTF-8 string shown, with nonces as they travel on
 * the wire (64 lowercase hex characters = 32 CSPRNG bytes). Proofs are hex.
 *
 * Node built-ins only: the proxy bundle imports this file.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Current wire protocol version (N). The ledger also accepts N − 1. */
export const LEDGER_PROTOCOL_VERSION = 1;

/** Nonce length in bytes. */
export const NONCE_BYTES = 32;

const HEX_32_BYTES = /^[0-9a-f]{64}$/;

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
