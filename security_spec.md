# Security Specification — DEEP DEEP DEEP

## 1. Data Invariants
1. **Owner-Only Personal Isolation**: Personal collections (`settings`, `routines`, `spreadsheets`, `sources`, `flashcards`, `notes`, `chats`, `instMemberships`) reside under `/users/{userId}/...` and require `request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`, and `data.ownerId == request.auth.uid`.
2. **Zero-Trust Institutional Isolation**: Institutional collections reside under `/institutions/{instId}/...` and validate membership against `/institutions/{instId}/members/{request.auth.uid}` (`Master Gate`). Non-members cannot read or list any institutional data, and `/institutions` cannot be listed.
3. **Invite-Bound Role Assignment**: Users joining an institution can claim `institution_admin` ONLY if `institutions/{instId}.ownerUid == request.auth.uid`. Otherwise, they MUST present a valid active invite code from `/institutions/{instId}/invites/{inviteCode}` whose `role` matches (`professor` or `student`). Members cannot self-escalate `role` on update.
4. **Student Simulado Privacy Gate**: `/institutions/{instId}/simulados/{simuladoId}` checks `members/{studentUid}.restrictSimuladoScores`: when `true`, ONLY the student (`studentUid == request.auth.uid`) can read those simulado documents; professors and admins receive `PERMISSION_DENIED`.
5. **Immutable Ownership & Server Timestamps**: `ownerId`, `uid`, `authorUid`, `institutionId`, `id`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/users/u1/routines/rt-1`.
2. Cross-user read/list on `/users/u2/spreadsheets` by `u1`.
3. Spoofed `ownerId` (`ownerId: "u2"`) on create under `/users/u1/sources/src-1`.
4. Unverified email (`email_verified: false`) writing to `/users/u1/notes/n1`.
5. Shadow field injection (`isAdmin: true`) on `/users/u1/settings/profile`.
6. Client-forged `createdAt` timestamp (`createdAt != request.time`) on create.
7. Mutating `createdAt` or `ownerId` during an update on `/users/u1/routines/rt-1`.
8. Oversized document ID (`id.size() > 128` or invalid chars like `../admin`).
9. Student attempting to create `/institutions/inst1/members/{uid}` with `role: "professor"` using a `student` invite code.
10. Non-member attempting `get` or `list` on `/institutions/inst1/questions` or `/institutions/inst1/invites`.
11. Professor attempting to read `/institutions/inst1/simulados/{simId}` when target student has `restrictSimuladoScores: true`.
12. Student attempting to modify `role` on update of `/institutions/inst1/members/{uid}` or create official `/institutions/inst1/grades/{gradeId}`.
