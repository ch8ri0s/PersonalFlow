// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
import { frontendLogger } from '../services/FrontendLogger';
import './LoggingExample.css'; // Assume we'll create this CSS file separately

interface LoggingExampleProps {
  userId?: string;
}

 
const LoggingExample: React.FC<LoggingExampleProps> = ({ userId }) => {
  const [logCount, setLogCount] = useState<number>(0);

  // Set user ID when it changes
  useEffect(() => {
    if (userId) {
      frontendLogger.setUserId(userId);
      frontendLogger.info('User ID set in logger', { userId });
    }
  }, [userId]);

  // Example of logging different levels
  const logDebugMessage = () => {
    frontendLogger.debug('Debug message from component', {
      component: 'LoggingExample',
      action: 'debug-button',
    });
    incrementCount();
  };

  const logInfoMessage = () => {
    frontendLogger.info('Info message from component', {
      component: 'LoggingExample',
      action: 'info-button',
    });
    incrementCount();
  };

  const logWarningMessage = () => {
    frontendLogger.warn('Warning message from component', {
      component: 'LoggingExample',
      action: 'warning-button',
    });
    incrementCount();
  };

  const logErrorMessage = () => {
    frontendLogger.error('Error message from component', {
      component: 'LoggingExample',
      action: 'error-button',
    });
    incrementCount();
  };

  // Example of logging an Error object
  const logErrorObject = () => {
    try {
      // Simulate an error
      throw new Error('This is a simulated error');
    } catch (error) {
      frontendLogger.error(error as Error, {
        component: 'LoggingExample',
        action: 'error-object-button',
      });
      incrementCount();
    }
  };

  // Example of manually flushing logs to backend
  const flushLogs = async () => {
    try {
      await frontendLogger.flushLogsToBackend();
      frontendLogger.info('Logs flushed manually', {
        component: 'LoggingExample',
        action: 'flush-button',
      });
      incrementCount();
    } catch (error) {
      frontendLogger.error('Error flushing logs', { error: String(error) });
    }
  };

  const incrementCount = () => {
    setLogCount((prev) => prev + 1);
  };

  return (
    <div className="logging-example">
      <h2>Frontend Logging Example</h2>
      <p>Logs generated: {logCount}</p>

      <div className="buttons">
        <button onClick={logDebugMessage} className="debug-button">
          Log Debug Message
        </button>

        <button onClick={logInfoMessage} className="info-button">
          Log Info Message
        </button>

        <button onClick={logWarningMessage} className="warning-button">
          Log Warning Message
        </button>

        <button onClick={logErrorMessage} className="error-button">
          Log Error Message
        </button>

        <button onClick={logErrorObject} className="error-object-button">
          Log Error Object
        </button>

        <button onClick={flushLogs} className="flush-button">
          Flush Logs to Backend
        </button>
      </div>

      <div className="note">
        <p>
          <strong>Note:</strong> Logs are automatically sent to the backend in
          batches or when the buffer fills up. The {'Flush'} button manually
          sends any pending logs.
        </p>
        <p>
          Check the Developer Console to see the logs appear in the frontend,
          and check the backend logs to confirm they were received.
        </p>
      </div>
    </div>
  );
};

export default LoggingExample;
