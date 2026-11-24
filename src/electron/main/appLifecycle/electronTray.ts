// SPDX-License-Identifier: EUPL-1.2
/**
 * The Electron half of the tray (Story 70.6): the icon from the embedded app
 * icon (D7) and a `Tray` with its tooltip and context menu. The menu itself
 * is built by `trayMenu.ts`; when it is shown is decided by
 * `backgroundMode.ts`.
 */
import { Menu, Tray, nativeImage, type NativeImage } from 'electron';
import type { TrayLabels, TrayMenuItem } from './trayMenu';
import { TRAY_ICON_16_BASE64, TRAY_ICON_32_BASE64 } from './trayIconData';

/** The app icon at 16 px, with its 32 px representation for 2x screens. */
export function trayIcon(): NativeImage {
  const image = nativeImage.createFromBuffer(
    Buffer.from(TRAY_ICON_16_BASE64, 'base64'),
    { scaleFactor: 1 }
  );
  image.addRepresentation({
    scaleFactor: 2,
    buffer: Buffer.from(TRAY_ICON_32_BASE64, 'base64'),
  });
  return image;
}

/**
 * On Windows a left click on the icon does nothing by default, so it runs
 * Open; macOS and Linux keep the context menu only.
 */
export function createElectronTray(
  labels: TrayLabels,
  menu: TrayMenuItem[],
  open: () => void,
  platform: NodeJS.Platform = process.platform
): Tray {
  const tray = new Tray(trayIcon());
  tray.setToolTip(labels.tooltip);
  tray.setContextMenu(Menu.buildFromTemplate(menu));
  if (platform === 'win32') tray.on('click', open);
  return tray;
}
