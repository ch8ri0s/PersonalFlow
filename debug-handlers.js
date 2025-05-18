/**
 * Debug script to verify IPC handlers registration
 */
const { app, ipcMain } = require('electron');
const path = require('path');

// Mock dependencies as needed
app.getPath = () => path.join(__dirname, 'userData');

// Import the serviceManager
const { initializeServices, getServices, shutdownServices } = require('./src/electron/serviceManager');
const { registerAllHandlers } = require('./src/electron/handlers/indexHandlers');

async function debugHandlers() {
  console.log('Starting debug process...');
  
  try {
    // Initialize services
    console.log('Initializing services...');
    await initializeServices();
    
    // Get services
    const services = getServices();
    console.log('Available services:');
    Object.keys(services).forEach(key => {
      console.log(`- ${key}: ${services[key] ? 'Available' : 'Not Available'}`);
    });
    
    // Mock a browser window
    const mockWindow = {
      webContents: {
        send: () => {}
      }
    };
    
    // Register handlers
    console.log('Registering handlers...');
    await registerAllHandlers(ipcMain, services, mockWindow);
    
    // List registered handlers
    const handlers = ipcMain.eventNames();
    console.log('Registered handlers:');
    handlers.forEach(handler => {
      console.log(`- ${handler}`);
    });
    
    // Specifically check contact handlers
    console.log('\nLooking for contact:getAll handler...');
    const hasGetAllHandler = handlers.includes('contact:getAll');
    console.log(`contact:getAll handler registered: ${hasGetAllHandler}`);
    
    // Additional debugging for contact service
    if (services.contactService) {
      console.log('\nContact service methods:');
      Object.getOwnPropertyNames(Object.getPrototypeOf(services.contactService))
        .filter(prop => typeof services.contactService[prop] === 'function')
        .forEach(method => {
          console.log(`- ${method}`);
        });
    }
    
    // Shutdown services
    await shutdownServices();
    console.log('Debug process completed.');
  } catch (error) {
    console.error('Error during debug process:', error);
  }
}

debugHandlers();
