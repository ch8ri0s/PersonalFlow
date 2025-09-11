/**
 * Authentication Gate Component
 * 
 * Controls access to premium features based on authentication and subscription status.
 * Provides graceful degradation with fallback options and clear upgrade prompts.
 */

import React, { useEffect, useState } from 'react';
import { PremiumFeatureType, FeatureAccessResult } from '../../../types/ClerkTypes';
import { useClerkAuth } from '../../hooks/useClerkAuth';
import { SignInModal } from './SignInModal';
import { SignUpModal } from './SignUpModal';
import { FeatureUpgradePrompt } from './FeatureUpgradePrompt';

interface AuthenticationGateProps {
  featureType: PremiumFeatureType;
  dataProcessingRequired?: boolean;
  children: React.ReactNode;
  fallbackComponent?: React.ComponentType;
  onAccessGranted?: () => void;
  onAccessDenied?: (reason: string) => void;
}

/**
 * AuthenticationGate - Controls feature access with authentication and subscription gating
 */
export const AuthenticationGate: React.FC<AuthenticationGateProps> = ({
  featureType,
  dataProcessingRequired = false,
  children,
  fallbackComponent: FallbackComponent,
  onAccessGranted,
  onAccessDenied
}) => {
  const [accessResult, setAccessResult] = useState<FeatureAccessResult | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);
  const [showSignUp, setShowSignUp] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const { validateFeatureAccess, currentUser, isLoading: authLoading } = useClerkAuth();

  // Check feature access when component mounts or dependencies change
  useEffect(() => {
    const checkAccess = async () => {
      setIsLoading(true);
      setError(null);
      
      try {
        const result = await validateFeatureAccess(featureType, dataProcessingRequired);
        setAccessResult(result);
        
        if (result.hasAccess) {
          onAccessGranted?.();
        } else {
          onAccessDenied?.(result.reason);
        }
      } catch (error) {
        console.error('Error checking feature access:', error);
        setError('Unable to verify access. Please try again.');
        
        // Default to no access on error
        const errorResult: FeatureAccessResult = {
          hasAccess: false,
          reason: 'authentication_required',
          upgradePrompt: 'Unable to verify access. Please try signing in.',
          allowedActions: ['sign_in', 'create_account', 'retry']
        };
        setAccessResult(errorResult);
        onAccessDenied?.('error');
      } finally {
        setIsLoading(false);
      }
    };

    // Don't check access if auth is still loading
    if (!authLoading) {
      checkAccess();
    }
  }, [featureType, dataProcessingRequired, currentUser, authLoading, validateFeatureAccess, onAccessGranted, onAccessDenied]);

  // Handle successful authentication
  const handleAuthSuccess = async () => {
    setShowSignIn(false);
    setShowSignUp(false);
    
    // Refresh access check after successful authentication
    setIsLoading(true);
    try {
      const result = await validateFeatureAccess(featureType, dataProcessingRequired);
      setAccessResult(result);
      
      if (result.hasAccess) {
        onAccessGranted?.();
      }
    } catch (error) {
      console.error('Error rechecking access after authentication:', error);
      setError('Authentication successful, but unable to verify feature access.');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle retry access check
  const handleRetry = () => {
    setError(null);
    setIsLoading(true);
    
    // Trigger access check by updating a dependency
    setTimeout(() => {
      validateFeatureAccess(featureType, dataProcessingRequired)
        .then(result => {
          setAccessResult(result);
          if (result.hasAccess) {
            onAccessGranted?.();
          } else {
            onAccessDenied?.(result.reason);
          }
        })
        .catch(error => {
          console.error('Retry failed:', error);
          setError('Retry failed. Please check your connection and try again.');
        })
        .finally(() => setIsLoading(false));
    }, 500);
  };

  // Loading state
  if (isLoading || authLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-3 text-gray-600">Checking access...</span>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="p-4 text-center">
        <div className="text-red-600 mb-4">{error}</div>
        <button
          onClick={handleRetry}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  // No access result (shouldn't happen, but handle gracefully)
  if (!accessResult) {
    return (
      <div className="p-4 text-center text-red-600">
        Unable to check feature access. Please try again.
        <button
          onClick={handleRetry}
          className="ml-2 px-3 py-1 bg-gray-200 text-gray-700 rounded hover:bg-gray-300"
        >
          Retry
        </button>
      </div>
    );
  }

  // Access granted - render children
  if (accessResult.hasAccess) {
    return <>{children}</>;
  }

  // Access denied - show appropriate gate
  return (
    <>
      <FeatureUpgradePrompt
        featureType={featureType}
        accessResult={accessResult}
        onSignIn={() => setShowSignIn(true)}
        onSignUp={() => setShowSignUp(true)}
        onUpgrade={() => {
          // Handle subscription upgrade
          console.log('Upgrade subscription for:', featureType);
          // TODO: Implement subscription upgrade flow
        }}
        onGrantConsent={() => {
          // Handle privacy consent granting
          console.log('Grant consent for:', featureType);
          // TODO: Implement consent granting flow
        }}
        fallbackComponent={FallbackComponent}
      />
      
      {/* Sign In Modal */}
      {showSignIn && (
        <SignInModal
          isOpen={showSignIn}
          onClose={() => setShowSignIn(false)}
          onSuccess={handleAuthSuccess}
          onSwitchToSignUp={() => {
            setShowSignIn(false);
            setShowSignUp(true);
          }}
        />
      )}
      
      {/* Sign Up Modal */}
      {showSignUp && (
        <SignUpModal
          isOpen={showSignUp}
          onClose={() => setShowSignUp(false)}
          onSuccess={handleAuthSuccess}
          onSwitchToSignIn={() => {
            setShowSignUp(false);
            setShowSignIn(true);
          }}
        />
      )}
    </>
  );
};

export default AuthenticationGate;