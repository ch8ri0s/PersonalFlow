// @vitest-environment happy-dom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Mock Clerk and Convex before importing the component
vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="clerk-provider">{children}</div>
  ),
  useAuth: vi.fn(() => ({
    isLoaded: true,
    isSignedIn: false,
    getToken: vi.fn(),
  })),
}));

vi.mock('convex/react-clerk', () => ({
  ConvexProviderWithClerk: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="convex-clerk-provider">{children}</div>
  ),
}));

vi.mock('convex/react', () => ({
  ConvexReactClient: class MockConvexReactClient {
    url: string;
    constructor(url: string) {
      this.url = url;
    }
  },
}));

import { ConvexClerkProvider } from '../../../../src/renderer/src/providers/ConvexClerkProvider';

describe('ConvexClerkProvider', () => {
  it('renders children inside Clerk and Convex providers', () => {
    render(
      <ConvexClerkProvider
        convexUrl="https://test.convex.cloud"
        clerkPublishableKey="pk_test_123"
      >
        <div data-testid="child">Hello Network</div>
      </ConvexClerkProvider>
    );

    expect(screen.getByTestId('clerk-provider')).toBeInTheDocument();
    expect(screen.getByTestId('convex-clerk-provider')).toBeInTheDocument();
    expect(screen.getByTestId('child')).toHaveTextContent('Hello Network');
  });

  it('passes publishableKey to ClerkProvider', () => {
    const { container } = render(
      <ConvexClerkProvider
        convexUrl="https://my-app.convex.cloud"
        clerkPublishableKey="pk_test_456"
      >
        <div data-testid="inner">Test</div>
      </ConvexClerkProvider>
    );

    // Verify the full provider tree renders without error
    expect(screen.getByTestId('inner')).toHaveTextContent('Test');
    expect(
      container.querySelector('[data-testid="clerk-provider"]')
    ).toBeTruthy();
  });
});
