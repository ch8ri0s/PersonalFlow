// SPDX-License-Identifier: EUPL-1.2
// Theme initialization script
// Immediately set initial theme to prevent flash of wrong theme
(function(): void {
  'use strict';
  
  try {
    const savedTheme: string | null = localStorage.getItem('theme');
    const prefersDark: boolean = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    if (savedTheme === 'dark' || (savedTheme === 'system' && prefersDark)) {
      document.documentElement.classList.add('dark-mode');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark-mode');
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }
  } catch (error) {
    // Fallback to light theme if any error occurs
    // eslint-disable-next-line no-console
    console.warn('Theme initialization failed, falling back to light theme:', error);
    document.documentElement.classList.remove('dark-mode');
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();