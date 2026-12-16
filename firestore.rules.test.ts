/**
 * Adversarial Security Rules Specification Tests ("Dirty Dozen")
 * Verifies identity isolation, RBAC enforcement, schema strictness, and array/string bounds.
 */
export interface DirtyDozenCase {
  id: string;
  description: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TEST_CASES: DirtyDozenCase[] = [
  { id: 'DD-01', description: 'Unauthenticated read on weekly entry', path: '/workspaces/daye-bensa-2026-27/weeks/wk-46', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 'DD-02', description: 'Unverified email spoofing admin email', path: '/workspaces/daye-bensa-2026-27/months/jul-26', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-03', description: 'Non-admin self-assigning supervisor role', path: '/workspaces/daye-bensa-2026-27/members/user123', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'DD-04', description: 'Uninvited external user joining workspace', path: '/workspaces/daye-bensa-2026-27/members/outsider', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'DD-05', description: 'Shadow field injection on weekly entry', path: '/workspaces/daye-bensa-2026-27/weeks/wk-46', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-06', description: 'ID poisoning with invalid characters', path: '/workspaces/daye-bensa-2026-27/weeks/bad!id', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'DD-07', description: 'Resource exhaustion oversized shipments array (>25)', path: '/workspaces/daye-bensa-2026-27/weeks/wk-50', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-08', description: 'Cross-member PII contact read', path: '/workspaces/daye-bensa-2026-27/members/otherUid/private/contact', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 'DD-09', description: 'Client-supplied timestamp spoofing on create', path: '/workspaces/daye-bensa-2026-27', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 'DD-10', description: 'Immutable ownerId overwrite on workspace update', path: '/workspaces/daye-bensa-2026-27', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 'DD-11', description: 'Blanket list query by non-member', path: '/workspaces', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 'DD-12', description: 'Orphaned subcollection write under missing workspace', path: '/workspaces/nonexistent/weeks/wk-1', operation: 'create', expected: 'PERMISSION_DENIED' }
];
