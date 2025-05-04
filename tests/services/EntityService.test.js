const EntityService = require('../../src/services/EntityService');
const DatabaseService = require('../../src/services/DatabaseService');
const { ValidationError } = require('../../src/utils/errors');

// Mock DatabaseService
jest.mock('../../src/services/DatabaseService', () => ({
  createEntity: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  dbRun: jest.fn(),
  createRelationship: jest.fn(),
  getPersonWithRelations: jest.fn(),
  getCompanyWithRelations: jest.fn(),
  getDealWithParticipants: jest.fn(),
  updateEntity: jest.fn(),
  deleteEntity: jest.fn(),
  get: jest.fn(),
  run: jest.fn(),
}));

describe('EntityService - Activities', () => {
  beforeEach(() => {
    // Clear all mocks before each test
    jest.clearAllMocks();
  });

  describe('createActivity', () => {
    const validActivityData = {
      type: 'meeting',
      entity_type: 'person',
      entity_id: 'person123',
      title: 'Product Demo',
      description: 'Demonstrated new features',
      actor: {
        id: 'user123',
        type: 'user',
        name: 'Jane Smith',
      },
      channel: {
        type: 'meeting',
        metadata: {
          platform: 'Teams',
          duration: 45,
        },
      },
      ai_summary: {
        key_points: ['Discussed pricing'],
        sentiment: 'positive',
      },
    };

    it('should create an activity with valid data', async () => {
      // Mock the created activity with stringified metadata
      const createdActivity = {
        id: 'activity123',
        type: 'meeting',
        entity_type: 'person',
        entity_id: 'person123',
        title: 'Product Demo',
        metadata: JSON.stringify({
          actor: {
            id: 'user123',
            type: 'user',
            name: 'Jane Smith',
          },
          channel: {
            type: 'meeting',
            metadata: {
              platform: 'Teams',
              duration: 45,
            },
          },
          ai_summary: {
            key_points: ['Discussed pricing'],
            sentiment: 'positive',
          },
        }),
      };

      DatabaseService.createEntity.mockResolvedValue('activity123');
      DatabaseService.dbGet.mockResolvedValue(createdActivity);

      const result = await EntityService.createActivity(validActivityData);

      expect(DatabaseService.createEntity).toHaveBeenCalledWith(
        'activities',
        expect.objectContaining({
          type: 'meeting',
          entity_type: 'person',
          entity_id: 'person123',
          metadata: expect.any(String),
        })
      );

      // Verify the parsed result
      expect(result).toEqual({
        id: 'activity123',
        type: 'meeting',
        entity_type: 'person',
        entity_id: 'person123',
        title: 'Product Demo',
        metadata: {
          actor: {
            id: 'user123',
            type: 'user',
            name: 'Jane Smith',
          },
          channel: {
            type: 'meeting',
            metadata: {
              platform: 'Teams',
              duration: 45,
            },
          },
          ai_summary: {
            key_points: ['Discussed pricing'],
            sentiment: 'positive',
          },
        },
      });
    });

    it('should create an activity with minimal valid data', async () => {
      const minimalData = {
        type: 'note',
        entity_type: 'person',
        entity_id: 'person123',
        title: 'Quick Note',
      };

      const createdActivity = {
        id: 'activity123',
        ...minimalData,
        metadata: '{}',
      };

      DatabaseService.createEntity.mockResolvedValue('activity123');
      DatabaseService.dbGet.mockResolvedValue(createdActivity);

      const result = await EntityService.createActivity(minimalData);
      expect(result.metadata).toEqual({});
    });

    it('should handle database errors during creation', async () => {
      DatabaseService.createEntity.mockRejectedValue(
        new Error('Database error')
      );

      await expect(
        EntityService.createActivity(validActivityData)
      ).rejects.toThrow('Database error');
    });

    it('should validate required fields', async () => {
      const invalidData = {
        type: 'meeting',
        // Missing entity_type and entity_id
        title: 'Test',
      };

      await expect(EntityService.createActivity(invalidData)).rejects.toThrow(
        ValidationError
      );
    });

    it('should validate actor type', async () => {
      const invalidActorData = {
        ...validActivityData,
        actor: {
          id: 'user123',
          type: 'invalid_type', // Invalid actor type
          name: 'Jane',
        },
      };

      await expect(
        EntityService.createActivity(invalidActorData)
      ).rejects.toThrow('actor.type must be one of: user, system, ai');
    });

    it('should validate channel type', async () => {
      const invalidChannelData = {
        ...validActivityData,
        channel: {
          type: 'invalid_channel', // Invalid channel type
        },
      };

      await expect(
        EntityService.createActivity(invalidChannelData)
      ).rejects.toThrow(
        'channel.type must be one of: email, meeting, call, note, ai'
      );
    });

    it('should validate actor id when actor is provided', async () => {
      const invalidActorData = {
        ...validActivityData,
        actor: {
          type: 'user',
          name: 'Jane',
          // Missing id
        },
      };

      await expect(
        EntityService.createActivity(invalidActorData)
      ).rejects.toThrow('actor.id is required when actor is provided');
    });

    it('should handle invalid JSON in metadata', async () => {
      const mockActivity = {
        id: 'activity123',
        type: 'meeting',
        metadata: 'invalid json',
      };

      DatabaseService.dbGet.mockResolvedValue(mockActivity);
      const result = await EntityService.getActivity('activity123');
      expect(result.metadata).toEqual({});
    });
  });

  describe('getActivity', () => {
    it('should retrieve an activity with parsed metadata', async () => {
      const mockActivity = {
        id: 'activity123',
        type: 'meeting',
        metadata: JSON.stringify({
          actor: { id: 'user123', type: 'user' },
          channel: { type: 'meeting' },
        }),
      };

      DatabaseService.dbGet.mockResolvedValue(mockActivity);

      const result = await EntityService.getActivity('activity123');

      expect(DatabaseService.dbGet).toHaveBeenCalledWith(
        'SELECT * FROM activities WHERE id = ?',
        ['activity123']
      );
      expect(result.metadata).toEqual({
        actor: { id: 'user123', type: 'user' },
        channel: { type: 'meeting' },
      });
    });

    it('should return null for non-existent activity', async () => {
      DatabaseService.dbGet.mockResolvedValue(null);

      const result = await EntityService.getActivity('nonexistent');
      expect(result).toBeNull();
    });

    it('should handle database errors', async () => {
      DatabaseService.dbGet.mockRejectedValue(new Error('Database error'));

      await expect(EntityService.getActivity('activity123')).rejects.toThrow(
        'Database error'
      );
    });
  });

  describe('getActivityTimeline', () => {
    const mockActivities = [
      {
        id: 'activity1',
        type: 'email',
        metadata: JSON.stringify({
          channel: { type: 'email' },
        }),
        entity: JSON.stringify({
          type: 'person',
          id: 'person123',
          name: 'John Doe',
        }),
      },
      {
        id: 'activity2',
        type: 'meeting',
        metadata: JSON.stringify({
          channel: { type: 'meeting' },
        }),
        entity: JSON.stringify({
          type: 'person',
          id: 'person123',
          name: 'John Doe',
        }),
      },
    ];

    it('should retrieve timeline with filters', async () => {
      DatabaseService.dbAll.mockResolvedValue(mockActivities);

      const result = await EntityService.getActivityTimeline(
        'person',
        'person123',
        {
          types: ['email'],
          channels: ['email'],
          limit: 10,
        }
      );

      expect(DatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE a.entity_type = ? AND a.entity_id = ?'),
        expect.arrayContaining(['person', 'person123', 'email', 'email', 10, 0])
      );

      expect(result).toHaveLength(2);
      expect(result[0].metadata).toBeDefined();
      expect(result[0].entity).toBeDefined();
    });

    it('should handle empty filters', async () => {
      DatabaseService.dbAll.mockResolvedValue([]);

      const result = await EntityService.getActivityTimeline(
        'person',
        'person123'
      );

      expect(DatabaseService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE a.entity_type = ? AND a.entity_id = ?'),
        expect.arrayContaining(['person', 'person123', 20, 0])
      );

      expect(result).toHaveLength(0);
    });

    it('should handle invalid JSON in activity metadata', async () => {
      const activitiesWithInvalidJson = [
        {
          id: 'activity1',
          type: 'email',
          metadata: 'invalid json',
          entity: JSON.stringify({
            type: 'person',
            id: 'person123',
            name: 'John Doe',
          }),
        },
      ];

      DatabaseService.dbAll.mockResolvedValue(activitiesWithInvalidJson);

      const result = await EntityService.getActivityTimeline(
        'person',
        'person123'
      );
      expect(result[0].metadata).toEqual({});
    });

    it('should handle invalid JSON in entity data', async () => {
      const activitiesWithInvalidEntityJson = [
        {
          id: 'activity1',
          type: 'email',
          metadata: JSON.stringify({ type: 'email' }),
          entity: 'invalid json',
        },
      ];

      DatabaseService.dbAll.mockResolvedValue(activitiesWithInvalidEntityJson);

      const result = await EntityService.getActivityTimeline(
        'person',
        'person123'
      );
      expect(result[0].entity).toBeNull();
    });

    it('should handle database errors', async () => {
      DatabaseService.dbAll.mockRejectedValue(new Error('Database error'));

      await expect(
        EntityService.getActivityTimeline('person', 'person123')
      ).rejects.toThrow('Database error');
    });
  });

  describe('getActivityStats', () => {
    it('should return activity statistics', async () => {
      const mockStats = {
        total_activities: 5,
        activity_types: JSON.stringify(['email', 'meeting']),
        channel_types: JSON.stringify(['email', 'meeting']),
        ai_summaries_count: 2,
      };

      DatabaseService.dbGet.mockResolvedValue(mockStats);

      const result = await EntityService.getActivityStats(
        'person',
        'person123'
      );

      expect(DatabaseService.dbGet).toHaveBeenCalledWith(
        expect.stringMatching(
          /SELECT.*total_activities.*FROM activities.*WHERE entity_type = \? AND entity_id = \?/s
        ),
        ['person', 'person123']
      );

      expect(result).toEqual({
        total_activities: 5,
        activity_types: ['email', 'meeting'],
        channel_types: ['email', 'meeting'],
        ai_summaries_count: 2,
      });
    });

    it('should handle invalid JSON in statistics', async () => {
      const mockStatsWithInvalidJson = {
        total_activities: 5,
        activity_types: 'invalid json',
        channel_types: 'invalid json',
        ai_summaries_count: 2,
      };

      DatabaseService.dbGet.mockResolvedValue(mockStatsWithInvalidJson);

      const result = await EntityService.getActivityStats(
        'person',
        'person123'
      );
      expect(result.activity_types).toEqual([]);
      expect(result.channel_types).toEqual([]);
    });

    it('should handle database errors', async () => {
      DatabaseService.dbGet.mockRejectedValue(new Error('Database error'));

      await expect(
        EntityService.getActivityStats('person', 'person123')
      ).rejects.toThrow('Database error');
    });

    it('should handle null statistics', async () => {
      DatabaseService.dbGet.mockResolvedValue(null);

      const result = await EntityService.getActivityStats(
        'person',
        'person123'
      );
      expect(result).toEqual({
        total_activities: 0,
        activity_types: [],
        channel_types: [],
        ai_summaries_count: 0,
      });
    });
  });
});

