// SPDX-License-Identifier: EUPL-1.2
import { type ReactNode, useMemo } from 'react';
import { ClerkProvider, useAuth } from '@clerk/react';
import { ConvexProviderWithClerk } from 'convex/react-clerk';
import { ConvexReactClient } from 'convex/react';

interface ConvexClerkProviderProps {
  /** Convex deployment URL (e.g., "https://your-deployment.convex.cloud"). */
  convexUrl: string;
  /** Clerk publishable key (safe for client-side). */
  clerkPublishableKey: string;
  children: ReactNode;
}

/**
 * Wraps children with Clerk authentication and Convex real-time backend.
 *
 * This provider is designed to be mounted **only when the user opts into the
 * PersonalFLOW Network** (Story 19.3).  It is NOT added to the global app
 * tree — the CRM works fully offline without it.
 */
export const ConvexClerkProvider = ({
  convexUrl,
  clerkPublishableKey,
  children,
}: ConvexClerkProviderProps): ReactNode => {
  const convex = useMemo(() => new ConvexReactClient(convexUrl), [convexUrl]);

  return (
    <ClerkProvider publishableKey={clerkPublishableKey}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
};
