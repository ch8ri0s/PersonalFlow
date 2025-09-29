/**
 * Mock Electron API for integration testing
 * Provides a realistic simulation of IPC communication between renderer and main processes
 */
export class MockElectronAPI {
  private mockData: Map<string, any[]> = new Map();
  private mockResponses: Map<string, any> = new Map();
  private mockErrors: Map<string, Error> = new Map();
  private mockImplementations: Map<string, Function> = new Map();
  private callHistory: Array<{
    channel: string;
    args: any[];
    timestamp: number;
  }> = [];

  public api = {
    invoke: async (channel: string, ...args: any[]): Promise<any> => {
      // Record the call for testing purposes
      this.callHistory.push({
        channel,
        args,
        timestamp: Date.now(),
      });

      // Check for custom implementation first
      if (this.mockImplementations.has(channel)) {
        const implementation = this.mockImplementations.get(channel)!;
        return implementation(...args);
      }

      // Check for mock errors
      if (this.mockErrors.has(channel)) {
        throw this.mockErrors.get(channel);
      }

      // Check for specific mock responses
      if (this.mockResponses.has(channel)) {
        return this.mockResponses.get(channel);
      }

      // Handle common patterns
      return this.handleCommonPatterns(channel, ...args);
    },
  };

  /**
   * Handle common API patterns for realistic behavior
   * Updated for KG architecture with entity-based handlers
   */
  private handleCommonPatterns(channel: string, ...args: any[]): any {
    switch (channel) {
      // Legacy handlers - maintain compatibility
      case 'contact:getAll':
        return { success: true, data: this.mockData.get('contacts') || [] };

      case 'contact:getById':
        const contacts = this.mockData.get('contacts') || [];
        const contact = contacts.find((c) => c.id === args[0]);
        return contact
          ? { success: true, data: contact }
          : { success: false, error: 'Contact not found' };

      case 'contact:delete':
        const contactId = args[0];
        if (!contactId || typeof contactId !== 'string') {
          return { success: false, error: 'Invalid contact ID' };
        }

        const contactList = this.mockData.get('contacts') || [];
        const contactExists = contactList.some((c) => c.id === contactId);

        if (!contactExists) {
          return { success: false, error: 'Contact not found' };
        }

        // Default successful deletion
        return { success: true };

      // KG Entity handlers
      case 'entity:create':
        const createOptions = args[0];
        const entities = this.mockData.get('entities') || [];
        const newEntity = {
          id: `entity_${Date.now()}_${Math.random()}`,
          type: createOptions.type,
          name: this.extractEntityName(createOptions),
          properties: createOptions.data || {},
          created_at: new Date(),
          updated_at: new Date(),
          confidence: 1.0,
        };
        entities.push(newEntity);
        this.mockData.set('entities', entities);
        return { success: true, data: newEntity };

      case 'entity:get':
        const entityId = args[0];
        const allEntities = this.mockData.get('entities') || [];
        const entity = allEntities.find((e) => e.id === entityId);
        return entity
          ? { success: true, data: entity }
          : { success: false, error: 'Entity not found' };

      case 'entity:getByType':
        const entityType = args[0];
        const limit = args[1];
        const entitiesOfType = (this.mockData.get('entities') || [])
          .filter((e: any) => e.type === entityType)
          .slice(0, limit || 100);
        return { success: true, data: entitiesOfType };

      case 'entity:update':
        const updateOptions = args[0];
        const entitiesToUpdate = this.mockData.get('entities') || [];
        const entityIndex = entitiesToUpdate.findIndex(
          (e: any) => e.id === updateOptions.id
        );
        if (entityIndex === -1) {
          return { success: false, error: 'Entity not found' };
        }
        const updatedEntity = {
          ...entitiesToUpdate[entityIndex],
          properties: {
            ...entitiesToUpdate[entityIndex].properties,
            ...updateOptions.data,
          },
          updated_at: new Date(),
        };
        entitiesToUpdate[entityIndex] = updatedEntity;
        this.mockData.set('entities', entitiesToUpdate);
        return { success: true, data: updatedEntity };

      case 'entity:delete':
        const deleteId = args[0];
        const entitiesToDelete = this.mockData.get('entities') || [];
        const deleteIndex = entitiesToDelete.findIndex(
          (e: any) => e.id === deleteId
        );
        if (deleteIndex === -1) {
          return { success: false, error: 'Entity not found' };
        }
        entitiesToDelete.splice(deleteIndex, 1);
        this.mockData.set('entities', entitiesToDelete);
        return { success: true };

      case 'entity:searchByName':
        const searchName = args[0];
        const searchType = args[1];
        const searchEntities = this.mockData.get('entities') || [];
        const results = searchEntities.filter((e: any) => {
          const nameMatch =
            e.name && e.name.toLowerCase().includes(searchName.toLowerCase());
          const typeMatch = !searchType || e.type === searchType;
          return nameMatch && typeMatch;
        });
        return { success: true, data: results };

      // KG Search handlers
      case 'search:findByEmail':
        const email = args[0];
        const emailEntities = this.mockData.get('entities') || [];
        const emailResults = emailEntities.filter(
          (e: any) =>
            e.properties &&
            e.properties.email &&
            e.properties.email.includes(email)
        );
        return { success: true, data: emailResults };

      case 'search:fullText':
        const query = args[0];
        const searchEntityTypes = args[1] || [];
        const fullTextEntities = this.mockData.get('entities') || [];
        const fullTextResults = fullTextEntities.filter((e: any) => {
          const typeMatch =
            searchEntityTypes.length === 0 ||
            searchEntityTypes.includes(e.type);
          const textMatch = JSON.stringify(e)
            .toLowerCase()
            .includes(query.toLowerCase());
          return typeMatch && textMatch;
        });
        return { success: true, data: fullTextResults };

      case 'notes:getByContactId':
        const notes = this.mockData.get('notes') || [];
        return notes.filter((n) => n.contact_id === args[0]);

      case 'interactions:getByContactId':
        const interactions = this.mockData.get('interactions') || [];
        return interactions.filter((i) => i.contact_id === args[0]);

      case 'settings:get':
        return this.mockData.get('settings') || {};

      default:
        return { success: false, error: `Handler not implemented: ${channel}` };
    }
  }

