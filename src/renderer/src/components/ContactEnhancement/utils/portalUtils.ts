// SPDX-License-Identifier: EUPL-1.2
export function getOrCreatePortalContainer() {
  let container = document.getElementById('enhancement-sidebar-portal');
  if (!container) {
    container = document.createElement('div');
    container.id = 'enhancement-sidebar-portal';
    document.body.appendChild(container);

    container.style.position = 'fixed';
    container.style.top = '0';
    container.style.left = 'auto';
    container.style.right = '0';
    container.style.bottom = '0';
    container.style.width = '450px';
    container.style.zIndex = '99999';
    container.style.pointerEvents = 'none';

    if (document.documentElement.classList.contains('dark')) {
      container.classList.add('dark');
    }

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class' && container) {
          const isDark = document.documentElement.classList.contains('dark');
          if (isDark) {
            container.classList.add('dark');
          } else {
            container.classList.remove('dark');
          }
        }
      });
    });

    observer.observe(document.documentElement, { attributes: true });
  }
  return container;
}

export function getColor(property: string) {
  return window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(property)
    .trim();
}

export function getColors() {
  return {
    background: getColor('--color-background'),
    foreground: getColor('--color-foreground'),
    muted: getColor('--color-muted'),
    mutedForeground: getColor('--color-muted-foreground'),
    border: getColor('--color-border'),
    primary: getColor('--color-action-primary'),
    primaryForeground: getColor('--color-action-primary-foreground'),
    accent: getColor('--color-action-accent'),
    card: getColor('--color-card'),
    cardForeground: getColor('--color-card-foreground'),
  };
}
