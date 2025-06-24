/**
 * Content Security Policy configuration
 * SECURITY HARDENED: Removed unsafe-inline and unsafe-eval from production
 * DEV MODE: CSP relaxed for development ease
 */

import crypto from 'crypto';

// Check if we're in development mode - be more explicit about detection
const isDevelopment = process.env.NODE_ENV === 'development' || process.env.NODE_ENV !== 'production';

// Generate a nonce for inline scripts (refreshed on each page load)
export function generateNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

// Current nonce for this session (will be injected into HTML)
let currentNonce: string = generateNonce();

// Function to get the current nonce
export function getCurrentNonce(): string {
  return currentNonce;
}

// Function to refresh the nonce (called on each page load)
export function refreshNonce(): string {
  currentNonce = generateNonce();
  return currentNonce;
}

// Known script hashes for development (Vite injects these)
const VITE_SCRIPT_HASHES = [
  "'sha256-MS6/3FCg4WjP9gwgaBGwLpRCY6fZBgwmhVCdrPrNf3E='", // Vite client
  "'sha256-tQjf8gvb2ROOMapIxFvFAYBeUJ0v1HCbOcSmDNXGtDo='", // Vite HMR
];

// Development CSP directives (RELAXED for easier development)
const developmentDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    () => `'nonce-${currentNonce}'`,
    'http://localhost:*',
    'ws://localhost:*',
    'http://127.0.0.1:*',
    "'sha256-NEZvGkT0ZWP6XHdKYM4B1laRPcM6Lw4LJfkDtIEVAKc='",
    "'sha256-Qn5CWVA6gp9ghz42mlVhGU6+Z82nXJJHMDJXEp7kUQk='",
    "'sha256-Z2/iFzh9VMlVkEOar1f/oSHWwQk3ve1qk/C2WdsC4Xk='", // Vite plugin-react error hash
    "'unsafe-eval'"
  ],
  'script-src-elem': [
    "'self'",
    () => `'nonce-${currentNonce}'`,
    'http://localhost:*',
    'http://127.0.0.1:*',
    "'sha256-NEZvGkT0ZWP6XHdKYM4B1laRPcM6Lw4LJfkDtIEVAKc='",
    "'sha256-Qn5CWVA6gp9ghz42mlVhGU6+Z82nXJJHMDJXEp7kUQk='",
    "'sha256-Z2/iFzh9VMlVkEOar1f/oSHWwQk3ve1qk/C2WdsC4Xk='", // Vite plugin-react error hash
    "'unsafe-inline'" // Allow inline scripts in development
  ],
  'style-src': [
    "'self'",
    () => `'nonce-${currentNonce}'`,
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
    "'unsafe-inline'"
  ],
  'style-src-elem': [
    "'self'",
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com', 
    'https://rsms.me',
    "'unsafe-inline'" // Allow all inline styles in development
  ],
  'font-src': [
    "'self'",
    'https://fonts.gstatic.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me'
  ],
  'img-src': [
    "'self'",
    'data:',
    'https://*.googleusercontent.com',
    'https://*.linkedin.com'
  ],
  'connect-src': [
    "'self'",
    'http://localhost:*',
    'ws://localhost:*',
    'wss://localhost:*',
    'http://127.0.0.1:*',
    'ws://127.0.0.1:*',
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

// Production CSP directives (STRICT - no unsafe directives allowed)
const productionDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    // Use nonce for controlled inline scripts only
    () => `'nonce-${currentNonce}'`
    // NO unsafe-eval in production - completely removed for security
  ],
  'script-src-elem': [
    "'self'", 
    () => `'nonce-${currentNonce}'`
  ],
  'style-src': [
    "'self'",
    () => `'nonce-${currentNonce}'`,
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me'
  ],
  'style-src-elem': [
    "'self'",
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com', 
    'https://rsms.me'
  ],
  'font-src': [
    "'self'",
    'https://fonts.gstatic.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me'
  ],
  'img-src': [
    "'self'",
    'data:',
    'https://*.googleusercontent.com',
    'https://*.linkedin.com'
  ],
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
  'upgrade-insecure-requests': true
};

// Export the appropriate directives based on environment
export const cspDirectives = isDevelopment ? developmentDirectives : productionDirectives;

/**
 * Generate CSP header string from directives
 */
export function generateCSP(): string {
  const csp = Object.entries(cspDirectives)
    .map(([key, values]) => {
      // Handle boolean directives (like upgrade-insecure-requests)
      if (typeof values === 'boolean') {
        return values ? key : null;
      }
      
      // Handle array directives
      if (!Array.isArray(values) || values.length === 0) {
        return null;
      }
      
      const resolvedValues = values.map(value => 
        typeof value === 'function' ? value() : value
      ).join(' ');
      
      return `${key} ${resolvedValues}`;
    })
    .filter(Boolean)
    .join('; ');

  // Log the CSP being applied for debugging
  console.log(`[CSP] Environment: ${isDevelopment ? 'development' : 'production'}`);
  console.log(`[CSP] Applied policy: ${csp}`);
  console.log(`[CSP] Current nonce: ${currentNonce}`);
  
  return csp;
}

/**
 * Get CSP meta tag content
 */
export function getCSPMetaContent(): string {
  return generateCSP();
}

/**
 * Get CSP with refreshed nonce (for new page loads)
 */
export function getCSPWithFreshNonce(): string {
  refreshNonce();
  return generateCSP();
} 