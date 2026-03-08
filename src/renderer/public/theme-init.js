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

  // Font loading optimization - CSP compliant via JavaScript
  function loadFonts() {
    // Load Google Fonts - Rethink Sans (primary) + Hedvig Letters Serif (accent) + Inter (fallback)
    var fontsLink = document.createElement('link');
    fontsLink.rel = 'stylesheet';
    fontsLink.href = 'https://fonts.googleapis.com/css2?family=Hedvig+Letters+Serif&family=Inter:wght@400;500;600;700&family=Rethink+Sans:wght@400;500;600;700&display=swap';
    fontsLink.crossOrigin = 'anonymous';
    document.head.appendChild(fontsLink);

    // Load Font Awesome
    var faLink = document.createElement('link');
    faLink.rel = 'stylesheet';
    faLink.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
    faLink.crossOrigin = 'anonymous';
    document.head.appendChild(faLink);
  }

  // Load fonts when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadFonts);
  } else {
    loadFonts();
  }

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