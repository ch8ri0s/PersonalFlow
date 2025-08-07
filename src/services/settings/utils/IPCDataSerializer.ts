/**
 * Handles data serialization for IPC communication
 */
export class IPCDataSerializer {
  /**
   * Make an object cloneable for IPC by removing functions and circular references
   */
  static makeCloneable(obj: any): any {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj === 'function') return undefined;
    
    if (typeof obj === 'object') {
      if (Array.isArray(obj)) {
        return obj.map(item => IPCDataSerializer.makeCloneable(item)).filter(item => item !== undefined);
      } else {
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
          const cloneableValue = IPCDataSerializer.makeCloneable(value);
          if (cloneableValue !== undefined) {
            result[key] = cloneableValue;
          }
        }
        return result;
      }
    }
    
    return obj;
  }

  /**
   * Prepare settings for IPC transmission
   */
  static prepareForIPC(settings: any): any {
    const cloneable = IPCDataSerializer.makeCloneable(settings);
    
    // Additional IPC-specific transformations can be added here
    // For example, converting dates to strings, handling special objects, etc.
    
    return cloneable;
  }

  /**
   * Validate that data can be serialized for IPC
   */
  static validateSerializable(data: any): boolean {
    try {
      JSON.stringify(data);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Deep clone an object for safe manipulation
   */
  static deepClone<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return new Date(obj.getTime()) as unknown as T;
    if (Array.isArray(obj)) return obj.map(IPCDataSerializer.deepClone) as unknown as T;
    
    const cloned = {} as T;
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        cloned[key] = IPCDataSerializer.deepClone(obj[key]);
      }
    }
    return cloned;
  }
}