/**
 * Clerk Authentication Hook
 * 
 * Custom React hook for managing Clerk authentication state and operations.
 * Provides a clean interface for authentication, subscription management,
 * and feature access validation.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  AuthenticatedUser,
  SignInCredentials,
  SignUpData,
  PremiumFeatureType,
  FeatureAccessResult,
  AuthenticationResult,
  SubscriptionInfo
} from '../../types/ClerkTypes';

// Extend Window interface for electronAPI
declare global {
  interface Window {
    electronAPI: {
      invoke: (channel: string, ...args: any[]) => Promise<any>;
    };
  }
}

interface UseClerkAuthReturn {
  // State
  currentUser: AuthenticatedUser | null;
  isLoading: boolean;
  error: string | null;
  
  // Authentication methods
  signIn: (credentials: SignInCredentials) => Promise<AuthenticationResult>;
  signUp: (userData: SignUpData) => Promise<AuthenticationResult>;
  signOut: () => Promise<void>;
  
  // Feature access
  validateFeatureAccess: (featureType: PremiumFeatureType, dataProcessingRequired?: boolean) => Promise<FeatureAccessResult>;
  
  // Subscription management
  getCurrentSubscription: () => Promise<SubscriptionInfo | null>;
  upgradeSubscription: (newTier: string) => Promise<SubscriptionInfo>;
  
  // Utility methods
  refreshUser: () => Promise<void>;
  clearError: () => void;
  
  // Computed properties
  isAuthenticated: boolean;
  hasFreeTier: boolean;
  hasPremiumTier: boolean;
  hasEnterpriseTier: boolean;
}

/**
 * useClerkAuth - React hook for Clerk authentication management
 */
