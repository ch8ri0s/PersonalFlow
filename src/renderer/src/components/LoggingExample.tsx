import React, { useState, FormEvent, ChangeEvent } from 'react';
// Type definition for the logger
interface Logger {
  info: (message: string, data?: Record<string, any>) => void;
  warn: (message: string, data?: Record<string, any>) => void;
  error: (message: string | Error, data?: Record<string, any>) => void;
  debug: (message: string, data?: Record<string, any>) => void;
}

// Import with type annotation
const { logger } = require('../utils/logger') as { logger: Logger };

interface LogResponse {
  success: boolean;
  message: string;
}

/**
 * Example component that demonstrates the use of the logger
 */
function LoggingExample() {
  const [logLevel, setLogLevel] = useState<string>('info');
  const [message, setMessage] = useState<string>('');
  const [data, setData] = useState<string>('{}');
  const [response, setResponse] = useState<LogResponse | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    try {
      // Parse the data JSON or use empty object if invalid
      let parsedData: Record<string, any> = {};
      try {
        parsedData = JSON.parse(data);
      } catch (err) {
        setResponse({
          success: false,
          message: 'Invalid JSON data. Using empty object instead.',
        });
        parsedData = {};
      }

      // Log the message using the appropriate level
      switch (logLevel) {
        case 'info':
          logger.info(message, parsedData);
          break;
        case 'warn':
          logger.warn(message, parsedData);
          break;
        case 'error':
          logger.error(message, parsedData);
          break;
        case 'debug':
          logger.debug(message, parsedData);
          break;
        default:
          logger.info(message, parsedData);
      }

      setResponse({
        success: true,
        message: `Successfully logged message with level: ${logLevel}`,
      });
    } catch (error: unknown) {
      setResponse({
        success: false,
        message: `Error logging message: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      });
    }
  };

  const logTest = () => {
    logger.info('This is an info message from the logger test');
    logger.warn('This is a warning message from the logger test');
    logger.error('This is an error message from the logger test', {
      details: 'Some error details',
    });
    logger.debug('This is a debug message from the logger test', {
      debugData: 123,
    });

    // Test error object logging
    try {
      throw new Error('Test error object');
    } catch (error: unknown) {
      if (error instanceof Error) {
        logger.error(error, { context: 'Testing error object logging' });
      } else {
        logger.error('Unknown error occurred', {
          context: 'Testing error object logging',
        });
      }
    }

    setResponse({
      success: true,
      message: 'Test logs sent. Check the console and main process logs.',
    });
  };

  return (
    <div className="logging-example">
      <h2>Logger Testing</h2>

      <div className="card mb-4">
        <div className="card-body">
          <h5 className="card-title">Test All Log Levels</h5>
          <button className="btn btn-primary" onClick={logTest}>
            Send Test Logs
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-body">
          <h5 className="card-title">Custom Log</h5>

          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label htmlFor="logLevel" className="form-label">
                Log Level
              </label>
              <select
                id="logLevel"
                className="form-select"
                value={logLevel}
                onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                  setLogLevel(e.target.value)
                }
              >
                <option value="info">Info</option>
                <option value="warn">Warning</option>
                <option value="error">Error</option>
                <option value="debug">Debug</option>
              </select>
            </div>

            <div className="mb-3">
              <label htmlFor="message" className="form-label">
                Message
              </label>
              <input
                type="text"
                className="form-control"
                id="message"
                value={message}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  setMessage(e.target.value)
                }
                required
              />
            </div>

            <div className="mb-3">
              <label htmlFor="data" className="form-label">
                Data (JSON)
              </label>
              <textarea
                className="form-control"
                id="data"
                rows={4}
                value={data}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                  setData(e.target.value)
                }
                placeholder="{}"
              />
              <small className="form-text text-muted">
                Enter valid JSON or leave as empty object.
              </small>
            </div>

            <button type="submit" className="btn btn-primary">
              Send Log
            </button>
          </form>

          {response && (
            <div
              className={`alert mt-3 ${
                response.success ? 'alert-success' : 'alert-danger'
              }`}
            >
              {response.message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default LoggingExample;
