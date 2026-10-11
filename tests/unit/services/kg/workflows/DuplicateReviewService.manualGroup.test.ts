/**
 * DuplicateReviewService — manual group creation + member hydration
 *
 * Covers the manual merge entry point (two rows selected in a table) and
 * the contact hydration applied to group payloads so the side-by-side
 * review shows the emails/phones the detection pipeline matched on.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DuplicateReviewService } from '../../../../../src/services/kg/workflows/DuplicateReviewService';

const contactEntity = (id: string, properties: Record<string, unknown>) => ({
  id,
  type: 'Contact',
  name: `${properties.first_name ?? ''} ${properties.last_name ?? ''}`.trim(),
  properties,
});

describe('DuplicateReviewService manual groups', () => {
  let duplicateGroupRepo: any;
  let entityService: any;
  let contactHydrationService: any;
  let service: DuplicateReviewService;

  const entityA = contactEntity('e1', {
    first_name: 'Olivier',
    last_name: 'Schaer',
  });
  const entityB = contactEntity('e2', {
    first_name: 'Olivier',
    last_name: 'Schaer',
  });

  beforeEach(() => {
    duplicateGroupRepo = {
      find: vi.fn().mockResolvedValue([]),
      findById: vi.fn(),
      create: vi.fn(),
      addMember: vi.fn().mockResolvedValue({}),
      getMembers: vi.fn().mockResolvedValue([]),
    };
    entityService = {
      getEntity: vi.fn(async (id: string) => ({
        success: true,
        data: id === 'e1' ? entityA : id === 'e2' ? entityB : null,
      })),
    };
    contactHydrationService = {
      // Echo entities back with hydrated emails merged into properties
      hydrateContacts: vi.fn(async (entities: any[]) => ({
        success: true,
        data: entities.map((e) => ({
          ...e,
          properties: {
            ...e.properties,
            emails: [{ address: `${e.id}@example.com`, is_primary: true }],
          },
        })),
      })),
    };

    service = new DuplicateReviewService(
      duplicateGroupRepo,
      {} as any, // deduplicationService — not used by these paths
      entityService,
      contactHydrationService
    );
  });

  it('creates a manual group with both members and returns hydrated details', async () => {
    const createdGroup = {
      id: 'dup_manual_1',
      entity_type: 'Contact',
      confidence_score: 1.0,
      detection_method: 'manual',
      status: 'pending',
    };
    duplicateGroupRepo.create.mockResolvedValue(createdGroup);
    duplicateGroupRepo.findById.mockResolvedValue(createdGroup);
    duplicateGroupRepo.getMembers.mockResolvedValue([
      { entity_id: 'e1', is_representative: true, field_scores: {} },
      { entity_id: 'e2', is_representative: false, field_scores: {} },
    ]);

    const result = await service.createManualGroup(['e1', 'e2'], 'Contact');

    expect(result.success).toBe(true);
    expect(duplicateGroupRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_type: 'Contact',
        confidence_score: 1.0,
        detection_method: 'manual',
        status: 'pending',
      })
    );
    expect(duplicateGroupRepo.addMember).toHaveBeenCalledTimes(2);
    expect(duplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
      1,
      'dup_manual_1',
      'e1',
      {},
      true
    );
    expect(duplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
      2,
      'dup_manual_1',
      'e2',
      {},
      false
    );
    // Members come back with hydrated emails in properties
    const members = result.data?.members ?? [];
    const properties = members[0]?.entity?.properties as
      | Record<string, unknown>
      | undefined;
    expect(properties?.emails).toEqual([
      { address: 'e1@example.com', is_primary: true },
    ]);
  });

  it('reuses an existing pending group covering the same entities', async () => {
    const existing = {
      id: 'dup_existing',
      entity_type: 'Contact',
      status: 'pending',
    };
    duplicateGroupRepo.find.mockResolvedValue([existing]);
    duplicateGroupRepo.findById.mockResolvedValue(existing);
    duplicateGroupRepo.getMembers.mockResolvedValue([
      { entity_id: 'e2', is_representative: false, field_scores: {} },
      { entity_id: 'e1', is_representative: true, field_scores: {} },
    ]);

    const result = await service.createManualGroup(['e1', 'e2'], 'Contact');

    expect(result.success).toBe(true);
    expect(result.data!.id).toBe('dup_existing');
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
  });

  it('rejects when an entity does not exist', async () => {
    const result = await service.createManualGroup(
      ['e1', 'missing'],
      'Contact'
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('missing');
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
  });

  it('rejects when an entity type does not match', async () => {
    const result = await service.createManualGroup(['e1', 'e2'], 'Company');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Contact');
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
  });

  it('does not run contact hydration for Company groups', async () => {
    const companyGroup = {
      id: 'dup_company',
      entity_type: 'Company',
      status: 'pending',
    };
    duplicateGroupRepo.findById.mockResolvedValue(companyGroup);
    duplicateGroupRepo.getMembers.mockResolvedValue([
      { entity_id: 'c1', is_representative: true, field_scores: {} },
    ]);
    entityService.getEntity.mockResolvedValue({
      success: true,
      data: { id: 'c1', type: 'Company', name: 'ACME', properties: {} },
    });

    const result = await service.getGroupDetails('dup_company');

    expect(result.success).toBe(true);
    expect(contactHydrationService.hydrateContacts).not.toHaveBeenCalled();
  });

  it('falls back to un-hydrated entities when hydration fails', async () => {
    const group = {
      id: 'dup_x',
      entity_type: 'Contact',
      status: 'pending',
    };
    duplicateGroupRepo.findById.mockResolvedValue(group);
    duplicateGroupRepo.getMembers.mockResolvedValue([
      { entity_id: 'e1', is_representative: true, field_scores: {} },
    ]);
    contactHydrationService.hydrateContacts.mockResolvedValue({
      success: false,
      error: 'hydration failed',
    });

    const result = await service.getGroupDetails('dup_x');

    expect(result.success).toBe(true);
    expect(result.data!.members[0].entity).toEqual(entityA);
  });
});
