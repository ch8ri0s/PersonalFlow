/**
 * Simple logger utility for the application
 * Provides consistent logging with timestamps and levels
 */

const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const os = require('os');

// Define log levels
const LOG_LEVELS = {
  ERROR: 'ERROR',
  WARN: 'WARN',
  INFO: 'INFO',
  DEBUG: 'DEBUG'
};

// Configuration
const config = {
  logToFile: true,
  logLevel: process.env.NODE_ENV === 'development' ? LOG_LEVELS.DEBUG : LOG_LEVELS.INFO,
  logFilePath: app ? path.join(app.getPath('userData'), 'logs') : null,
  maxLogFiles: 5,
  maxLogSizeBytes: 5 * 1024 * 1024 // 5MB
};

// Ensure log directory exists
if (config.logToFile && config.logFilePath) {
  try {
    if (!fs.existsSync(config.logFilePath)) {
      fs.mkdirSync(config.logFilePath, { recursive: true });
    }
  } catch (error) {
    console.error('Failed to create log directory:', error);
    config.logToFile = false;
  }
}

// Get current log file path
function getLogFilePath() {
  if (!config.logFilePath) return null;
  
  const date = new Date();
  const fileName = `app-${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}.log`;
  return path.join(config.logFilePath, fileName);
}

// Format log message
function formatLogMessage(level, message, data) {
  const timestamp = new Date().toISOString();
  let logMessage = `[${timestamp}] ${level}: ${message}`;
  
  if (data) {
    if (data instanceof Error) {
      logMessage += `\n  Stack: ${data.stack || data.message}`;
    } else if (typeof data === 'object') {
      try {
        logMessage += `\n  Data: ${JSON.stringify(data, null, 2)}`;
      } catch (e) {
        logMessage += `\n  Data: [Object - Could not stringify]`;
      }
    } else {
      logMessage += `\n  Data: ${data}`;
    }
  }
  
  return logMessage;
}

// Write to log file
function writeToLogFile(message) {
  if (!config.logToFile || !config.logFilePath) return;
  
  try {
    const logFilePath = getLogFilePath();
    fs.appendFileSync(logFilePath, message + '\n');
    
    // Check file size and rotate if needed
    const stats = fs.statSync(logFilePath);
    if (stats.size > config.maxLogSizeBytes) {
      rotateLogFiles();
    }
  } catch (error) {
    console.error('Failed to write to log file:', error);
  }
}

// Rotate log files
function rotateLogFiles() {
  if (!config.logFilePath) return;
  
  try {
    const files = fs.readdirSync(config.logFilePath)
      .filter(file => file.startsWith('app-') && file.endsWith('.log'))
      .sort()
      .reverse();
    
    // Delete oldest files if we have more than maxLogFiles
    if (files.length >= config.maxLogFiles) {
      for (let i = config.maxLogFiles - 1; i < files.length; i++) {
        fs.unlinkSync(path.join(config.logFilePath, files[i]));
      }
    }
  } catch (error) {
    console.error('Failed to rotate log files:', error);
  }
}

// Logger implementation
const logger = {
  error(message, data) {
    const formattedMessage = formatLogMessage(LOG_LEVELS.ERROR, message, data);
    console.error(formattedMessage);
    writeToLogFile(formattedMessage);
  },
  
  warn(message, data) {
    if (this.isLevelEnabled(LOG_LEVELS.WARN)) {
      const formattedMessage = formatLogMessage(LOG_LEVELS.WARN, message, data);
      console.warn(formattedMessage);
      writeToLogFile(formattedMessage);
    }
  },
  
  info(message, data) {
    if (this.isLevelEnabled(LOG_LEVELS.INFO)) {
      const formattedMessage = formatLogMessage(LOG_LEVELS.INFO, message, data);
      console.info(formattedMessage);
      writeToLogFile(formattedMessage);
    }
  },
  
  debug(message, data) {
    if (this.isLevelEnabled(LOG_LEVELS.DEBUG)) {
      const formattedMessage = formatLogMessage(LOG_LEVELS.DEBUG, message, data);
      console.debug(formattedMessage);
      writeToLogFile(formattedMessage);
    }
  },
  
  isLevelEnabled(level) {
    const levels = Object.values(LOG_LEVELS);
    const configLevelIndex = levels.indexOf(config.logLevel);
    const requestedLevelIndex = levels.indexOf(level);
    
    return requestedLevelIndex <= configLevelIndex;
  },
  
  setLogLevel(level) {
    if (Object.values(LOG_LEVELS).includes(level)) {
      config.logLevel = level;
    }
  },
  
  enableFileLogging(enable = true) {
    config.logToFile = enable;
  }
};

// Export the logger object directly
module.exports = logger; 