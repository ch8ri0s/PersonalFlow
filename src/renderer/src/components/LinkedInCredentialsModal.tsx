import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent } from './ui/dialog';
import { X, User, Lock, AlertCircle, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';

export interface LinkedInCredentialsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LinkedInCredentialsModal({ isOpen, onClose }: LinkedInCredentialsModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [credentialStatus, setCredentialStatus] = useState<{
    hasCredentials: boolean;
    isLoggedIn: boolean;
    lastChecked: string | null;
  }>({
    hasCredentials: false,
    isLoggedIn: false,
    lastChecked: null
  });

  // Fetch current LinkedIn credential status
  useEffect(() => {
    if (isOpen) {
      checkCredentialStatus();
    }
  }, [isOpen]);

  const checkCredentialStatus = async () => {
    try {
      const status = await window.api['linkedin:getCredentialStatus']();
      setCredentialStatus(status);
      
      if (status.hasCredentials) {
        const credentials = await window.api['linkedin:getCredentials']();
        if (credentials && credentials.email) {
          setEmail(credentials.email);
          setPassword(''); // Don't pre-fill password
        }
      }
    } catch (error) {
      console.error('Failed to get LinkedIn credential status:', error);
      toast.error('Failed to check LinkedIn credentials');
    }
  };
  
  const handleSave = async () => {
    if (!email || !password) {
      toast.error('Email and password are required');
      return;
    }
    
    setIsLoading(true);
    
    try {
      const result = await window.api['linkedin:saveCredentials']({
        email,
        password
      });
      
      if (result.success) {
        toast.success('LinkedIn credentials saved successfully');
        await checkCredentialStatus();
        onClose();
      } else {
        toast.error(`Failed to save credentials: ${result.message}`);
      }
    } catch (error) {
      console.error('Error saving LinkedIn credentials:', error);
      toast.error('An error occurred while saving LinkedIn credentials');
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleTestLogin = async () => {
    setIsLoading(true);
    
    try {
      const result = await window.api['linkedin:testLogin']();
      
      if (result.success) {
        toast.success('Successfully logged in to LinkedIn');
        await checkCredentialStatus();
      } else {
        toast.error(`Login test failed: ${result.message}`);
      }
    } catch (error) {
      console.error('Error testing LinkedIn login:', error);
      toast.error('An error occurred while testing LinkedIn login');
    } finally {
      setIsLoading(false);
    }
  };
  
  const handleClearCredentials = async () => {
    setIsLoading(true);
    
    try {
      await window.api['linkedin:clearCredentials']();
      toast.success('LinkedIn credentials cleared');
      setEmail('');
      setPassword('');
      await checkCredentialStatus();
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

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-6 relative dark:bg-gray-800">
          <div className="absolute right-4 top-4">
            <button 
              onClick={onClose}
              className="rounded-full p-1 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              <X size={20} />
            </button>
          </div>
          
          <h2 className="text-xl font-semibold mb-6 dark:text-white">LinkedIn Credentials</h2>
          
          <div className="mb-6">
            <div className="flex flex-col space-y-1 mb-3">
              <div className="flex items-center space-x-2 text-sm">
                <span className="font-medium dark:text-gray-300">Status:</span>
                <span className={`font-semibold ${credentialStatus.isLoggedIn ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  {credentialStatus.isLoggedIn ? 'Logged In' : 'Logged Out'}
                </span>
                {credentialStatus.isLoggedIn && <Check size={16} className="text-green-600 dark:text-green-400" />}
              </div>
              
              <div className="flex items-center space-x-2 text-sm">
                <span className="font-medium dark:text-gray-300">Credentials:</span>
                <span className={`font-semibold ${credentialStatus.hasCredentials ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  {credentialStatus.hasCredentials ? 'Saved' : 'Not Configured'}
                </span>
              </div>
              
              <div className="flex items-center space-x-2 text-sm">
                <span className="font-medium dark:text-gray-300">Last Checked:</span>
                <span className="font-semibold dark:text-gray-300">
                  {formatDate(credentialStatus.lastChecked)}
                </span>
              </div>
            </div>
            
            <div className="text-sm text-amber-600 bg-amber-50 p-3 rounded-md flex items-start space-x-2 dark:bg-amber-900/30 dark:text-amber-300">
              <AlertCircle size={18} className="mt-0.5 flex-shrink-0" />
              <p>
                Your credentials are saved locally and used only to enhance your contacts with LinkedIn data. 
                We don't share or transmit this information outside your device.
              </p>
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
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="bg-gray-50 border border-gray-300 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full pl-10 p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white"
                    placeholder="••••••••"
                    required
                  />
                </div>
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
                
                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={handleTestLogin}
                    disabled={isLoading || !credentialStatus.hasCredentials}
                    className="px-4 py-2 text-sm font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 disabled:cursor-not-allowed dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    Test Login
                  </button>
                  
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isLoading ? (
                      <div className="flex items-center">
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Saving...
                      </div>
                    ) : (
                      'Save Credentials'
                    )}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default LinkedInCredentialsModal;
