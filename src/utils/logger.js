/**
 * Simple logging utility for the application
 */
export const logger = {
  info: (message, data = {}) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] INFO: ${message}`, Object.keys(data).length > 0 ? data : '');
  },
  
  warn: (message, data = {}) => {
    const timestamp = new Date().toISOString();
    console.warn(`[${timestamp}] WARN: ${message}`, Object.keys(data).length > 0 ? data : '');
  },
  
  error: (message, data = {}) => {
    const timestamp = new Date().toISOString();
    console.error(`[${timestamp}] ERROR: ${message}`, Object.keys(data).length > 0 ? data : '');
  },
  
  debug: (message, data = {}) => {
    if (process.env.NODE_ENV !== 'production') {
      const timestamp = new Date().toISOString();
      console.debug(`[${timestamp}] DEBUG: ${message}`, Object.keys(data).length > 0 ? data : '');
    }
  }
}; 