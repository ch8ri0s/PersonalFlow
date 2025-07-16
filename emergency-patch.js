/**
 * Emergency patch to ensure contact handlers are registered
 * To be added to the main index.ts file
 */

// Add after window creation
if (mainWindow) {
  // Add emergency fallback handlers
  ipcMain.on('register-fallbacks', () => {
    logger.info('Registering emergency fallback handlers');
    
    // Contact fallbacks
    if (!ipcMain.eventNames().includes('contact:getAll') && 
        getServices().contactService) {
      
      logger.info('Adding emergency contact:getAll handler');
      
      ipcMain.handle('contact:getAll', async (event, filters) => {
        try {
          const contactService = getServices().contactService;
          if (!contactService) {
            throw new Error('Contact service not available');
          }
          
          logger.info('Emergency handler called: contact:getAll');
          const validatedFilters = {};
          
          if (filters && typeof filters === 'object' && !Array.isArray(filters)) {
            const rawFilters = filters;
            
            if (typeof rawFilters.user_id === 'string') validatedFilters.user_id = rawFilters.user_id;
            if (typeof rawFilters.org_id === 'string') validatedFilters.org_id = rawFilters.org_id;
            if (typeof rawFilters.search === 'string') validatedFilters.search = rawFilters.search;
            if (typeof rawFilters.sort === 'string') validatedFilters.sort = rawFilters.sort;
            if (rawFilters.order === 'ASC' || rawFilters.order === 'DESC') validatedFilters.order = rawFilters.order;
            if (typeof rawFilters.limit === 'number') validatedFilters.limit = rawFilters.limit;
            if (typeof rawFilters.offset === 'number') validatedFilters.offset = rawFilters.offset;
          }

          const contacts = await contactService.getAll(validatedFilters);
          return {
            success: true,
            data: contacts,
          };
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          logger.error('Error in emergency contact:getAll handler:', { error: errorMessage });
          return {
            success: false,
            error: errorMessage,
            data: [],
          };
        }
      });
    }
  });
  
  // Notify renderer that main process is ready
  mainWindow.webContents.once('did-finish-load', () => {
    mainWindow.webContents.send('app-ready');
    mainWindow.webContents.send('ipc-ready');
  });
}
