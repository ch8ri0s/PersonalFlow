/**
 * Service Status Debug Component
 * 
 * Shows the current service status for debugging purposes.
 * This can be temporarily added to any page to see what services are missing.
 */

import React, { useState, useEffect } from 'react';
import { logger } from '../utils/logger';
import { Button } from '../ui';

interface ServiceStatus {
  ready: boolean;
  initializing: boolean;
  initializationComplete: boolean;
  availableServices: string[];
  unavailableServices: string[];
  totalServices: number;
  coreServicesReady: boolean;
}

export const ServiceStatusDebug: React.FC = () => {
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  // Only show in development mode
  const isDevelopment = process.env.NODE_ENV === 'development';

  if (!isDevelopment) {
    return null;
  }

  const checkStatus = async () => {
    try {
      const result = await window.kg.isServicesReady();
      const statusData = result?.success ? result.data : result;
      if (statusData) {
        setStatus(statusData as any);
      }
      logger.info('Service Status Debug:', statusData);
    } catch (error) {
      logger.error('Failed to get service status:', error as any);
    }
  };

  useEffect(() => {
    if (isVisible) {
      checkStatus();
    }
  }, [isVisible]);

  if (!isVisible) {
    return (
      <div className="fixed bottom-4 right-4 z-50">
        <Button 
          onClick={() => setIsVisible(true)}
          variant="outline"
          size="sm"
        >
          🔧 Debug Services
        </Button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 bg-white dark:bg-gray-800 border rounded-lg shadow-lg p-4 max-w-md max-h-96 overflow-y-auto">
      <div className="flex justify-between items-center mb-3">
        <h3 className="font-bold text-sm">Service Status Debug</h3>
        <Button 
          onClick={() => setIsVisible(false)}
          variant="ghost"
          size="sm"
        >
          ✕
        </Button>
      </div>

      {status && (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>Ready: <span className={status.ready ? 'text-green-600' : 'text-red-600'}>
              {status.ready ? '✅' : '❌'}
            </span></div>
            <div>Core Ready: <span className={status.coreServicesReady ? 'text-green-600' : 'text-red-600'}>
              {status.coreServicesReady ? '✅' : '❌'}
            </span></div>
            <div>Initializing: {status.initializing ? '⏳' : '✅'}</div>
            <div>Complete: {status.initializationComplete ? '✅' : '⏳'}</div>
          </div>

          <div>
            <strong>Available ({status.availableServices.length}/{status.totalServices}):</strong>
            <div className="bg-green-50 dark:bg-green-900/20 p-2 rounded text-green-700 dark:text-green-300 max-h-32 overflow-y-auto">
              {status.availableServices.map(service => (
                <div key={service}>✅ {service}</div>
              ))}
            </div>
          </div>

          {status.unavailableServices.length > 0 && (
            <div>
              <strong>Unavailable ({status.unavailableServices.length}):</strong>
              <div className="bg-red-50 dark:bg-red-900/20 p-2 rounded text-red-700 dark:text-red-300 max-h-32 overflow-y-auto">
                {status.unavailableServices.map(service => (
                  <div key={service}>❌ {service}</div>
                ))}
              </div>
            </div>
          )}

          <Button 
            onClick={checkStatus}
            variant="outline"
            size="sm"
            className="w-full"
          >
            🔄 Refresh Status
          </Button>
        </div>
      )}
    </div>
  );
};