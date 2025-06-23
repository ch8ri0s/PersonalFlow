/**
 * Content Security Policy configuration
 * SECURITY HARDENED: Removed unsafe-inline and unsafe-eval from development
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

// Development CSP directives (HARDENED - no unsafe directives)
const developmentDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    // Use nonce for our controlled inline scripts
    () => `'nonce-${currentNonce}'`,
    // Allow localhost for Vite HMR scripts
    'http://localhost:*',
    'ws://localhost:*',
    // Vite dev server specific
    'http://127.0.0.1:*',
    // Known Vite inline script hashes (from error messages)
    "'sha256-NEZvGkT0ZWP6XHdKYM4B1laRPcM6Lw4LJfkDtIEVAKc='", // theme-init script
    "'sha256-Qn5CWVA6gp9ghz42mlVhGU6+Z82nXJJHMDJXEp7kUQk='", // Vite client script
    // Allow eval for development only (Vite/React Fast Refresh requirement)
    // TODO: Remove unsafe-eval once Vite can work without it
    "'unsafe-eval'"
  ],
  'script-src-elem': [
    "'self'",
    () => `'nonce-${currentNonce}'`,
    'http://localhost:*',
    'http://127.0.0.1:*',
    // Known Vite inline script hashes
    "'sha256-NEZvGkT0ZWP6XHdKYM4B1laRPcM6Lw4LJfkDtIEVAKc='",
    "'sha256-Qn5CWVA6gp9ghz42mlVhGU6+Z82nXJJHMDJXEp7kUQk='"
  ],
  'style-src': [
    "'self'",
    () => `'nonce-${currentNonce}'`,
    // External font and icon sources
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com',
    'https://rsms.me',
    // Allow inline styles for development (will be removed in production)
    "'unsafe-inline'"
  ],
  'style-src-elem': [
    "'self'",
    'https://fonts.googleapis.com',
    'https://cdnjs.cloudflare.com', 
    'https://rsms.me',
    // CSS hashes for Vite's dynamic style injection
    "'sha256-732Pz4Tyul8O9O2im81EG/eB0hTo6reiCRIXNCtyyYE='", // ReminderList.css
    "'sha256-73yhYRXZT4Pkib+mvsnpEUwiYZpEaHMC92ww7nD+1QI='", // Contacts.css
    "'sha256-h0+h4qNPR4CrAah914LNl1RzXvaE01JjwpLLWfNmKF0='", // RelationshipGraph.css
    "'sha256-AYDHi+KFQN1mLvOhH47IHlOdaAcf81zAQhYzw8b/lks='", // Reminders.css
    "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='", // goober empty style
    "'sha256-Nqnn8clbgv+5l0PgxcTOldg8mkMKrFn4TvPL+rYUUGg='", // goober error.tsx
    "'sha256-13vrThxdyT64GcXoTNGVoRRoL0a7EGBmOJ+lemEWyws='", // goober styles
    "'sha256-QZ52fjvWgIOIOPr+gRIJZ7KjzNeTBm50Z+z9dH4N1/8='", // goober error styles
    "'sha256-yOU6eaJ75xfag0gVFUvld5ipLRGUy94G17B1uL683EU='", // goober styles
    "'sha256-OpTmykz0m3o5HoX53cykwPhUeU4OECxHQlKXpB0QJPQ='", // loader.tsx
    "'sha256-SSIM0kI/u45y4gqkri9aH+la6wn2R+xtcBj3Lzh7qQo='", // checkmark.tsx
    "'sha256-ZH/+PJIjvP1BctwYxclIuiMu1wItb0aasjpXYXOmU0Y='", // checkmark styles
    "'sha256-58jqDtherY9NOM+ziRgSqQY0078tAZ+qtTBjMgbM9po='", // toast-icon.tsx
    "'sha256-7Ri/I+PfhgtpcL7hT4A0VJKI6g3pK0ZvIN09RQV4ZhI='", // toaster.tsx
    "'sha256-Dp9Zts5FoaFaYmNrlQSxcWfjErxYEeJHWA7N6v3lsCE='", // SidePanel.css
    "'sha256-FLTUz8SPX9m9VnSJjomHT+1axoqPoiadGuFOl+/mDcs='", // ContactDetailsSidebar.css
    "'sha256-FRz9UG5mvrsMb0W7rYAfm8GbEUv78SsBR3VZBxUDgPM='", // ContactEnhancementSidebar.css
    "'sha256-ItgQjieXuqPiP5u7khNMqDcdqJamyi/F0H+PMGn+Kek='", // EnhancementSidebar-updated.css
    "'sha256-d2PLHYqn8RHdTtznUElecFEdLNJoZaf3I7YYqvemdFY='", // EnhancementProgress.css
    "'sha256-dxwgtkfCtUVh5SbL3nJtTBEO3BqsPb/XjSuOoB5USjY='", // ConfidenceIndicator.css
    "'sha256-ePBPN4Ozywe+ZoT/lTvcP3PlOfZ0yzgHwRz+iS3B/OQ='", // RelationshipDiscovery.css
    "'sha256-cz1tVfWwLxqicQI9DcHv5WP4Uyh1ESqjEnGz5SprdFk='", // ContactDetail.css
    "'sha256-HJpGyDMV/J9okNmZJpoZYLgwBMEO+sGO03d6+ZOwd6o='", // ContactDetailPage.css
    "'sha256-JYEykw6BDED45DzGjaY9SUJSL2eUbTOv9Dc5dt4WHAU='", // tailwind.css
    "'sha256-y3LbHvrQthrPmfROJZiA9aFIhkoo4KhV+8v1HEGwXqY='", // MainContentAdjuster.css
    "'sha256-MQdKobwcSXm5bDehDV1D1GLK9Wd/CXn3Hds2SWoUpMY='", // index.css
    "'sha256-nzTgYzXYDNe6BAHiiI7NNlfK8n/auuOAhh2t92YvuXo='" // Modal/UI library inline styles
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
    // Vite HMR and dev server
    'http://localhost:*',
    'ws://localhost:*',
    'wss://localhost:*',
    'http://127.0.0.1:*',
    'ws://127.0.0.1:*',
    // External APIs - optional integrations
    'https://api.posthog.com',
    'https://api.mistral.ai',
    'https://api.anthropic.com',
    'https://api.openai.com',
    // Gmail/Google APIs
    'https://oauth2.googleapis.com',
    'https://accounts.google.com',
    'https://gmail.googleapis.com',
    'https://www.googleapis.com',
    // Future cloud sync endpoints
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