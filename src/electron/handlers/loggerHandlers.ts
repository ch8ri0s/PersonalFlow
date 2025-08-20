/**
 * Logger-related IPC handlers
 * Handles all IPC requests related to frontend log forwarding and storage using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { promisify } from 'util';

const appendFileAsync = promisify(fs.appendFile);
const mkdirAsync = promisify(fs.mkdir);

// Define the structure of frontend log entries
interface FrontendLogEntry {
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  data?: Record<string, any>;
  timestamp: string;
  context?: string;
  userId?: string;
  sessionId?: string;
}

interface LoggerOptions {
  storeFrontendLogs: boolean;
  frontendLogPath: string;
  maxLogFileSize?: number; // in bytes
  maxLogFiles?: number;
}

/**
 * Logger service implementation for HandlerFactory
 */
class LoggerService {
  private options: LoggerOptions;

  constructor() {
    this.options = {
      storeFrontendLogs: true,
      frontendLogPath: path.join(app.getPath('userData'), 'logs', 'frontend'),
      maxLogFileSize: 10 * 1024 * 1024, // 10MB
      maxLogFiles: 10,
    };

    // Create log directories if they don't exist
    this.ensureLogDirectories();
  }

  async processFrontendLogs(logs: FrontendLogEntry[]): Promise<{ success: boolean; message: string }> {
    if (!logs || !Array.isArray(logs) || logs.length === 0) {
      return { success: true, message: 'No logs to process' };
    }

    logger.debug(`Received ${logs.length} frontend logs`);

    // Process each log
    for (const log of logs) {
      // Log to backend logger
      const { level, message, data } = log;
      logger[level](`[Frontend] ${message}`, {
        ...data,
        userId: log.userId,
        sessionId: log.sessionId,
      });
    }

    // Store frontend logs to separate file if enabled
    if (this.options.storeFrontendLogs) {
      await this.storeFrontendLogs(logs);
    }

    return {
      success: true,
      message: `Processed ${logs.length} frontend logs`,
    };
  }

  /**
   * Ensure log directories exist
   */
  private async ensureLogDirectories(): Promise<void> {
    try {
      if (!fs.existsSync(this.options.frontendLogPath)) {
        await mkdirAsync(this.options.frontendLogPath, { recursive: true });
        logger.info(`Created frontend logs directory: ${this.options.frontendLogPath}`);
      }
    } catch (error) {
      logger.error('Error creating log directories:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }

  /**
   * Store frontend logs to file
   */
  private async storeFrontendLogs(logs: FrontendLogEntry[]): Promise<void> {
    try {
      const date = new Date();
      const logFile = path.join(
        this.options.frontendLogPath,
        `frontend-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(date.getDate()).padStart(2, '0')}.log`
      );

      // Format logs for storage
      const logEntries =
        logs
          .map((log) => {
            const timestamp = log.timestamp || new Date().toISOString();
            const level = log.level.toUpperCase();
            const message = log.message;
            const data = log.data ? JSON.stringify(log.data) : '';
            const sessionInfo = log.sessionId ? `[${log.sessionId}]` : '';
            const userInfo = log.userId ? `[User: ${log.userId}]` : '';

            return `${timestamp} ${level}${sessionInfo}${userInfo}: ${message}${
              data ? ' ' + data : ''
            }`;
          })
          .join('\n') + '\n';

      await appendFileAsync(logFile, logEntries);

      // Check file size and rotate if needed
      await this.checkAndRotateLogFiles();
    } catch (error) {
      logger.error('Error storing frontend logs:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }

  /**
   * Check log file sizes and rotate if needed
   */
  private async checkAndRotateLogFiles(): Promise<void> {
    if (!this.options.maxLogFileSize) return;

    try {
      const logDir = this.options.frontendLogPath;
      const files = fs
        .readdirSync(logDir)
        .filter((file) => file.startsWith('frontend-') && file.endsWith('.log'))
        .map((file) => path.join(logDir, file));

      // Check each file size
      for (const file of files) {
        const stats = fs.statSync(file);
        if (stats.size > this.options.maxLogFileSize!) {
          // Rotate file
          const rotatedFile = `${file}.${Date.now()}.old`;
          fs.renameSync(file, rotatedFile);
          logger.info(`Rotated log file: ${file} -> ${rotatedFile}`);
        }
      }

      // Clean up old files if we have too many
      if (this.options.maxLogFiles && files.length > this.options.maxLogFiles) {
        // Get files sorted by modification time (oldest first)
        const oldFiles = files
          .map((file) => ({ file, mtime: fs.statSync(file).mtime.getTime() }))
          .sort((a, b) => a.mtime - b.mtime)
          .map((entry) => entry.file)
          .slice(0, files.length - this.options.maxLogFiles);

        // Delete oldest files
        for (const file of oldFiles) {
          fs.unlinkSync(file);
          logger.info(`Deleted old log file: ${file}`);
        }
      }
    } catch (error) {
      logger.error('Error rotating log files:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }
}

/**
 * Register all logger-related IPC handlers using HandlerFactory pattern
 * @param ipcMain - The Electron IPC main instance
 * @param services - The services container
 * @returns Array of registered event names
 */
export function registerLoggerHandlers(
  ipcMain: IpcMain,
  _services: Services
): string[] {
  const loggerService = new LoggerService();
  const registeredEvents: string[] = [];

  // Register frontend logs handler using HandlerFactory
  const frontendLogsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'frontend-logs',
    (logs: FrontendLogEntry[]) => loggerService.processFrontendLogs(logs),
    {
      context: 'Logger Handler',
      operation: 'Process Frontend Logs',
      requiredParams: ['logs'],
      validateParams: (args) => {
        const [logs] = args;
        return Array.isArray(logs) && logs.every(log => 
          log && typeof log === 'object' && 
          typeof log.level === 'string' && 
          typeof log.message === 'string'
        );
      }
    }
  );
  registeredEvents.push(frontendLogsEvent);

  logger.info('Logger handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });

  return registeredEvents;
}