  private extractEntityName(createOptions: any): string {
    if (!createOptions.data) return 'Unnamed Entity';

    const data = createOptions.data;
    switch (createOptions.type) {
      case 'Contact':
        return (
          `${data.first_name || ''} ${data.last_name || ''}`.trim() ||
          'Unnamed Contact'
        );
      case 'Company':
        return data.name || 'Unnamed Company';
      case 'Email':
        return data.address || 'Unnamed Email';
      case 'Phone':
        return data.number || 'Unnamed Phone';
      default:
        return data.name || data.title || 'Unnamed Entity';
    }
  }

  /**
   * Set mock data for specific data types
   */
  setMockData(dataType: string, data: any[]): void {
    this.mockData.set(dataType, [...data]);
  }

  /**
   * Get mock data for specific data types
   */
  getMockData(dataType: string): any[] {
    return this.mockData.get(dataType) || [];
  }

  /**
   * Add item to mock data
   */
  addMockData(dataType: string, item: any): void {
    const existing = this.mockData.get(dataType) || [];
    existing.push(item);
    this.mockData.set(dataType, existing);
  }

  /**
   * Remove items from mock data based on predicate
   */
  removeMockData(dataType: string, predicate: (item: any) => boolean): void {
    const existing = this.mockData.get(dataType) || [];
    const filtered = existing.filter((item) => !predicate(item));
    this.mockData.set(dataType, filtered);
  }

  /**
   * Remove specific contact from mock data
   */
  removeMockContact(contactId: string): void {
    const contacts = this.mockData.get('contacts') || [];
    const filtered = contacts.filter((c) => c.id !== contactId);
    this.mockData.set('contacts', filtered);
  }

  /**
   * Set mock response for specific API call
   */
  setMockResponse(channel: string, response: any): void {
    this.mockResponses.set(channel, response);
  }

  /**
   * Set mock error for specific API call
   */
  setMockError(channel: string, error: Error): void {
    this.mockErrors.set(channel, error);
  }

  /**
   * Set custom implementation for specific API call
   */
  setMockImplementation(channel: string, implementation: Function): void {
    this.mockImplementations.set(channel, implementation);
  }

  /**
   * Clear specific mock
   */
  clearMock(channel: string): void {
    this.mockResponses.delete(channel);
    this.mockErrors.delete(channel);
    this.mockImplementations.delete(channel);
  }

  /**
   * Reset all mocks and data
   */
  reset(): void {
    this.mockData.clear();
    this.mockResponses.clear();
    this.mockErrors.clear();
    this.mockImplementations.clear();
    this.callHistory = [];
  }

  /**
   * Get call history for testing
   */
  getCallHistory(): Array<{ channel: string; args: any[]; timestamp: number }> {
    return [...this.callHistory];
  }

  /**
   * Get calls for specific channel
   */
  getCallsFor(
    channel: string
  ): Array<{ channel: string; args: any[]; timestamp: number }> {
    return this.callHistory.filter((call) => call.channel === channel);
  }

  /**
   * Check if channel was called
   */
  wasChannelCalled(channel: string): boolean {
    return this.callHistory.some((call) => call.channel === channel);
  }

  /**
   * Check if channel was called with specific arguments
   */
  wasChannelCalledWith(channel: string, ...expectedArgs: any[]): boolean {
    return this.callHistory.some(
      (call) =>
        call.channel === channel &&
        JSON.stringify(call.args) === JSON.stringify(expectedArgs)
    );
  }

  /**
   * Get number of calls for specific channel
   */
  getCallCount(channel: string): number {
    return this.callHistory.filter((call) => call.channel === channel).length;
  }

  /**
   * Simulate network delay
   */
  setNetworkDelay(channel: string, delay: number): void {
    const originalImpl =
      this.mockImplementations.get(channel) ||
      this.handleCommonPatterns.bind(this);

    this.mockImplementations.set(channel, async (...args: any[]) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      return originalImpl(channel, ...args);
    });
  }

  /**
   * Simulate intermittent failures
   */
  setIntermittentFailure(
    channel: string,
    failureRate: number,
    error: Error
  ): void {
    const originalImpl =
      this.mockImplementations.get(channel) ||
      this.handleCommonPatterns.bind(this);

    this.mockImplementations.set(channel, (...args: any[]) => {
      if (Math.random() < failureRate) {
        throw error;
      }
      return originalImpl(channel, ...args);
    });
  }

  /**
   * Create a realistic user scenario simulation
   */
  simulateUserScenario(
    scenario: 'normal' | 'slow_network' | 'unstable_connection'
  ): void {
    switch (scenario) {
      case 'slow_network':
        this.setNetworkDelay('contact:delete', 2000);
        this.setNetworkDelay('contact:getAll', 1000);
        break;

      case 'unstable_connection':
        this.setIntermittentFailure(
          'contact:delete',
          0.3,
          new Error('Network timeout')
        );
        this.setIntermittentFailure(
          'contact:getAll',
          0.1,
          new Error('Connection lost')
        );
        break;

      case 'normal':
      default:
        // No special configuration needed for normal scenario
        break;
    }
  }
}
