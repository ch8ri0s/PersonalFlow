/**
 * Content Security Policy configuration
 */

// Check if we're in development mode - be more explicit about detection
const isDevelopment = process.env.NODE_ENV === 'development' || process.env.NODE_ENV !== 'production';

// Development CSP directives (more permissive for Vite)
const developmentDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    "'unsafe-inline'", // Required for Vite HMR inline scripts
    "'unsafe-eval'", // Required for Vite development
    'http://localhost:*',
    'ws://localhost:*'
  ],
  'style-src': [
    "'self'", 
    "'unsafe-inline'", // Required for Vite injected styles
    'https://fonts.googleapis.com', 
    'https://cdnjs.cloudflare.com', 
    'https://rsms.me'
  ],
  'font-src': ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'https://rsms.me'],
  'img-src': ["'self'", 'data:', 'https://*.googleusercontent.com', 'https://*.linkedin.com'],
  'connect-src': [
    "'self'",
    'http://localhost:*',
    'ws://localhost:*',
    'wss://localhost:*',
    'https://api.posthog.com',
    'https://api.mistral.ai',
    'https://api.anthropic.com',
    'https://api.openai.com',
    'https://oauth2.googleapis.com',
    'https://accounts.google.com',
    'https://gmail.googleapis.com',
    'https://www.googleapis.com',
    'https://api.personalflow.app',
    'wss://api.personalflow.app'
  ],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'", 'https://accounts.google.com'],
  'media-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"]
};

// Production CSP directives (strict security)
const productionDirectives = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'strict-dynamic'"],
  'style-src': ["'self'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com', 'https://rsms.me'],
  'font-src': ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'https://rsms.me'],
  'img-src': ["'self'", 'data:', 'https://*.googleusercontent.com', 'https://*.linkedin.com'],
  'connect-src': [
    "'self'",
    'https://api.posthog.com',
    'https://api.mistral.ai',
    'https://api.anthropic.com',
    'https://api.openai.com',
    'https://oauth2.googleapis.com',
    'https://accounts.google.com',
    'https://gmail.googleapis.com',
    'https://www.googleapis.com',
    'https://api.personalflow.app',
    'wss://api.personalflow.app'
  ],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'", 'https://accounts.google.com'],
  'media-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
  'upgrade-insecure-requests': []
};

// Export the appropriate directives based on environment
export const cspDirectives = isDevelopment ? developmentDirectives : productionDirectives;

/**
 * Generate CSP header string from directives
 */
export function generateCSP(): string {
  const csp = Object.entries(cspDirectives)
    .map(([key, values]) => {
      // Skip empty directives
      if (values.length === 0) {
        return key;
      }
      return `${key} ${values.join(' ')}`;
    })
    .join('; ');

  // Log the CSP being applied for debugging
  console.log(`[CSP] Environment: ${isDevelopment ? 'development' : 'production'}`);
  console.log(`[CSP] Applied policy: ${csp}`);
  
  return csp;
}

/**
 * Get CSP meta tag content
 */
export function getCSPMetaContent(): string {
  return generateCSP();
} 