describe('EntityService - Person Methods', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const validPersonData = {
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    companies: [{ id: 'company1', role: 'CEO', is_primary: true }],
    tags: ['important', 'client'],
  };

  describe('createPerson', () => {
    it('should create a person with all relationships', async () => {
      DatabaseService.createEntity.mockResolvedValue('person123');
      DatabaseService.getPersonWithRelations.mockResolvedValue({
        id: 'person123',
        ...validPersonData,
      });

      const result = await EntityService.createPerson(validPersonData);

      expect(DatabaseService.createEntity).toHaveBeenCalledWith(
        'people',
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
        })
      );
      expect(DatabaseService.createRelationship).toHaveBeenCalledWith(
        'people_companies',
        expect.objectContaining({
          person_id: expect.any(String),
          company_id: 'company1',
        })
      );
      expect(result).toEqual(
        expect.objectContaining({
          id: 'person123',
          first_name: 'John',
        })
      );
    });

    it('should validate required fields', async () => {
      const invalidData = {
        last_name: 'Doe',
        // Missing first_name
      };

      await expect(EntityService.createPerson(invalidData)).rejects.toThrow(
        ValidationError
      );
    });

    it('should validate email format', async () => {
      const invalidData = {
        ...validPersonData,
        email: 'invalid-email',
      };

      await expect(EntityService.createPerson(invalidData)).rejects.toThrow(
        'Invalid email format'
      );
    });
  });

  describe('updatePerson', () => {
    it('should update person and relationships', async () => {
      const updateData = {
        first_name: 'Johnny',
        companies: [{ id: 'company2', role: 'CTO' }],
        tags: ['vip'],
      };

      DatabaseService.updateEntity.mockResolvedValue();
      DatabaseService.getPersonWithRelations.mockResolvedValue({
        id: 'person123',
        ...updateData,
      });

      const result = await EntityService.updatePerson('person123', updateData);

      expect(DatabaseService.updateEntity).toHaveBeenCalledWith(
        'people',
        'person123',
        updateData
      );
      expect(result.first_name).toBe('Johnny');
    });
  });

  describe('deletePerson', () => {
    it('should delete a person', async () => {
      DatabaseService.deleteEntity.mockResolvedValue(true);
      const result = await EntityService.deletePerson('person123');
      expect(result).toBe(true);
    });
  });
});

