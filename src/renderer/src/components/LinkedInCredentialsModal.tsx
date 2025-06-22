import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { X, User, Lock, Check, Loader2, CheckCircle, XCircle, AlertCircle, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from './ui/button';
import type { ElectronAPI } from '../types/electron';

export interface LinkedInCredentialsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LinkedInCredentialsModal({ isOpen, onClose }: LinkedInCredentialsModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [show2FAInfo, setShow2FAInfo] = useState(false);
  const [validationErrors, setValidationErrors] = useState<{
    email?: string;
    password?: string;
    general?: string;
  }>({});
  const [credentialStatus, setCredentialStatus] = useState<{
    hasCredentials: boolean;
    accessible: boolean;
    isLoggedIn: boolean;
    lastChecked: string | null;
    email?: string;
    credentialIntegrity?: string;
  }>({
    hasCredentials: false,
    accessible: false,
    isLoggedIn: false,
    lastChecked: null
  });

  // Fetch current LinkedIn credential status with enhanced validation
  useEffect(() => {
    if (isOpen) {
      checkCredentialStatus();
    }
  }, [isOpen]);

  const checkCredentialStatus = async () => {
    try {
      setIsLoading(true);
      const status = await window.api['linkedin:getCredentialStatus']();
      setCredentialStatus(status);
      
      if (status.hasCredentials && status.accessible) {
        const credentials = await window.api['linkedin:getCredentials']();
        if (credentials && credentials.email) {
          setEmail(credentials.email);
          setPassword(''); // Don't pre-fill password for security
        }
      }
      
      // Show helpful messages based on status
      if (status.hasCredentials && !status.accessible) {
        toast.error('LinkedIn credentials found but cannot be accessed. Please re-enter your credentials.');
      } else if (status.hasCredentials && status.accessible && !status.isLoggedIn) {
        toast('LinkedIn credentials found but session expired. You may need to re-validate.');
      }
    } catch (error) {
      console.error('Failed to get LinkedIn credential status:', error);
      toast.error('Failed to check LinkedIn credentials');
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleSave = async () => {
    // Clear previous errors
    setValidationErrors({});
    
    if (!email || !password) {
      const errors: typeof validationErrors = {};
      if (!email) errors.email = 'Email is required';
      if (!password) errors.password = 'Password is required';
      setValidationErrors(errors);
      toast.error('Please fill in all required fields');
      return;
    }
    
    // Client-side validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setValidationErrors({ email: 'Please enter a valid email address' });
      toast.error('Please enter a valid email address');
      return;
    }
    
    if (password.length < 8) {
      setValidationErrors({ password: 'Password must be at least 8 characters long' });
      toast.error('Password must be at least 8 characters long');
      return;
    }
    
    setIsLoading(true);
    setIsValidating(true);
    setShow2FAInfo(false);
    
    try {
      toast('Saving and validating credentials (2FA may be required)...');

      // Save credentials with comprehensive validation
      const result = await window.api['linkedin:saveCredentials']({
        email,
        password
      });
      
      if (result.success) {
        // Handle validation errors from server
        if (result.validationErrors) {
          setValidationErrors(result.validationErrors);
          toast.error(result.message);
          return;
        }
        
        // Check login validation results
        if (result.loginValidation) {
          if (result.loginValidation.success) {
            toast.success('LinkedIn credentials saved and validated successfully!');
            await checkCredentialStatus();
            onClose();
          } else if (result.requires2FA) {
            setShow2FAInfo(true);
            toast('Please complete 2FA verification in the browser window that opened.');
            // Don't close modal - let user complete 2FA
          } else {
            toast.error(`Credentials saved but login validation failed: ${result.loginValidation.message}`);
            await checkCredentialStatus();
          }
        } else {
          toast.success('LinkedIn credentials saved successfully');
          await checkCredentialStatus();
          onClose();
        }
      } else {
        // Handle validation errors
        if (result.validationErrors) {
          setValidationErrors(result.validationErrors);
        }
        toast.error(result.message || 'Failed to save credentials');
      }
    } catch (error) {
      console.error('Error saving LinkedIn credentials:', error);
      setValidationErrors({ general: 'An unexpected error occurred' });
      toast.error('An error occurred while saving LinkedIn credentials');
    } finally {
      setIsLoading(false);
      setIsValidating(false);
    }
  };
  
  const handleValidateLogin = async () => {
    setIsLoading(true);
    setShow2FAInfo(false);
    
    try {
      toast('Validating LinkedIn login (2FA may be required)...');
      
      const result = await window.api['linkedin:validateLogin']();
      
      if (result.success) {
        toast.success('LinkedIn login validated successfully!');
        await checkCredentialStatus();
      } else if (result.requires2FA) {
        setShow2FAInfo(true);
        toast('Please complete 2FA verification in the browser window.');
      } else {
        toast.error(result.message || 'Login validation failed');
      }
    } catch (error) {
      console.error('Error validating LinkedIn login:', error);
      toast.error('An error occurred while validating LinkedIn login');
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleClearCredentials = async () => {
    setIsLoading(true);
    
    try {
      const result = await window.api['linkedin:clearCredentials']();
      
      if (result.success && result.verified) {
        toast.success('LinkedIn credentials cleared successfully');
        setEmail('');
        setPassword('');
        setValidationErrors({});
        setShow2FAInfo(false);
        await checkCredentialStatus();
      } else {
        toast.error(result.message || 'Failed to clear credentials');
      }
    } catch (error) {
      console.error('Error clearing LinkedIn credentials:', error);
      toast.error('An error occurred while clearing LinkedIn credentials');
    } finally {
      setIsLoading(false);
    }
  };
  
  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Never';
    return new Date(dateString).toLocaleString();
  };

  const getStatusColor = () => {
    if (!credentialStatus.hasCredentials) return 'text-gray-500';
    if (!credentialStatus.accessible) return 'text-red-500';
    if (!credentialStatus.isLoggedIn) return 'text-yellow-500';
    return 'text-green-500';
  };

  const getStatusText = () => {
    if (!credentialStatus.hasCredentials) return 'No credentials stored';
    if (!credentialStatus.accessible) return 'Credentials inaccessible';
    if (!credentialStatus.isLoggedIn) return 'Session expired';
    return 'Logged in and validated';
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>LinkedIn Credentials</DialogTitle>
        <DialogDescription>
          Connect your LinkedIn account for contact enrichment. Credentials are validated automatically upon saving.
        </DialogDescription>
        <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-6 relative dark:bg-gray-800">
          <div className="absolute right-4 top-4">
            <button 
              onClick={onClose}
              className="rounded-full p-1 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              <X size={20} />
            </button>
          </div>
          
          <div className="mb-6">
            {/* Enhanced Status Display */}
            <div className="bg-gray-50 dark:bg-gray-700 rounded-lg p-4 mb-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium dark:text-gray-300">Connection Status</span>
                {credentialStatus.isLoggedIn ? (
                  <div className="flex items-center text-green-600 dark:text-green-400">
                    <CheckCircle size={16} className="mr-1" />
                    <span className="text-sm font-semibold">Connected</span>
                  </div>
                ) : (
                  <div className="flex items-center text-red-600 dark:text-red-400">
                    <XCircle size={16} className="mr-1" />
                    <span className="text-sm font-semibold">Not Connected</span>
                  </div>
                )}
              </div>
              
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium dark:text-gray-300">Credentials:</span>
                <span className={`font-semibold ${credentialStatus.hasCredentials ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  {credentialStatus.hasCredentials ? 'Saved' : 'Not Configured'}
                </span>
              </div>
              
              <div className="flex items-center justify-between text-sm mt-1">
                <span className="font-medium dark:text-gray-300">Last Checked:</span>
                <span className="font-semibold dark:text-gray-300 text-xs">
                  {formatDate(credentialStatus.lastChecked)}
                </span>
              </div>
            </div>
          </div>
          
          <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 dark:text-white">
                  LinkedIn Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-gray-400">
                    <User size={18} />
                  </div>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-gray-50 border border-gray-300 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white"
                    placeholder="your.email@example.com"
                    required
                    disabled={isLoading}
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium mb-1 dark:text-white">
                  LinkedIn Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-gray-400">
                    <Lock size={18} />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="bg-gray-50 border border-gray-300 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white"
                    placeholder="••••••••"
                    required
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-500"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {isValidating && (
                  <div className="flex items-center text-sm text-blue-600 dark:text-blue-400 mt-1">
                    <AlertCircle size={14} className="mr-1" />
                    A browser window may open for 2FA verification
                  </div>
                )}
              </div>
              
              <div className="flex justify-between space-x-4 mt-6">
                <button
                  type="button"
                  onClick={handleClearCredentials}
                  disabled={isLoading || !credentialStatus.hasCredentials}
                  className="px-4 py-2 text-sm font-medium text-red-600 hover:text-red-700 disabled:opacity-50 disabled:cursor-not-allowed dark:text-red-400 dark:hover:text-red-300"
                >
                  Clear Credentials
                </button>
                
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <div className="flex items-center">
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {isValidating ? 'Validating...' : 'Saving...'}
                    </div>
                  ) : (
                    credentialStatus.hasCredentials ? 'Update & Validate' : 'Save & Validate'
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default LinkedInCredentialsModal;
