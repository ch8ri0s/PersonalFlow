# Renderer Logging System

This directory contains utilities for the renderer process, including a logging system that integrates with the backend logger.

## Logger

The `logger.js` file provides a logging utility for the frontend that forwards logs to the main process through IPC. It maintains a similar API to the backend logger for consistency.

### Features

- Supports multiple log levels: debug, info, warn, error
- Logs to console in the renderer process
- Forwards logs to the main process for persistent file logging
- Handles Error objects with stack traces
- Configurable options

### Usage

```js
import { logger } from '../utils/logger';

// Basic usage
logger.info('This is an info message');
logger.warn('This is a warning message');
logger.error('This is an error message');
logger.debug('This is a debug message'); // Only shown in development or if debug level is set

// With additional data
logger.info('Process completed', { items: 5, time: '2ms' });

// Logging errors with stack traces
try {
  throw new Error('Something went wrong');
} catch (error) {
  logger.error(error, { context: 'During API call' });
}
```

### Configuration

You can configure the logger using the `setOptions` method:

```js
logger.setOptions({
  level: 'debug', // 'debug', 'info', 'warn', 'error'
  timestamp: true, // Include timestamp in logs
  console: true, // Output to console
  sendToMain: true, // Forward to main process
});
```

## Integration with Main Process

Logs are sent to the main process via the IPC 'log' channel, where they are processed by the main process logger and can be written to log files based on the backend logger configuration.

## Demo Component

A `LoggingExample` component is provided to demonstrate the usage of the logger. It can be accessed from the Settings page in the Logging tab.

## Implementation Details

1. The renderer logger is a singleton instance that provides methods for different log levels
2. Logs are formatted with timestamps and structured data
3. The IPC bridge in the preload script exposes the `log` method to the renderer
4. The system handlers in the main process receive log messages and forward them to the backend logger
5. Source information is added to distinguish logs from the renderer vs. main process