describe('EntityService - Company Methods', () => {
  const validCompanyData = {
    name: 'Acme Inc',
    industry: 'Technology',
    tags: ['enterprise', 'tech'],
  };

  describe('createCompany', () => {
    it('should create a company with tags', async () => {
      DatabaseService.createEntity.mockResolvedValue('company123');
      DatabaseService.getCompanyWithRelations.mockResolvedValue({
        id: 'company123',
        ...validCompanyData,
      });

      const result = await EntityService.createCompany(validCompanyData);

      expect(DatabaseService.createEntity).toHaveBeenCalledWith(
        'companies',
        expect.objectContaining({
          name: 'Acme Inc',
        })
      );
      expect(result.name).toBe('Acme Inc');
    });

    it('should validate required fields', async () => {
      const invalidData = {
        industry: 'Technology',
        // Missing name
      };

      await expect(EntityService.createCompany(invalidData)).rejects.toThrow(
        ValidationError
      );
    });
  });

  describe('updateCompany', () => {
    it('should update company and tags', async () => {
      const updateData = {
        name: 'Acme Corp',
        tags: ['enterprise'],
      };

      DatabaseService.updateEntity.mockResolvedValue();
      DatabaseService.getCompanyWithRelations.mockResolvedValue({
        id: 'company123',
        ...updateData,
      });

      const result = await EntityService.updateCompany(
        'company123',
        updateData
      );
      expect(result.name).toBe('Acme Corp');
    });
  });
});

