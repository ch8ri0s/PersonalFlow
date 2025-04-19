/**
 * Minimal main process file for testing
 */
import { app, BrowserWindow } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.ELECTRON_DEV === 'true';
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3002';

// Keep a global reference to prevent garbage collection
let mainWindow = null;

async function createWindow() {
  console.log('Creating main window...');
  
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
    show: false
  });
  
  console.log('Window created, loading content...');
  
  try {
    if (isDev) {
      console.log(`Loading from dev server: ${VITE_DEV_SERVER_URL}`);
      await mainWindow.loadURL(VITE_DEV_SERVER_URL);
      mainWindow.webContents.openDevTools();
    } else {
      console.log('Loading from production build');
      const filePath = path.join(__dirname, '..', '..', 'dist', 'index.html');
      console.log(`Loading file: ${filePath}`);
      await mainWindow.loadFile(filePath);
    }
    
    mainWindow.show();
    console.log('Window shown');
  } catch (error) {
    console.error('Error loading content:', error);
  }
  
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('ready', () => {
  console.log('App ready, creating window...');
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
}); 