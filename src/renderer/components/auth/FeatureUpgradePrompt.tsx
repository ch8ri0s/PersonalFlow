/**
 * Feature Upgrade Prompt Component
 * 
 * Displays appropriate messaging and actions when users encounter premium feature gates.
 * Provides clear upgrade paths while showing fallback options.
 */

import React from 'react';
import { 
  Crown, 
  Sparkles, 
  Shield, 
  Users, 
  ArrowRight, 
  Lock,
  CheckCircle,
  Info
} from 'lucide-react';
import { PremiumFeatureType, FeatureAccessResult } from '../../../types/ClerkTypes';

interface FeatureUpgradePromptProps {
  featureType: PremiumFeatureType;
  accessResult: FeatureAccessResult;
  onSignIn?: () => void;
  onSignUp?: () => void;
  onUpgrade?: () => void;
  onGrantConsent?: () => void;
  fallbackComponent?: React.ComponentType;
}

/**
 * FeatureUpgradePrompt - Shows appropriate upgrade messaging based on access gate
 */
export const FeatureUpgradePrompt: React.FC<FeatureUpgradePromptProps> = ({
  featureType,
  accessResult,
  onSignIn,
  onSignUp,
  onUpgrade,
  onGrantConsent,
  fallbackComponent: FallbackComponent
}) => {
  // Get feature display information
  const getFeatureInfo = (type: PremiumFeatureType) => {
    const featureMap = {
      [PremiumFeatureType.AI_COMPANY_INTELLIGENCE]: {
        icon: <Sparkles className="w-6 h-6" />,
        title: 'AI Company Intelligence',
        description: 'Automatically extract and analyze company information using advanced AI to enhance your relationship management.',
        benefits: [
          'Automatic company data extraction',
          'Industry analysis and insights',
          'Competitive intelligence',
          'Growth tracking and trends'
        ]
      },
      [PremiumFeatureType.ADVANCED_ANALYTICS]: {
        icon: <Crown className="w-6 h-6" />,
        title: 'Advanced Analytics',
        description: 'Get deep insights into your relationship network with advanced analytics and beautiful visualizations.',
        benefits: [
          'Network relationship mapping',
          'Contact interaction analytics',
          'Relationship health scoring',
          'Growth opportunity identification'
        ]
      },
      [PremiumFeatureType.CLOUD_BACKUP]: {
        icon: <Shield className="w-6 h-6" />,
        title: 'Cloud Backup',
        description: 'Securely backup your data to the cloud with end-to-end encryption and privacy controls.',
        benefits: [
          'Encrypted cloud storage',
          'Automatic daily backups',
          'Cross-device synchronization',
          'Disaster recovery protection'
        ]
      },
      [PremiumFeatureType.TEAM_COLLABORATION]: {
        icon: <Users className="w-6 h-6" />,
        title: 'Team Collaboration',
        description: 'Share contacts and collaborate with your team while maintaining individual privacy boundaries.',
        benefits: [
          'Shared contact management',
          'Team activity tracking',
          'Role-based permissions',
          'Private note preservation'
        ]
      }
    };

    return featureMap[type] || {
      icon: <Lock className="w-6 h-6" />,
      title: getFeatureDisplayName(type),
      description: 'Premium feature that enhances your CRM experience.',
      benefits: ['Enhanced functionality', 'Professional features', 'Advanced capabilities']
    };
  };

  const getFeatureDisplayName = (type: PremiumFeatureType): string => {
    return type.split('_').map(word => 
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ');
  };

  const featureInfo = getFeatureInfo(featureType);

  // Render based on access gate type
  switch (accessResult.gate) {
    case 'authentication':
      return (
        <div className="max-w-2xl mx-auto p-6">
          {/* Feature Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-100 text-blue-600 mb-4">
              {featureInfo.icon}
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              {featureInfo.title}
            </h2>
            <p className="text-gray-600 max-w-lg mx-auto">
              {featureInfo.description}
            </p>
          </div>

          {/* Privacy Notice */}
          <div className="mb-8 p-4 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex items-start">
              <Shield className="flex-shrink-0 w-5 h-5 text-blue-600 mt-0.5" />
              <div className="ml-3">
                <h4 className="text-sm font-semibold text-blue-900 mb-1">
                  Your Privacy is Protected
                </h4>
                <p className="text-sm text-blue-800">
                  Your data remains local and encrypted. Authentication only enables premium features 
                  and gives you control over what gets processed.
                </p>
              </div>
            </div>
          </div>

          {/* Feature Benefits */}
          <div className="mb-8">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              What you'll get:
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {featureInfo.benefits.map((benefit, index) => (
                <div key={index} className="flex items-center">
                  <CheckCircle className="w-5 h-5 text-green-600 mr-3 flex-shrink-0" />
                  <span className="text-gray-700">{benefit}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            {onSignIn && (
              <button
                onClick={onSignIn}
                className="flex-1 flex items-center justify-center px-6 py-3 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
              >
                Sign In
                <ArrowRight className="ml-2 w-4 h-4" />
              </button>
            )}
            {onSignUp && (
              <button
                onClick={onSignUp}
                className="flex-1 flex items-center justify-center px-6 py-3 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
              >
                Create Account
              </button>
            )}
          </div>

          {/* Fallback Options */}
          {FallbackComponent && (
            <div className="mt-8 pt-6 border-t border-gray-200">
              <p className="text-sm text-gray-600 text-center mb-4">
                Or continue with basic features:
              </p>
              <FallbackComponent />
            </div>
          )}
        </div>
      );

    case 'subscription':
      return (
        <div className="max-w-2xl mx-auto p-6">
          {/* Feature Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-blue-600 text-white mb-4">
              <Crown className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              Upgrade to Premium
            </h2>
            <p className="text-gray-600 max-w-lg mx-auto">
              {accessResult.upgradePrompt || `${featureInfo.title} requires a premium subscription.`}
            </p>
          </div>

          {/* Pricing Card */}
          <div className="mb-8 p-6 border border-gray-200 rounded-xl shadow-sm">
            <div className="text-center mb-6">
              <div className="text-3xl font-bold text-gray-900 mb-2">
                $9.99<span className="text-lg text-gray-600 font-normal">/month</span>
              </div>
              <p className="text-gray-600">Everything you need for professional CRM</p>
            </div>

            <div className="space-y-3">
              {[
                'AI Company Intelligence',
                'Advanced Analytics Dashboard',
                'Secure Cloud Backup',
                'Premium Support',
                'Priority Feature Updates'
              ].map((feature, index) => (
                <div key={index} className="flex items-center">
                  <CheckCircle className="w-5 h-5 text-green-600 mr-3 flex-shrink-0" />
                  <span className="text-gray-700">{feature}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            {onUpgrade && (
              <button
                onClick={onUpgrade}
                className="flex-1 flex items-center justify-center px-6 py-3 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transition-all"
              >
                Upgrade to Premium
                <Crown className="ml-2 w-4 h-4" />
              </button>
            )}
            <button className="flex-1 px-6 py-3 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors">
              Learn More
            </button>
          </div>

          {/* Money Back Guarantee */}
          <div className="mt-6 text-center">
            <p className="text-sm text-gray-600">
              30-day money-back guarantee • Cancel anytime • Your data stays with you
            </p>
          </div>

          {/* Fallback Options */}
          {FallbackComponent && (
            <div className="mt-8 pt-6 border-t border-gray-200">
              <p className="text-sm text-gray-600 text-center mb-4">
                Continue with free features:
              </p>
              <FallbackComponent />
            </div>
          )}
        </div>
      );

    case 'privacy_consent':
      return (
        <div className="max-w-2xl mx-auto p-6">
          {/* Feature Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 text-green-600 mb-4">
              <Shield className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              Privacy Permission Required
            </h2>
            <p className="text-gray-600 max-w-lg mx-auto">
              {featureInfo.title} uses AI to process your data. You maintain complete control 
              and can revoke this permission at any time.
            </p>
          </div>

          {/* Data Processing Details */}
          <div className="mb-8 space-y-4">
            <div className="p-4 bg-green-50 rounded-lg border border-green-200">
              <h4 className="font-semibold text-green-900 mb-2">What data gets processed:</h4>
              <ul className="text-sm text-green-800 space-y-1">
                <li>• Contact names and company information</li>
                <li>• Email addresses (for company domain analysis)</li>
                <li>• Notes and interaction history (if relevant)</li>
              </ul>
            </div>

            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
              <h4 className="font-semibold text-blue-900 mb-2">Your privacy protections:</h4>
              <ul className="text-sm text-blue-800 space-y-1">
                <li>• Data is processed securely and not stored by AI services</li>
                <li>• You can revoke permission and delete all AI results anytime</li>
                <li>• Processing only happens when you explicitly use AI features</li>
                <li>• Full audit log of all AI processing activities</li>
              </ul>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3">
            {onGrantConsent && (
              <button
                onClick={onGrantConsent}
                className="flex-1 flex items-center justify-center px-6 py-3 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition-colors"
              >
                Review Privacy Settings
                <Shield className="ml-2 w-4 h-4" />
              </button>
            )}
            <button className="flex-1 px-6 py-3 border border-gray-300 rounded-lg shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors">
              Learn More About AI Processing
            </button>
          </div>

          {/* Privacy Note */}
          <div className="mt-6 p-3 bg-gray-50 rounded-lg">
            <div className="flex items-start">
              <Info className="flex-shrink-0 w-4 h-4 text-gray-600 mt-0.5" />
              <p className="ml-2 text-sm text-gray-700">
                <strong>Your control:</strong> You can enable or disable AI processing for each feature 
                independently, view all processing history, and delete AI-generated results at any time 
                from your privacy settings.
              </p>
            </div>
          </div>

          {/* Fallback Options */}
          {FallbackComponent && (
            <div className="mt-8 pt-6 border-t border-gray-200">
              <p className="text-sm text-gray-600 text-center mb-4">
                Or continue without AI features:
              </p>
              <FallbackComponent />
            </div>
          )}
        </div>
      );

    default:
      return (
        <div className="max-w-md mx-auto p-6 text-center">
          <Lock className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            Feature Unavailable
          </h3>
          <p className="text-gray-600 mb-4">
            {accessResult.message || 'This feature is not currently available.'}
          </p>
          {FallbackComponent && <FallbackComponent />}
        </div>
      );
  }
};

export default FeatureUpgradePrompt;