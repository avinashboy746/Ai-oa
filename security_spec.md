# OA AI Security Specification

## Data Invariants
1. Every document inside `/users/{userId}` is private PII (contains `email`); only the owning user (`request.auth.uid == userId`) or a verified admin (`isAdmin()`) may read it.
2. Users cannot self-assign `role: "admin"`, `plan: "premium"`, or `status: "active"` to unban themselves.
3. Every `/conversations/{conversationId}` belongs to exactly one `ownerId`, which is immutable after creation.
4. Every `/conversations/{conversationId}/messages/{messageId}` requires the parent conversation to exist and be owned by `request.auth.uid` (or `isAdmin()`).
5. All `allow list` queries evaluate `resource.data.ownerId == request.auth.uid` (or `isAdmin()`) directly inside the security rules.
6. No API keys or OAuth client secrets are ever stored in Firestore or sent to the browser.
7. All `create` operations validate `hasAll` and `hasOnly` plus `createdAt == request.time`.
8. All `update` operations wrap logic in `isValid<Entity>(incoming())` and restrict changed keys using `affectedKeys().hasOnly(...)`.

## Dirty Dozen Adversarial Payloads
1. Self-promotion on signup: creating `/users/{uid}` with `role: "admin"` -> DENIED.
2. Free-to-premium hijack: updating `/users/{uid}` with `plan: "premium"` -> DENIED.
3. Unban self-update: updating banned `/users/{uid}` with `status: "active"` -> DENIED.
4. Shadow field injection: creating `/conversations/{cid}` with `{ ..., isVerified: true }` -> DENIED.
5. Unverified admin email spoof: signing in with `email: "palr03553@gmail.com"` and `email_verified: false` -> DENIED.
6. Cross-user PII read: reading `/users/{otherUid}` as non-admin -> DENIED.
7. Cross-user conversation list: querying `/conversations` without `where('ownerId', '==', uid)` -> DENIED.
8. Orphaned message creation: writing `/conversations/fakeId/messages/m1` when parent does not exist -> DENIED.
9. Owner impersonation on create: creating `/conversations/{cid}` with `ownerId: "victimUid"` -> DENIED.
10. ID poisoning: creating `/conversations/<200-char-invalid-id>` -> DENIED.
11. Value poisoning on update: updating `/conversations/{cid}` title to a 5000-character string or boolean -> DENIED.
12. Client-side plugin approval escalation: non-admin updating `/plugins/{id}` with `approved: true` -> DENIED.
