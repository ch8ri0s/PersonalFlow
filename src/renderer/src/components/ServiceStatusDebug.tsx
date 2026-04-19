// SPDX-License-Identifier: EUPL-1.2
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

interface ServiceStatusDebugProps {
  'data-testid'?: string;
}

export const ServiceStatusDebug: React.FC<ServiceStatusDebugProps> = ({
  'data-testid': dataTestId,
}) => {
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  // Only show in development mode
  const isDevelopment = process.env.NODE_ENV === 'development';

  const checkStatus = async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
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
    if (isVisible && isDevelopment) {
      checkStatus();
    }
  }, [isVisible, isDevelopment]);

  if (!isDevelopment) {
    return null;
  }

  if (!isVisible) {
    return (
      <div
        className="fixed bottom-4 right-4 z-50"
        data-testid={
          dataTestId
            ? `${dataTestId}-toggle-container`
            : 'service-status-debug-toggle-container'
        }
      >
        <Button
          onClick={() => setIsVisible(true)}
          variant="outline"
          size="sm"
          data-testid={
            dataTestId
              ? `${dataTestId}-toggle-button`
              : 'service-status-debug-toggle-button'
          }
        >
          🔧 Debug Services
        </Button>
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-4 right-4 z-50 bg-white dark:bg-gray-800 border rounded-lg shadow-lg p-4 max-w-md max-h-96 overflow-y-auto"
      data-testid={dataTestId || 'service-status-debug'}
    >
      <div
        className="flex justify-between items-center mb-3"
        data-testid={
          dataTestId ? `${dataTestId}-header` : 'service-status-debug-header'
        }
      >
        <h3
          className="font-bold text-sm"
          data-testid={
            dataTestId ? `${dataTestId}-title` : 'service-status-debug-title'
          }
        >
          Service Status Debug
        </h3>
        <Button
          onClick={() => setIsVisible(false)}
          variant="ghost"
          size="sm"
          data-testid={
            dataTestId
              ? `${dataTestId}-close-button`
              : 'service-status-debug-close-button'
          }
        >
          ✕
        </Button>
      </div>

      {status && (
        <div
          className="space-y-3 text-xs"
          data-testid={
            dataTestId
              ? `${dataTestId}-content`
              : 'service-status-debug-content'
          }
        >
          <div
            className="grid grid-cols-2 gap-2"
            data-testid={
              dataTestId
                ? `${dataTestId}-status-grid`
                : 'service-status-debug-status-grid'
            }
          >
            <div
              data-testid={
                dataTestId
                  ? `${dataTestId}-ready-status`
                  : 'service-status-debug-ready-status'
              }
            >
              Ready:{' '}
              <span
                className={status.ready ? 'text-green-600' : 'text-red-600'}
              >
                {status.ready ? '✅' : '❌'}
              </span>
            </div>
            <div
              data-testid={
                dataTestId
                  ? `${dataTestId}-core-ready-status`
                  : 'service-status-debug-core-ready-status'
              }
            >
              Core Ready:{' '}
              <span
                className={
                  status.coreServicesReady ? 'text-green-600' : 'text-red-600'
                }
              >
                {status.coreServicesReady ? '✅' : '❌'}
              </span>
            </div>
            <div
              data-testid={
                dataTestId
                  ? `${dataTestId}-initializing-status`
                  : 'service-status-debug-initializing-status'
              }
            >
              Initializing: {status.initializing ? '⏳' : '✅'}
            </div>
            <div
              data-testid={
                dataTestId
                  ? `${dataTestId}-complete-status`
                  : 'service-status-debug-complete-status'
              }
            >
              Complete: {status.initializationComplete ? '✅' : '⏳'}
            </div>
          </div>

          <div
            data-testid={
              dataTestId
                ? `${dataTestId}-available-services`
                : 'service-status-debug-available-services'
            }
          >
            <strong>
              Available ({status.availableServices.length}/
              {status.totalServices}):
            </strong>
            <div
              className="bg-green-50 dark:bg-green-900/20 p-2 rounded text-green-700 dark:text-green-300 max-h-32 overflow-y-auto"
              data-testid={
                dataTestId
                  ? `${dataTestId}-available-services-list`
                  : 'service-status-debug-available-services-list'
              }
            >
              {status.availableServices.map((service) => (
                <div
                  key={service}
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-available-service-${service}`
                      : `service-status-debug-available-service-${service}`
                  }
                >
                  ✅ {service}
                </div>
              ))}
            </div>
          </div>

          {status.unavailableServices.length > 0 && (
            <div
              data-testid={
                dataTestId
                  ? `${dataTestId}-unavailable-services`
                  : 'service-status-debug-unavailable-services'
              }
            >
              <strong>
                Unavailable ({status.unavailableServices.length}):
              </strong>
              <div
                className="bg-red-50 dark:bg-red-900/20 p-2 rounded text-red-700 dark:text-red-300 max-h-32 overflow-y-auto"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-unavailable-services-list`
                    : 'service-status-debug-unavailable-services-list'
                }
              >
                {status.unavailableServices.map((service) => (
                  <div
                    key={service}
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-unavailable-service-${service}`
                        : `service-status-debug-unavailable-service-${service}`
                    }
                  >
                    ❌ {service}
                  </div>
                ))}
              </div>
            </div>
          )}

          <Button
            onClick={checkStatus}
            variant="outline"
            size="sm"
            className="w-full"
            data-testid={
              dataTestId
                ? `${dataTestId}-refresh-button`
                : 'service-status-debug-refresh-button'
            }
          >
            🔄 Refresh Status
          </Button>
        </div>
      )}
    </div>
  );
};
