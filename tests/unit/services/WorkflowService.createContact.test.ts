/**
 * Comprehensive Service Layer Tests for WorkflowService.createContact
 * Tests the complete contact creation workflow at the service level
 *
 * Target: >90% coverage of WorkflowService.createContact method
 * Coverage areas:
 * - Contact data validation
 * - Duplicate detection logic
 * - Auto-merge scenarios
 * - Relationship creation
 * - Transaction handling
 * - Error scenarios
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { WorkflowService } from '../../../src/services/kg/WorkflowService';
import type { ContactCreationWorkflowOptions, ContactCreationResult } from '../../../src/services/kg/WorkflowService';
import type { Entity } from '../../../src/services/kg/EntityServiceFacade';
import type { Relation } from '../../../src/services/kg/RelationshipService.types';

describe('WorkflowService.createContact - Comprehensive Coverage', () => {
  let workflowService: WorkflowService;
  let mockDb: any;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;
  let mockIntelligenceService: any;
  let mockValidationService: any;
  let mockTransactionManager: any;
  let mockOpikService: any;

  beforeEach(() => {
    // Mock database service
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([]),
          finalize: vi.fn()
        }),
        exec: vi.fn()
      }
    };

    // Mock EntityService
    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com'
          },
          created_at: new Date(),
          updated_at: new Date()
        } as Entity
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: null
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          properties: {}
        }
      })
    };

    // Mock RelationshipService
    mockRelationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'relation-123',
          from_entity_id: 'contact-123',
          to_entity_id: 'email-123',
          relation_type: 'has_email'
        } as Relation
      }),
      addEmailToContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-email-123' } as Relation
      }),
      addPhoneToContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-phone-123' } as Relation
      }),
      linkContactToCompany: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-company-123' } as Relation
      }),
      getEntityRelations: vi.fn().mockResolvedValue({
        success: true,
        data: []
      }),
      relationExists: vi.fn().mockResolvedValue({
        success: true,
        data: false
      }),
      deleteRelation: vi.fn().mockResolvedValue({
        success: true,
        data: true
      })
    };

    // Mock SearchService
    mockSearchService = {
      findDuplicates: vi.fn().mockResolvedValue({
        success: true,
        data: []
      }),
      search: vi.fn().mockResolvedValue({
        success: true,
        data: []
      })
    };

    // Mock IntelligenceService
    mockIntelligenceService = {
      extractEntities: vi.fn().mockResolvedValue({
        success: true,
        data: []
      }),
      inferRelationships: vi.fn().mockResolvedValue({
        success: true,
        data: []
      })
    };

    // Mock OpikService for tracing
    mockOpikService = {
      startTrace: vi.fn().mockResolvedValue('trace-123'),
      startSpan: vi.fn().mockResolvedValue('span-123'),
      endSpan: vi.fn().mockResolvedValue(undefined),
      endTrace: vi.fn().mockResolvedValue(undefined)
    };

    // Create WorkflowService instance
    workflowService = new WorkflowService(
      mockDb,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      mockIntelligenceService,
      mockOpikService
    );

    // Mock validation service (internal to WorkflowService)
    mockValidationService = {
      validateContactForm: vi.fn().mockResolvedValue({
        isValid: true,
        errors: [],
        data: {}
      }),
      getRegion: vi.fn().mockReturnValue('US')
    };

    // Inject mocked validation service
    (workflowService as any).validationService = mockValidationService;

    // Mock transaction manager (internal to WorkflowService)
    mockTransactionManager = {
      executeWithRetry: vi.fn().mockImplementation(async (fn) => await fn())
    };
    (workflowService as any).transactionManager = mockTransactionManager;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Input Validation', () => {
    it('should validate contact data before processing', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        }
      };

      await workflowService.createContact(options);

      expect(mockValidationService.validateContactForm).toHaveBeenCalledWith(
        options.contact_data,
        expect.objectContaining({
          region: 'US',
          skipDeduplication: false,
          allowPartialData: false
        })
      );
    });

    it('should return error for invalid contact data', async () => {
      mockValidationService.validateContactForm.mockResolvedValue({
        isValid: false,
        errors: [
          { field: 'email', message: 'Invalid email format' }
        ]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'invalid-email'
        }
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should handle multiple validation errors', async () => {
      mockValidationService.validateContactForm.mockResolvedValue({
        isValid: false,
        errors: [
          { field: 'email', message: 'Invalid email format' },
          { field: 'phone', message: 'Invalid phone number' }
        ]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'bad-email',
          phone: 'bad-phone'
        }
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
      expect(result.error).toContain('Invalid phone number');
    });

    it('should pass skip_deduplication flag to validation', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: { first_name: 'John', last_name: 'Doe' },
        skip_deduplication: true
      };

      await workflowService.createContact(options);

      expect(mockValidationService.validateContactForm).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          skipDeduplication: true
        })
      );
    });
  });

  describe('Duplicate Detection', () => {
    it('should check for duplicates when auto_deduplicate is true', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        auto_deduplicate: true
      };

      await workflowService.createContact(options);

      expect(mockSearchService.findDuplicates).toHaveBeenCalledWith(
        {
          entity_type: 'Contact',
          properties: options.contact_data,
          similarity_threshold: 0.8,
          max_results: 5
        },
        expect.objectContaining({
          service: 'WorkflowService',
          operation: 'createContact'
        })
      );
    });

    it('should skip duplicate check when skip_deduplication is true', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        skip_deduplication: true
      };

      await workflowService.createContact(options);

      expect(mockSearchService.findDuplicates).not.toHaveBeenCalled();
    });

    it('should skip duplicate check when auto_deduplicate is false', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        auto_deduplicate: false
      };

      await workflowService.createContact(options);

      expect(mockSearchService.findDuplicates).not.toHaveBeenCalled();
    });

    it('should return duplicates in result when found', async () => {
      const duplicateContact = {
        id: 'duplicate-123',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' }
      };

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: duplicateContact,
            similarity: 0.85,
            matching_fields: ['first_name', 'last_name', 'email']
          }
        ]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        auto_deduplicate: true
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
      expect(result.data?.duplicates_found).toHaveLength(1);
      expect(result.data?.duplicates_found[0].id).toBe('duplicate-123');
    });

    it('should add warning when duplicates are found', async () => {
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          { entity: { id: 'dup-1' }, similarity: 0.85 },
          { entity: { id: 'dup-2' }, similarity: 0.82 }
        ]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        auto_deduplicate: true
      };

      const result = await workflowService.createContact(options);

      expect(result.data?.warnings).toContain('Found 2 potential duplicates');
    });
  });

  describe('Auto-Merge Logic', () => {
    it('should auto-merge when similarity > 0.9 and auto_merge is true', async () => {
      const duplicateContact = {
        id: 'duplicate-123',
        type: 'Contact',
        name: 'John Doe',
        properties: { first_name: 'John', last_name: 'Doe' }
      };

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: duplicateContact,
            similarity: 0.95 // High similarity
          }
        ]
      });

      // Mock getEntity to return the duplicate entity
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: duplicateContact
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        auto_deduplicate: true,
        auto_merge: true,
        user_id: 'user-123'
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
      expect(result.data?.was_merged).toBe(true);
      expect(result.data?.merged_with).toContain('duplicate-123');
    });

    it('should not auto-merge when similarity <= 0.9', async () => {
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: { id: 'duplicate-123' },
            similarity: 0.89 // Below threshold
          }
        ]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        auto_deduplicate: true,
        auto_merge: true
      };

      const result = await workflowService.createContact(options);

      expect(result.data?.was_merged).toBe(false);
      expect(mockEntityService.createEntity).toHaveBeenCalled();
    });

    it('should not auto-merge when auto_merge is false', async () => {
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [
          {
            entity: { id: 'duplicate-123' },
            similarity: 0.95
          }
        ]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        auto_deduplicate: true,
        auto_merge: false
      };

      const result = await workflowService.createContact(options);

      expect(result.data?.was_merged).toBe(false);
    });
  });

  describe('Contact Entity Creation', () => {
    it('should create contact entity with correct data', async () => {
      const contactData = {
        first_name: 'Alice',
        last_name: 'Smith',
        email: 'alice@example.com',
        phone: '+1-555-987-6543',
        company: 'Tech Corp',
        title: 'Engineer'
      };

      const options: ContactCreationWorkflowOptions = {
        contact_data: contactData,
        user_id: 'user-123'
      };

      await workflowService.createContact(options);

      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Contact',
        data: contactData,
        userId: 'user-123'
      });
    });

    it('should return error when entity creation fails', async () => {
      mockEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Database constraint violation',
        data: null
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await expect(
        workflowService.createContact(options)
      ).rejects.toThrow('Failed to create contact entity');
    });

    it('should handle entity creation with minimal data', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'Contact',
          data: { first_name: 'John', last_name: 'Doe' }
        })
      );
    });
  });

  describe('Relationship Creation', () => {
    it('should create relationships when create_relations is true', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1-555-123-4567'
        },
        create_relations: true
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
      expect(result.data?.created_relations).toBeDefined();
    });

    it('should skip relationship creation when create_relations is false', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        create_relations: false
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
      expect(result.data?.created_relations).toEqual([]);
      expect(mockRelationshipService.addEmailToContact).not.toHaveBeenCalled();
    });

    it('should create email relationships', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'contact-123',
            type: 'Contact',
            properties: { email: 'john@example.com' }
          }
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'email-123',
            type: 'Email',
            properties: { address: 'john@example.com' }
          }
        });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        create_relations: true
      };

      await workflowService.createContact(options);

      expect(mockRelationshipService.addEmailToContact).toHaveBeenCalled();
    });

    it('should handle multiple emails', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'contact-123',
            type: 'Contact',
            properties: {
              emails: [
                { value: 'work@example.com', isPrimary: true },
                { value: 'personal@example.com', isPrimary: false }
              ]
            }
          }
        })
        .mockResolvedValue({
          success: true,
          data: { id: 'email-entity', type: 'Email' }
        });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { value: 'work@example.com', isPrimary: true },
            { value: 'personal@example.com', isPrimary: false }
          ]
        },
        create_relations: true
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
    });

    it('should create company relationships', async () => {
      mockSearchService.search.mockResolvedValue({
        success: true,
        data: []
      });

      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'contact-123',
            type: 'Contact',
            properties: { company: 'Acme Corp' }
          }
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-123',
            type: 'Company',
            properties: { name: 'Acme Corp' }
          }
        });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corp'
        },
        create_relations: true
      };

      await workflowService.createContact(options);

      expect(mockRelationshipService.linkContactToCompany).toHaveBeenCalled();
    });

    it('should handle relationship creation failures gracefully', async () => {
      mockRelationshipService.addEmailToContact.mockResolvedValue({
        success: false,
        error: 'Relation already exists',
        data: null
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        },
        create_relations: true
      };

      const result = await workflowService.createContact(options);

      // Contact should still be created even if relationship fails
      expect(result.success).toBe(true);
      expect(result.data?.contact).toBeDefined();
    });
  });

  describe('Transaction Handling', () => {
    it('should execute creation in transaction', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await workflowService.createContact(options);

      expect(mockTransactionManager.executeWithRetry).toHaveBeenCalled();
    });

    it('should rollback on error', async () => {
      mockEntityService.createEntity.mockRejectedValue(
        new Error('Database error')
      );

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await expect(
        workflowService.createContact(options)
      ).rejects.toThrow('Database error');
    });

    it('should use transaction manager for execution', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await workflowService.createContact(options);

      // Verify transaction manager was called
      expect(mockTransactionManager.executeWithRetry).toHaveBeenCalled();

      // Verify it was called with a function
      const callArgs = mockTransactionManager.executeWithRetry.mock.calls[0];
      expect(typeof callArgs[0]).toBe('function');
    });
  });

  describe('Opik Tracing Integration', () => {
    it('should start trace for contact creation', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        auto_deduplicate: true
      };

      await workflowService.createContact(options);

      expect(mockOpikService.startTrace).toHaveBeenCalledWith(
        'contact_creation_workflow',
        expect.objectContaining({
          has_dedup: true,
          skip_dedup: false
        })
      );
    });

    it('should end trace on success', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await workflowService.createContact(options);

      expect(mockOpikService.endTrace).toHaveBeenCalledWith(
        'trace-123',
        expect.objectContaining({
          contact_id: 'entity-123',
          was_merged: false
        })
      );
    });

    it('should end trace with error on failure', async () => {
      mockEntityService.createEntity.mockRejectedValue(
        new Error('Creation failed')
      );

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await expect(
        workflowService.createContact(options)
      ).rejects.toThrow('Creation failed');

      expect(mockOpikService.endTrace).toHaveBeenCalledWith(
        'trace-123',
        undefined,
        'Creation failed'
      );
    });

    it('should track validation span', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        }
      };

      await workflowService.createContact(options);

      expect(mockOpikService.startSpan).toHaveBeenCalledWith(
        'trace-123',
        'validation'
      );
      expect(mockOpikService.endSpan).toHaveBeenCalledWith('span-123');
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty contact_data', async () => {
      mockValidationService.validateContactForm.mockResolvedValue({
        isValid: false,
        errors: [{ field: 'first_name', message: 'Required' }]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {}
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(false);
    });

    it('should handle null contact_data gracefully', async () => {
      mockValidationService.validateContactForm.mockResolvedValue({
        isValid: false,
        errors: [{ field: 'data', message: 'Contact data is required' }]
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: null as any
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(false);
    });

    it('should handle very long field values', async () => {
      const longString = 'a'.repeat(10000);
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: longString,
          last_name: 'Doe',
          notes: longString
        }
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalled();
    });

    it('should handle special characters in names', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: "O'Connor",
          last_name: 'José-María',
          email: 'test@example.com'
        }
      };

      const result = await workflowService.createContact(options);

      expect(result.success).toBe(true);
    });

    it('should handle concurrent duplicate checks', async () => {
      let callCount = 0;
      mockSearchService.findDuplicates.mockImplementation(async () => {
        callCount++;
        await new Promise(resolve => setTimeout(resolve, 10));
        return { success: true, data: [] };
      });

      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        auto_deduplicate: true
      };

      await Promise.all([
        workflowService.createContact(options),
        workflowService.createContact(options)
      ]);

      expect(callCount).toBe(2);
    });
  });

  describe('Performance', () => {
    it('should complete simple contact creation quickly', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        skip_deduplication: true
      };

      const startTime = Date.now();
      await workflowService.createContact(options);
      const duration = Date.now() - startTime;

      // Should complete in under 100ms for simple case
      expect(duration).toBeLessThan(100);
    });

    it('should handle batch creation efficiently', async () => {
      const options: ContactCreationWorkflowOptions = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe'
        },
        skip_deduplication: true
      };

      const startTime = Date.now();
      await Promise.all([
        workflowService.createContact(options),
        workflowService.createContact(options),
        workflowService.createContact(options),
        workflowService.createContact(options),
        workflowService.createContact(options)
      ]);
      const duration = Date.now() - startTime;

      // 5 contacts should complete in under 500ms
      expect(duration).toBeLessThan(500);
    });
  });
});
