/**
 * Content Security Policy configuration
 */
export const cspDirectives = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'https://rsms.me'],
  'img-src': ["'self'", 'data:', 'https:'],
  'connect-src': ["'self'", 'ws:', 'wss:', 'http:', 'https:'],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'"],
  'media-src': ["'self'"],
};

/**
 * Generate CSP header string from directives
 */
export function generateCSP(): string {
  return Object.entries(cspDirectives)
    .map(([key, values]) => `${key} ${values.join(' ')}`)
    .join('; ');
} 