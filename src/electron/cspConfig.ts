/**
 * Content Security Policy configuration
 * SECURITY HARDENED: Removed unsafe-inline and unsafe-eval from production
 * DEV MODE: CSP completely relaxed for development ease
 */

import crypto from 'crypto';
import { logger } from '../utils/logger';

// Check if we're in development mode - be more explicit about detection
const isDevelopment =
  process.env.NODE_ENV === 'development' ||
  process.env.NODE_ENV !== 'production';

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
// const _VITE_SCRIPT_HASHES = [
//   "'sha256-MS6/3FCg4WjP9gwgaBGwLpRCY6fZBgwmhVCdrPrNf3E='", // Vite client
//   "'sha256-tQjf8gvb2ROOMapIxFvFAYBeUJ0v1HCbOcSmDNXGtDo='", // Vite HMR
// ];

// Development CSP directives (Relaxed for development but still provides a policy)
const developmentDirectives = {
  'default-src': [
    "'self'",
    'data:',
    'blob:',
    'http://localhost:*',
    'ws://localhost:*',
    'wss://localhost:*',
    "'unsafe-eval'",
    "'unsafe-inline'",
  ],
  'script-src': [
    "'self'",
    "'unsafe-eval'",
    "'unsafe-inline'",
    // Allow specific hashes for known inline scripts
    "'sha256-RddFu243priM48NHyYaG5po+aLjmDWLJ5p3NHTrSCgM='",
    "'sha256-Z2/iFzh9VMlVkEOar1f/oSHWwQk3ve1qk/C2WdsC4Xk='",
    // Use nonce for development inline scripts
    () => `'nonce-${currentNonce}'`,
    'http://localhost:*',
  ],
  'script-src-elem': [
    "'self'",
    "'unsafe-inline'",
    "'unsafe-eval'",
    'https:',
    'http:',
    'http://localhost:*',
    'data:',
    'blob:',
  ],
  'style-src': [
    "'self'",
    "'unsafe-inline'", // Allow React inline styles in development
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
    'https://fonts.gstatic.com',
    'http://localhost:*',
    'http://127.0.0.1:*', // Explicit localhost IP
    'https:',
    'data:',
    'blob:',
  ],
  'style-src-elem': [
    "'self'",
    "'unsafe-inline'", // Allow inline styles in development
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
    'sha256-LYRX2sRY7KFX/gBamlWJN7lh8Sp35++ecW+ZlAeld8I=', // Generated hash
    // React Hot Toast specific hashes
    'sha256-t4SWoQ2AqhMGbJDeyQ/1RLhuMKJcd8pkLK5LotfhZTc=',
    'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
    'sha256-Nqnn8clbgv+5l0PgxcTOldg8mkMKrFn4TvPL+rYUUGg=',
    'sha256-13vrThxdyT64GcXoTNGVoRRoL0a7EGBmOJ+lemEWyws=',
    'sha256-QZ52fjvWgIOIOPr+gRIJZ7KjzNeTBm50Z+z9dH4N1/8=',
    'sha256-yOU6eaJ75xfag0gVFUvld5ipLRGUy94G17B1uL683EU=',
    'sha256-OpTmykz0m3o5HoX53cykwPhUeU4OECxHQlKXpB0QJPQ=',
    'sha256-SSIM0kI/u45y4gqkri9aH+la6wn2R+xtcBj3Lzh7qQo=',
    'sha256-ZH/+PJIjvP1BctwYxclIuiMu1wItb0aasjpXYXOmU0Y=',
    'sha256-58jqDtherY9NOM+ziRgSqQY0078tAZ+qtTBjMgbM9po=',
    'sha256-7Ri/I+PfhgtpcL7hT4A0VJKI6g3pK0ZvIN09RQV4ZhI=',
    "https://fonts.googleapis.com",
    "https://cdnjs.cloudflare.com",
    "https://rsms.me",
    "'unsafe-inline'", // Allow inline styles in development
    'sha256-sKpEsEs5h715rVXSFvnMfTk0S7phtqXnqldFqph+t9Q=' // Generated hash
    "'https://fonts.googleapis.com'",
    "'https://cdnjs.cloudflare.com'",
    "'https://rsms.me'",
    'sha256-sKpEsEs5h715rVXSFvnMfTk0S7phtqXnqldFqph+t9Q=', // Generated hash
  ],
  'font-src': [
    "'self'",
    'data:',
    'https:',
    'http://localhost:*',
    'https://fonts.gstatic.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
  ],
  'img-src': ["'self'", 'data:', 'blob:', 'https:', 'http://localhost:*'],
  'connect-src': [
    "'self'",
    'http://localhost:*',
    'ws://localhost:*',
    'wss://localhost:*',
    'https://api.github.com',
    'https://*.googleapis.com',
    'data:',
    'blob:',
  ],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'", 'https://accounts.google.com'],
  'media-src': ["'self'", 'data:', 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

// Production CSP directives (Balanced - secure but functional)
const productionDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    // Use nonce for controlled inline scripts only
    () => `'nonce-${currentNonce}'`,
    // NO unsafe-eval in production - completely removed for security
  ],
  'script-src-elem': ["'self'", () => `'nonce-${currentNonce}'`],
  'style-src': [
    "'self'",
    "'unsafe-inline'", // Allow inline styles for React components
    () => `'nonce-${currentNonce}'`,
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
  ],
  'style-src-elem': [
    "'self'",
    "'unsafe-inline'", // Allow inline styles
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
    'data:', // Allow data URIs for generated styles
    'blob:', // Allow blob URLs for dynamically generated styles
    'sha256-4lOPGQ2aC9dxUZd1Gh2y1C4jFbJ/irhUL/lFw4p4UFs=', // Generated hash
    'sha256-N+GrTbqtTjkR/nR0kZeIsq5W0B4WQHmVd6ExmMAuRh8=', // New inline style hash
  ],
  'font-src': [
    "'self'",
    'https://fonts.gstatic.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
  ],
  'img-src': [
    "'self'",
    'data:',
    'https://*.googleusercontent.com',
    'https://*.linkedin.com',
  ],
  'connect-src': [
    "'self'",
    'https://api.posthog.com',
    'https://api.anthropic.com',
    'https://api.openai.com',
    'https://oauth2.googleapis.com',
    'https://accounts.google.com',
    'https://gmail.googleapis.com',
    'https://www.googleapis.com',
    'https://api.personalflow.app',
    'wss://api.personalflow.app',
  ],
  'worker-src': ["'self'", 'blob:'],
  'frame-src': ["'self'", 'https://accounts.google.com'],
  'media-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
  'upgrade-insecure-requests': true,
};

// Export the appropriate directives based on environment
export const cspDirectives = isDevelopment
  ? developmentDirectives
  : productionDirectives;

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

      const resolvedValues = values
        .map((value) => (typeof value === 'function' ? value() : value))
        .join(' ');

      return `${key} ${resolvedValues}`;
    })
    .filter(Boolean)
    .join('; ');

  // Log the CSP being applied for debugging (DEBUG level to reduce spam)
  logger.debug('[CSP] Configuration', {
    environment: isDevelopment ? 'development' : 'production',
    policy: csp,
    currentNonce,
  });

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
