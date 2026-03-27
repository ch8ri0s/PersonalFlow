/**
 * Convex authentication configuration for Clerk.
 *
 * The domain and applicationID values are injected via environment variables
 * set in the Convex dashboard (Settings → Environment Variables).
 *
 * @see https://docs.convex.dev/auth/clerk
 */
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: 'convex',
    },
  ],
};
