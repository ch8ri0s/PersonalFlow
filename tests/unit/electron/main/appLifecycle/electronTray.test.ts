// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — the Electron tray: the embedded app icon (1x and 2x) and a
 * `Tray` with the tooltip and the menu template from `trayMenu.ts`.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.unmock('fs');
vi.unmock('node:fs');

const electron = vi.hoisted(() => {
  const image = { addRepresentation: vi.fn() };
  const tray = { setToolTip: vi.fn(), setContextMenu: vi.fn(), on: vi.fn() };
  return {
    image,
    tray,
    Tray: vi.fn(function Tray() {
      return tray;
    }),
    Menu: { buildFromTemplate: vi.fn((template: unknown) => ({ template })) },
    nativeImage: { createFromBuffer: vi.fn(() => image) },
  };
});

vi.mock('electron', () => ({
  Tray: electron.Tray,
  Menu: electron.Menu,
  nativeImage: electron.nativeImage,
}));

import {
  createElectronTray,
  trayIcon,
} from '../../../../../src/electron/main/appLifecycle/electronTray';
import {
  TRAY_ICON_16_BASE64,
  TRAY_ICON_32_BASE64,
} from '../../../../../src/electron/main/appLifecycle/trayIconData';
import {
  buildTrayMenuTemplate,
  resolveTrayLocale,
  trayLabels,
} from '../../../../../src/electron/main/appLifecycle/trayMenu';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

describe('electronTray (Story 70.6)', () => {
  it('the embedded icons are PNGs', () => {
    for (const data of [TRAY_ICON_16_BASE64, TRAY_ICON_32_BASE64]) {
      expect(Buffer.from(data, 'base64').subarray(0, 4)).toEqual(PNG_SIGNATURE);
    }
  });

  it('builds the icon at 1x with a 2x representation', () => {
    expect(trayIcon()).toBe(electron.image);
    expect(electron.nativeImage.createFromBuffer).toHaveBeenCalledWith(
      Buffer.from(TRAY_ICON_16_BASE64, 'base64'),
      { scaleFactor: 1 }
    );
    expect(electron.image.addRepresentation).toHaveBeenCalledWith({
      scaleFactor: 2,
      buffer: Buffer.from(TRAY_ICON_32_BASE64, 'base64'),
    });
  });

  it('creates the tray with the tooltip and the menu', () => {
    const labels = trayLabels('en');
    const menu = buildTrayMenuTemplate(labels, {
      open: vi.fn(),
      agentActivity: vi.fn(),
      quit: vi.fn(),
    });
    expect(createElectronTray(labels, menu, vi.fn(), 'darwin')).toBe(
      electron.tray
    );
    expect(electron.tray.on).not.toHaveBeenCalled();
    expect(electron.tray.setToolTip).toHaveBeenCalledWith(labels.tooltip);
    expect(electron.Menu.buildFromTemplate).toHaveBeenCalledWith(menu);
    expect(electron.tray.setContextMenu).toHaveBeenCalledWith({
      template: menu,
    });
  });
});

describe('electronTray on Windows (Story 70.6)', () => {
  it('a left click on the icon runs Open', () => {
    const open = vi.fn();
    createElectronTray(trayLabels('en'), [], open, 'win32');
    expect(electron.tray.on).toHaveBeenCalledWith('click', open);
  });

  it('the embedded icons are exactly the app icon files', () => {
    const assets = join(__dirname, '../../../../../assets');
    expect(Buffer.from(TRAY_ICON_16_BASE64, 'base64')).toEqual(
      readFileSync(join(assets, 'icon_16x16.png'))
    );
    expect(Buffer.from(TRAY_ICON_32_BASE64, 'base64')).toEqual(
      readFileSync(join(assets, 'icon_32x32.png'))
    );
  });
});

describe('trayMenu (Story 70.6)', () => {
  it('resolves fr from any French locale and falls back to English', () => {
    expect(resolveTrayLocale('fr')).toBe('fr');
    expect(resolveTrayLocale('FR-ch')).toBe('fr');
    expect(resolveTrayLocale('de-DE')).toBe('en');
    expect(resolveTrayLocale(undefined)).toBe('en');
    expect(resolveTrayLocale(null)).toBe('en');
  });

  it('labels name the product PersonalFLOW in both locales', () => {
    for (const locale of ['en', 'fr']) {
      const labels = trayLabels(locale);
      expect(labels.open).toContain('PersonalFLOW');
      expect(labels.quit).toContain('PersonalFLOW');
      expect(labels.tooltip).toContain('PersonalFLOW');
    }
    expect(trayLabels('fr').agentActivity).toBe('Activité des agents');
  });

  it('wires each entry to its action', () => {
    const actions = { open: vi.fn(), agentActivity: vi.fn(), quit: vi.fn() };
    const menu = buildTrayMenuTemplate(trayLabels('en'), actions);
    menu[0].click?.();
    menu[1].click?.();
    menu[3].click?.();
    expect(actions.open).toHaveBeenCalledTimes(1);
    expect(actions.agentActivity).toHaveBeenCalledTimes(1);
    expect(actions.quit).toHaveBeenCalledTimes(1);
    expect(menu[2]).toEqual({ type: 'separator' });
  });
});
