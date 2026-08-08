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

  // Fonts are self-hosted and loaded through the bundled stylesheet
  // (src/renderer/src/styles/fonts.css), so nothing is fetched at startup.
  //
  // This used to inject <link rel="stylesheet"> elements for Google Fonts and
  // Font Awesome. Both were outbound requests on every launch: Google saw each
  // start of a privacy-focused local-first app, and the Font Awesome sheet was
  // dead weight — the app renders icons with lucide-react and used no fa-*
  // class anywhere. Story 6-11.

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