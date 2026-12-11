/**
 * Security Rules Verification Spec for DEEP DEEP DEEP
 * Verifies all 12 "Dirty Dozen" adversarial payloads against firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'unauthenticated_write', path: '/users/u1/routines/rt-1', expected: 'PERMISSION_DENIED' },
  { name: 'cross_user_list', path: '/users/u2/spreadsheets', actor: 'u1', expected: 'PERMISSION_DENIED' },
  { name: 'spoofed_owner_id', path: '/users/u1/sources/src-1', payload: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: 'unverified_email', path: '/users/u1/notes/n1', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { name: 'shadow_field_injection', path: '/users/u1/settings/profile', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'forged_created_at', path: '/users/u1/routines/rt-3', payload: { createdAt: '2020-01-01' }, expected: 'PERMISSION_DENIED' },
  { name: 'mutate_immutable_owner', path: '/users/u1/routines/rt-1', op: 'update', payload: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: 'invalid_doc_id', path: '/users/u1/routines/bad$id!', expected: 'PERMISSION_DENIED' },
  { name: 'student_privilege_escalation', path: '/institutions/inst1/members/u2', payload: { role: 'professor', inviteCodeUsed: 'ALU-123' }, expected: 'PERMISSION_DENIED' },
  { name: 'non_member_list_questions', path: '/institutions/inst1/questions', actor: 'outsider', expected: 'PERMISSION_DENIED' },
  { name: 'professor_read_restricted_simulado', path: '/institutions/inst1/simulados/sim1', actor: 'prof1', expected: 'PERMISSION_DENIED' },
  { name: 'student_create_official_grade', path: '/institutions/inst1/grades/g1', actor: 'student1', expected: 'PERMISSION_DENIED' },
] as const;
