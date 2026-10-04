import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  displayValueFromTargetProperties,
  loadMethodTargetProperties,
  stampRelationDisplayValues,
  type StampableRelation,
} from '../../../../../../src/services/kg/workflows/merge/mergeRelationOptionValues';
import { MergeFieldSelectionService } from '../../../../../../src/services/kg/workflows/merge/MergeFieldSelectionService';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

function contact(id: string): Entity {
  return {
    id,
    type: 'Contact',
    name: id,
    properties: { first_name: 'Ada', last_name: 'Lovelace' },
    confidence: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
  } as Entity;
}

function productionEmailRel(
  from: string,
  emailId: string
): StampableRelation & {
  id: string;
  from_entity_id: string;
  is_current: boolean;
} {
  return {
    id: `rel-${emailId}`,
    from_entity_id: from,
    to_entity_id: emailId,
    relation_type: 'has_email',
    properties: { type: 'work', is_primary: true },
    is_current: true,
  };
}

describe('mergeRelationOptionValues', () => {
  it('reads address/number/meeting_id from the target entity, not relation flags', () => {
    expect(
      displayValueFromTargetProperties('has_email', {
        address: 'ada@personal.com',
        type: 'work',
      })
    ).toBe('ada@personal.com');
    expect(
      displayValueFromTargetProperties('has_phone', { number: '+15551212' })
    ).toBe('+15551212');
    expect(
      displayValueFromTargetProperties('has_meeting_id', {
        meeting_id: 'zoom-1',
      })
    ).toBe('zoom-1');
    expect(
      displayValueFromTargetProperties('has_email', { type: 'work' })
    ).toBe('');
  });

  it('never renders a non-scalar target property as "[object Object]"', () => {
    expect(
      displayValueFromTargetProperties('has_email', {
        address: { local: 'ada', domain: 'personal.com' },
      })
    ).toBe('');
    expect(
      displayValueFromTargetProperties('has_meeting_id', {
        meeting_id: ['zoom-1'],
      })
    ).toBe('');
    expect(
      displayValueFromTargetProperties('has_phone', { number: 15551212 })
    ).toBe('15551212');
  });

  it('stamps production has_email edges so generateRelationOptions can auto-select them', () => {
    const relations = [productionEmailRel('contact-loser', 'email-personal')];
    stampRelationDisplayValues(
      relations,
      new Map([['email-personal', { address: 'ada@personal.com' }]])
    );

    expect(relations[0].properties?.value).toBe('ada@personal.com');

    const service = new MergeFieldSelectionService();
    const options = service.generateRelationOptions(
      [contact('contact-rep'), contact('contact-loser')],
      relations as never,
      'email'
    );

    expect(options.map((option) => option.entity_id)).toEqual([
      'email-personal',
    ]);
    expect(options[0].value).toBe('ada@personal.com');
  });

  it('still offers a valueless has_email so empty auto-select cannot drop it', () => {
    const relations = [productionEmailRel('contact-loser', 'email-personal')];
    const service = new MergeFieldSelectionService();
    const options = service.generateRelationOptions(
      [contact('contact-loser')],
      relations as never,
      'email'
    );

    expect(options).toHaveLength(1);
    expect(options[0].entity_id).toBe('email-personal');
    expect(
      service.generateAutoSelections({
        first_name_options: [],
        last_name_options: [],
        company_options: [],
        email_options: options,
        phone_options: [],
        meeting_options: [],
      }).selected_email_ids
    ).toEqual(['email-personal']);
  });

  it('does not overwrite a relation that already carries value', () => {
    const relations: StampableRelation[] = [
      {
        to_entity_id: 'email-1',
        relation_type: 'has_email',
        properties: { value: 'kept@example.com', type: 'home' },
      },
    ];
    stampRelationDisplayValues(
      relations,
      new Map([['email-1', { address: 'ignored@example.com' }]])
    );
    expect(relations[0].properties?.value).toBe('kept@example.com');
  });

  it('loads only method-target entity properties', async () => {
    const seen: string[] = [];
    const map = await loadMethodTargetProperties(
      [
        productionEmailRel('c1', 'email-1'),
        {
          to_entity_id: 'company-1',
          relation_type: 'works_at',
          properties: {},
        },
      ],
      async (id) => {
        seen.push(id);
        return {
          success: true,
          data: { properties: { address: `${id}@x.com` } },
        };
      }
    );

    expect(seen).toEqual(['email-1']);
    expect(map.get('email-1')).toEqual({ address: 'email-1@x.com' });
  });

  it('property: stamped address is exactly the trimmed target address', () => {
    fc.assert(
      fc.property(fc.emailAddress(), (address) => {
        const relations = [productionEmailRel('c1', 'email-1')];
        stampRelationDisplayValues(
          relations,
          new Map([['email-1', { address: `  ${address}  ` }]])
        );
        expect(relations[0].properties?.value).toBe(address.trim());
      })
    );
  });
});
