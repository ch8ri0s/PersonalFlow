// Theme initialization script with font loading optimization
// Immediately set initial theme to prevent flash of wrong theme
(function() {
  'use strict';

  // Initialize theme
  try {
    var savedTheme = localStorage.getItem('theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (savedTheme === 'dark' || (savedTheme === 'system' && prefersDark)) {
      document.documentElement.classList.add('dark-mode');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark-mode');
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }

    // Apply color palette
    var savedPalette = localStorage.getItem('palette');
    if (savedPalette && savedPalette !== 'default') {
      document.documentElement.setAttribute('data-palette', savedPalette);
    } else {
      document.documentElement.removeAttribute('data-palette');
    }
  } catch (error) {
    // Fallback to light theme if any error occurs
    // eslint-disable-next-line no-console
    console.warn('Theme initialization failed, falling back to light theme:', error);
    document.documentElement.classList.remove('dark-mode');
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.removeAttribute('data-palette');
  }

  // Initialize display density
  try {
    var savedDensity = localStorage.getItem('displayDensity');
    if (savedDensity === 'compact') {
      document.documentElement.setAttribute('data-density', 'compact');
    }
  } catch (densityError) {
    // Fallback to comfortable (default) - no attribute needed
    console.warn('Density initialization failed:', densityError);
  }

  // NOTE: no remote font loading here. The CSP is deliberately local-first —
  // style-src is 'self' 'unsafe-inline' with no remote hosts (see
  // src/electron/windowManager.ts and tests/unit/electron/csp-config.test.ts),
  // so CDN <link> injections (Google Fonts / Font Awesome) could never load;
  // they only produced CSP-violation console errors on every boot.
  //
  // The fonts themselves ship with the app: Rethink Sans and Hedvig Letters
  // Serif are declared in src/renderer/src/styles/fonts.css from woff2 files in
  // src/renderer/src/assets/fonts, bundled by Vite. Font Awesome was dropped
  // rather than vendored — the app renders icons with lucide-react and used no
  // fa-* class anywhere. Story 6-11.

  // Listen for system theme changes
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function(e) {
      if (!localStorage.getItem('theme') || localStorage.getItem('theme') === 'system') {
        if (e.matches) {
          document.documentElement.classList.add('dark-mode');
          document.documentElement.classList.add('dark');
          document.documentElement.setAttribute('data-theme', 'dark');
        } else {
          document.documentElement.classList.remove('dark-mode');
          document.documentElement.classList.remove('dark');
          document.documentElement.setAttribute('data-theme', 'light');
        }
      }
    });
  }
})();