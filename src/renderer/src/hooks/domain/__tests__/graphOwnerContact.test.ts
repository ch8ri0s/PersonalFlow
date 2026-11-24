// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  isOwnedIdentifierType,
  ownerRelationFor,
  resolveOwnerContactId,
} from '../graphOwnerContact';

describe('resolveOwnerContactId (DW-244)', () => {
  function graph(): MultiGraph {
    const g = new MultiGraph();
    g.addNode('contact', { entityType: 'Contact' });
    g.addNode('other', { entityType: 'Contact' });
    g.addNode('email', { entityType: 'Email' });
    g.addNode('phone', { entityType: 'Phone' });
    g.addNode('orphan', { entityType: 'Email' });
    g.addEdge('other', 'email', { relationType: 'related_to' });
    g.addEdge('contact', 'email', { relationType: 'has_email' });
    g.addEdge('contact', 'phone', { relationType: 'has_phone' });
    g.addEdge('orphan', 'other', { relationType: 'has_email' }); // out-edge
    return g;
  }

  it('returns the source of the has_email in-edge, skipping other relations', () => {
    expect(resolveOwnerContactId(graph(), 'email')).toBe('contact');
  });

  it('returns the source of the has_phone in-edge', () => {
    expect(resolveOwnerContactId(graph(), 'phone')).toBe('contact');
  });

  it('returns null for an identifier with no owner in-edge', () => {
    expect(resolveOwnerContactId(graph(), 'orphan')).toBeNull();
  });

  it('returns null for an unknown node', () => {
    expect(resolveOwnerContactId(graph(), 'missing')).toBeNull();
  });
});

describe('isOwnedIdentifierType', () => {
  it('is true for Email and Phone only', () => {
    expect(isOwnedIdentifierType('Email')).toBe(true);
    expect(isOwnedIdentifierType('Phone')).toBe(true);
    expect(isOwnedIdentifierType('Contact')).toBe(false);
    expect(isOwnedIdentifierType('toString')).toBe(false);
  });

  it('ignores casing — the overlay lower-cases the type it resolved', () => {
    expect(isOwnedIdentifierType('email')).toBe(true);
    expect(isOwnedIdentifierType('PHONE')).toBe(true);
    expect(ownerRelationFor('email')).toBe('has_email');
  });
});

describe('ownerRelationFor', () => {
  it('maps Email and Phone to their ownership relation, anything else to null', () => {
    expect(ownerRelationFor('Email')).toBe('has_email');
    expect(ownerRelationFor('Phone')).toBe('has_phone');
    expect(ownerRelationFor('Contact')).toBeNull();
  });
});