describe('EntityService - Deal Methods', () => {
  const validDealData = {
    name: 'Enterprise License',
    value: 50000,
    status: 'negotiation',
    participants: [
      { type: 'person', id: 'person123', role: 'decision_maker' },
      { type: 'company', id: 'company123', role: 'client' },
    ],
  };

  describe('createDeal', () => {
    it('should create a deal with participants', async () => {
      DatabaseService.createEntity.mockResolvedValue('deal123');
      DatabaseService.getDealWithParticipants.mockResolvedValue({
        id: 'deal123',
        ...validDealData,
      });

      const result = await EntityService.createDeal(validDealData);

      expect(DatabaseService.createEntity).toHaveBeenCalledWith(
        'deals',
        expect.objectContaining({
          name: 'Enterprise License',
          value: 50000,
        })
      );

      // Verify relationship creation for each participant
      validDealData.participants.forEach((participant) => {
        expect(DatabaseService.createRelationship).toHaveBeenCalledWith(
          'deal_participants',
          expect.objectContaining({
            deal_id: expect.any(String),
            entity_type: participant.type,
            entity_id: participant.id,
            role: participant.role,
          })
        );
      });

      expect(result.value).toBe(50000);
    });

    it('should validate required fields', async () => {
      const invalidData = {
        name: 'Deal',
        // Missing value and status
      };

      await expect(EntityService.createDeal(invalidData)).rejects.toThrow(
        ValidationError
      );
    });

    it('should validate value type', async () => {
      const invalidData = {
        ...validDealData,
        value: 'not-a-number',
      };

      await expect(EntityService.createDeal(invalidData)).rejects.toThrow(
        'value must be a number'
      );
    });
  });
});

describe('EntityService - Tag Methods', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('addTags', () => {
    it('should create new tags and relationships', async () => {
      // Mock tag doesn't exist
      DatabaseService.get.mockResolvedValue(null);

      await EntityService.addTags('person', 'person123', [
        'important',
        'client',
      ]);

      expect(DatabaseService.createEntity).toHaveBeenCalledWith(
        'tags',
        expect.objectContaining({
          name: expect.any(String),
        })
      );
      expect(DatabaseService.createRelationship).toHaveBeenCalledWith(
        'entity_tags',
        expect.objectContaining({
          entity_type: 'person',
          entity_id: 'person123',
        })
      );
    });

    it('should reuse existing tags', async () => {
      // Clear any previous mock calls
      jest.clearAllMocks();

      // Mock tag exists
      const existingTag = { id: 'tag123' };
      DatabaseService.get.mockResolvedValue(existingTag);

      await EntityService.addTags('person', 'person123', ['existing']);

      // Should not create new tag entities
      expect(DatabaseService.createEntity).not.toHaveBeenCalled();

      // Should create relationship with existing tag object
      expect(DatabaseService.createRelationship).toHaveBeenCalledWith(
        'entity_tags',
        {
          entity_type: 'person',
          entity_id: 'person123',
          tag_id: existingTag, // Pass the entire tag object
        }
      );
    });
  });

  describe('updateTags', () => {
    it('should clean up old tags and add new ones', async () => {
      await EntityService.updateTags('person', 'person123', ['new-tag']);

      expect(DatabaseService.run).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM entity_tags'),
        ['person', 'person123']
      );
    });
  });
});
