# PersonalFLOW License Signing Server — Specification

## Overview

A lightweight serverless function (Cloudflare Worker or Vercel Edge Function) that:

1. Receives webhooks from the payment provider (Polar.sh preferred, provider-agnostic design)
2. Generates a signed EdDSA JWT containing the license payload
3. Wraps it in PEM-like `.lic` format
4. Delivers the `.lic` file to the customer via transactional email

## Architecture

- Serverless function (stateless, no database)
- Ed25519 private key stored as environment secret
- Webhook signature verification (payment provider signs webhooks)
- Transactional email via Resend or Postmark API

## Endpoint

### `POST /api/webhook/purchase`

Receives a webhook from the payment provider on successful purchase.

**Flow:**

1. Validate webhook signature
2. Extract customer email, name, product/variant info
3. Map product variant to feature entitlements list
4. Generate JWT with license payload
5. Sign with Ed25519 private key
6. Wrap in PEM format
7. Send email with `.lic` file attachment + plain-text JWT fallback
8. Return `200 OK` to webhook

**JWT Payload:**

```json
{
  "jti": "uuid-v4",
  "sub": "customer-email",
  "name": "Customer Name",
  "features": ["apple_contacts", "linkedin", "gmail_full", "external_llm"],
  "iss": "personalflow",
  "iat": 1709856000,
  "version": "1.x"
}
```

**Signed Output (PEM-like `.lic` format):**

```
-----BEGIN PERSONALFLOW LICENSE-----
<jwt-token-string>
-----END PERSONALFLOW LICENSE-----
```

## Email Template

- **Subject:** "Your PersonalFLOW Premium License"
- **Body:** Brief instructions — "Open PersonalFLOW → Settings → License → Import file"
- **Attachment:** `personalflow-license.lic`
- **Plain-text fallback:** The raw JWT string for paste-based activation

## Environment Variables

| Variable              | Description                                       |
| --------------------- | ------------------------------------------------- |
| `ED25519_PRIVATE_KEY` | Base64-encoded Ed25519 private key                |
| `WEBHOOK_SECRET`      | Payment provider webhook signing secret           |
| `EMAIL_API_KEY`       | Resend or Postmark API key                        |
| `EMAIL_FROM`          | Sender address (e.g., `license@personalflow.app`) |
| `PURCHASE_URL`        | Payment provider product URL (for reference)      |

## Feature Entitlement Mapping

```typescript
const PRODUCT_FEATURES: Record<string, string[]> = {
  premium: ['apple_contacts', 'linkedin', 'gmail_full', 'external_llm'],
  // Future tiers:
  // 'integrations': ['apple_contacts', 'linkedin', 'gmail_full'],
  // 'network': ['network_layer', 'team_sharing'],
};
```

## Error Handling

| Condition                 | Response | Behavior                                             |
| ------------------------- | -------- | ---------------------------------------------------- |
| Invalid webhook signature | `401`    | Log warning, no email sent                           |
| Missing required fields   | `400`    | Log error, no email sent                             |
| Email delivery failure    | `500`    | Log error, return failure (provider retries webhook) |
| JWT signing failure       | `500`    | Log error, return failure                            |

## Security Considerations

- Private key NEVER logged or exposed in responses
- Webhook signature verified before any processing
- Rate limiting: max 10 requests/minute per IP (Cloudflare built-in)
- CORS: none needed (server-to-server only)

## Testing

- Test with Polar.sh webhook simulator
- Generate test webhooks with known payloads
- Verify `.lic` file output matches expected JWT structure
- Verify email delivery via Resend/Postmark test mode

## Deployment

- **Cloudflare Worker (recommended):** `wrangler deploy`
- **Vercel Edge Function:** `vercel deploy`
- Secrets set via provider's secret management (not in code)

## Dependencies

- `jose` — EdDSA JWT signing
- `resend` or `@postmarkapp/postmark` — transactional email
- Platform SDK (Cloudflare Workers API or Vercel Edge)

## Estimated Implementation

- ~100–150 lines of TypeScript
- Single file deployment
- No database, no state, no sessions

## Relationship to Epic 24

This server is a prerequisite for end-to-end license flow but is tracked separately from the Electron app codebase. The app (Epic 24) only verifies JWTs — it has no knowledge of how they were generated or delivered.

## Key Generation (One-Time Setup)

```bash
# Generate Ed25519 keypair
openssl genpkey -algorithm Ed25519 -out private.pem
openssl pkey -in private.pem -pubout -out public.pem

# public.pem → bundled in PersonalFLOW app (src/config/license.config.ts)
# private.pem → base64-encoded as ED25519_PRIVATE_KEY env secret on the serverless function
```