export const useClerkAuth = (): UseClerkAuthReturn => {
  // State management
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Refs for cleanup
  const mounted = useRef(true);
  const retryTimeout = useRef<NodeJS.Timeout | null>(null);

  // Initialize authentication state
  useEffect(() => {
    mounted.current = true;
    getCurrentUser();

    // Cleanup on unmount
    return () => {
      mounted.current = false;
      if (retryTimeout.current) {
        clearTimeout(retryTimeout.current);
      }
    };
  }, []);

  // Get current user with error handling and retries
  const getCurrentUser = useCallback(async (retryCount = 0) => {
    if (!mounted.current) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:current-user');
      
      if (!mounted.current) return;
      
      if (result.success) {
        setCurrentUser(result.data);
      } else {
        setCurrentUser(null);
        
        // Only set error if it's not just "no user"
        if (result.error && !result.error.message?.includes('No authenticated user')) {
          setError(result.error.message || 'Failed to get current user');
          
          // Retry logic for transient errors
          if (retryCount < 2 && isTransientError(result.error)) {
            retryTimeout.current = setTimeout(() => {
              if (mounted.current) {
                getCurrentUser(retryCount + 1);
              }
            }, 1000 * (retryCount + 1)); // Exponential backoff
            return;
          }
        }
      }
    } catch (err) {
      if (!mounted.current) return;
      
      console.error('Error getting current user:', err);
      setError('Failed to get current user');
      setCurrentUser(null);
      
      // Retry for network errors
      if (retryCount < 2) {
        retryTimeout.current = setTimeout(() => {
          if (mounted.current) {
            getCurrentUser(retryCount + 1);
          }
        }, 1000 * (retryCount + 1));
        return;
      }
    } finally {
      if (mounted.current) {
        setIsLoading(false);
      }
    }
  }, []);

  // Sign in with credentials
  const signIn = useCallback(async (credentials: SignInCredentials): Promise<AuthenticationResult> => {
    if (!mounted.current) throw new Error('Component unmounted');
    
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:sign-in', credentials);
      
      if (!mounted.current) throw new Error('Component unmounted');
      
      if (result.success) {
        setCurrentUser(result.data.user);
        return result.data;
      } else {
        const errorMessage = result.error?.message || 'Sign in failed';
        setError(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (err) {
      if (!mounted.current) throw err;
      
      const errorMessage = err instanceof Error ? err.message : 'Sign in failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, []);

  // Sign up with user data
  const signUp = useCallback(async (userData: SignUpData): Promise<AuthenticationResult> => {
    if (!mounted.current) throw new Error('Component unmounted');
    
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:sign-up', userData);
      
      if (!mounted.current) throw new Error('Component unmounted');
      
      if (result.success) {
        setCurrentUser(result.data.user);
        return result.data;
      } else {
        const errorMessage = result.error?.message || 'Account creation failed';
        setError(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (err) {
      if (!mounted.current) throw err;
      
      const errorMessage = err instanceof Error ? err.message : 'Account creation failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, []);

  // Sign out
  const signOut = useCallback(async (): Promise<void> => {
    if (!mounted.current) return;
    
    setError(null);
    
    try {
      const result = await window.electronAPI.invoke('clerk:sign-out');
      
      if (!mounted.current) return;
      
      if (result.success) {
        setCurrentUser(null);
      } else {
        const errorMessage = result.error?.message || 'Sign out failed';
        setError(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (err) {
      if (!mounted.current) throw err;
      
      const errorMessage = err instanceof Error ? err.message : 'Sign out failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, []);

  // Validate feature access
  const validateFeatureAccess = useCallback(async (
    featureType: PremiumFeatureType,
    dataProcessingRequired: boolean = false
  ): Promise<FeatureAccessResult> => {
    if (!mounted.current) throw new Error('Component unmounted');
    
    try {
      const result = await window.electronAPI.invoke('clerk:validate-feature-access', {
        featureType,
        dataProcessingRequired
      });
      
      if (!mounted.current) throw new Error('Component unmounted');
      
      if (result.success) {
        return result.data;
      } else {
        throw new Error(result.error?.message || 'Feature access validation failed');
      }
    } catch (err) {
      console.error('Error validating feature access:', err);
      
      // Return a safe default on error
      return {
        hasAccess: false,
        reason: 'authentication_required',
        upgradePrompt: 'Unable to verify access. Please try again.',
        allowedActions: ['sign_in', 'retry']
      };
    }
  }, []);

  // Get current subscription
  const getCurrentSubscription = useCallback(async (): Promise<SubscriptionInfo | null> => {
    if (!mounted.current) throw new Error('Component unmounted');
    
    try {
      const result = await window.electronAPI.invoke('clerk:get-subscription');
      
      if (!mounted.current) throw new Error('Component unmounted');
      
      if (result.success) {
        return result.data;
      } else {
        throw new Error(result.error?.message || 'Failed to get subscription');
      }
    } catch (err) {
      console.error('Error getting subscription:', err);
      return null;
    }
  }, []);

  // Upgrade subscription
  const upgradeSubscription = useCallback(async (newTier: string): Promise<SubscriptionInfo> => {
    if (!mounted.current) throw new Error('Component unmounted');
    
    try {
      const result = await window.electronAPI.invoke('clerk:upgrade-subscription', {
        newTier
      });
      
      if (!mounted.current) throw new Error('Component unmounted');
      
      if (result.success) {
        // Update current user with new subscription
        if (currentUser) {
          setCurrentUser({
            ...currentUser,
            subscription: result.data
          });
        }
        return result.data;
      } else {
        throw new Error(result.error?.message || 'Subscription upgrade failed');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Subscription upgrade failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  }, [currentUser]);

  // Refresh user data
  const refreshUser = useCallback(async (): Promise<void> => {
    await getCurrentUser();
  }, [getCurrentUser]);

  // Clear error state
  const clearError = useCallback((): void => {
    setError(null);
  }, []);

  // Utility function to check if error is transient
  const isTransientError = (error: any): boolean => {
    if (!error || !error.message) return false;
    
    const transientPatterns = [
      'network',
      'timeout',
      'connection',
      'unavailable',
      'temporary'
    ];
    
    return transientPatterns.some(pattern => 
      error.message.toLowerCase().includes(pattern)
    );
  };

  // Computed properties
  const isAuthenticated = !!currentUser;
  const hasFreeTier = !currentUser || currentUser.subscription?.tier === 'free';
  const hasPremiumTier = currentUser?.subscription?.tier === 'premium';
  const hasEnterpriseTier = currentUser?.subscription?.tier === 'enterprise';

  return {
    // State
    currentUser,
    isLoading,
    error,
    
    // Authentication methods
    signIn,
    signUp,
    signOut,
    
    // Feature access
    validateFeatureAccess,
    
    // Subscription management
    getCurrentSubscription,
    upgradeSubscription,
    
    // Utility methods
    refreshUser,
    clearError,
    
    // Computed properties
    isAuthenticated,
    hasFreeTier,
    hasPremiumTier,
    hasEnterpriseTier
  };
};

export default useClerkAuth;