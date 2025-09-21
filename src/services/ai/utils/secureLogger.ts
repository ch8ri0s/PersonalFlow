/**
 * Secure Logging Utilities
 *
 * Provides utilities for sanitizing sensitive data in logs
 */

/**
 * Sanitize headers to remove sensitive information
 */
export function sanitizeHeaders(headers: Record<string, any>): Record<string, any> {
  const sanitized = { ...headers };

  // List of sensitive header patterns to mask
  const sensitiveHeaders = [
    'authorization',
    'x-api-key',
    'api-key',
    'apikey',
    'x-auth-token',
    'cookie',
    'set-cookie',
    'x-csrf-token',
    'x-access-token',
    'x-refresh-token',
  ];

  for (const key of Object.keys(sanitized)) {
    const lowerKey = key.toLowerCase();

    // Check if this is a sensitive header
    if (sensitiveHeaders.some(sensitive => lowerKey.includes(sensitive))) {
      const value = sanitized[key];
      if (typeof value === 'string') {
        // Keep first 4 chars and last 4 chars, mask the rest
        if (value.length > 12) {
          const prefix = value.substring(0, 6);
          const suffix = value.substring(value.length - 4);
          sanitized[key] = `${prefix}****${suffix}`;
        } else if (value.length > 0) {
          sanitized[key] = '****';
        }
      }
    }
  }

  return sanitized;
}

/**
 * Sanitize URL to remove sensitive query parameters
 */
export function sanitizeUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    const sensitiveParams = [
      'apikey',
      'api_key',
      'token',
      'auth',
      'secret',
      'password',
      'key',
      'access_token',
      'refresh_token',
    ];

    // Check and mask sensitive query parameters
    const params = urlObj.searchParams;
    for (const param of params.keys()) {
      const lowerParam = param.toLowerCase();
      if (sensitiveParams.some(sensitive => lowerParam.includes(sensitive))) {
        params.set(param, '****');
      }
    }

    return urlObj.toString();
  } catch {
    // If URL parsing fails, return with basic masking
    return url.replace(/[?&](api[_-]?key|token|auth|secret|password)=[^&]*/gi, '$1=****');
  }
}

/**
 * Sanitize request options for logging
 */
export function sanitizeRequestOptions(options: RequestInit): RequestInit {
  const sanitized: RequestInit = { ...options };

  // Sanitize headers
  if (sanitized.headers) {
    if (sanitized.headers instanceof Headers) {
      const headerObj: Record<string, string> = {};
      sanitized.headers.forEach((value, key) => {
        headerObj[key] = value;
      });
      sanitized.headers = sanitizeHeaders(headerObj);
    } else {
      sanitized.headers = sanitizeHeaders(sanitized.headers as Record<string, any>);
    }
  }

  // Sanitize body if it contains sensitive data
  if (sanitized.body && typeof sanitized.body === 'string') {
    try {
      const bodyObj = JSON.parse(sanitized.body);
      if (bodyObj.api_key || bodyObj.apiKey || bodyObj.token || bodyObj.secret) {
        sanitized.body = JSON.stringify({
          ...bodyObj,
          api_key: bodyObj.api_key ? '****' : undefined,
          apiKey: bodyObj.apiKey ? '****' : undefined,
          token: bodyObj.token ? '****' : undefined,
          secret: bodyObj.secret ? '****' : undefined,
        });
      }
    } catch {
      // Not JSON, check for common patterns
      sanitized.body = sanitized.body
        .replace(/"api[_-]?key"\s*:\s*"[^"]+"/gi, '"api_key":"****"')
        .replace(/"token"\s*:\s*"[^"]+"/gi, '"token":"****"')
        .replace(/"secret"\s*:\s*"[^"]+"/gi, '"secret":"****"');
    }
  }

  return sanitized;
}

/**
 * Create safe error message without exposing sensitive data
 */
export function createSafeErrorMessage(error: any, context?: string): string {
  let message = context ? `[${context}] ` : '';

  if (error instanceof Error) {
    // Remove potential API keys from error messages
    message += error.message
      .replace(/Bearer\s+[A-Za-z0-9\-._~+\/]+=*/g, 'Bearer ****')
      .replace(/[A-Z0-9]{20,}/g, '****') // Long API keys
      .replace(/sk-[A-Za-z0-9]{48}/g, 'sk-****') // OpenAI keys
      .replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi, '****-****'); // UUIDs
  } else {
    message += 'An error occurred';
  }

  return message;
}