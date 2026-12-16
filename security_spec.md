# Security Specification — Daye Bensa Logistics & Documentation Portal

## 1. Data Invariants
1. **Workspace Boundary**: Every `months`, `weeks`, `reviews`, `members`, and `invites` document belongs strictly to a valid parent `/workspaces/{workspaceId}` document verified via `exists()` / `get()`.
2. **Membership & Role Gate**: Only verified administrators (`Docs@dayebensacoffee.com` with `email_verified == true` or `/admins/{uid}`) or active workspace members (`/workspaces/{workspaceId}/members/{uid}`) can read or update operational records (`months`, `weeks`, `reviews`).
3. **No Self-Elevated Roles**: A user creating their own `/members/{uid}` document cannot assign `role: 'supervisor'` unless they are already an admin, and must have either a verified `@dayebensacoffee.com` email or an existing invite doc matching their verified email.
4. **PII Isolation**: Member email addresses are stored exclusively in `/workspaces/{workspaceId}/members/{memberId}/private/contact`, readable only by the member (`uid == memberId`) or an admin.
5. **Strict Key & Size Limits**: Every write validates required + allowed keys via `hasAll` / `hasOnly`, enforces string `.size()` bounds, bounds arrays (`<= 25`), validates ID format `^[a-zA-Z0-9_\-]+$`, and locks `createdAt`/`ownerId` as immutable.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read** on `/workspaces/daye-bensa-2026-27/weeks/wk-46` -> DENIED.
2. **Unverified email write** (`email_verified: false` spoofing `Docs@dayebensacoffee.com`) -> DENIED.
3. **Self-assigned supervisor role** by non-admin creating `/members/{uid}` with `role: 'supervisor'` -> DENIED.
4. **Uninvited non-company user** attempting to join `/members/{uid}` without invite or `@dayebensacoffee.com` domain -> DENIED.
5. **Shadow field injection** (`isVerified: true` or `ghost: 1`) on `weeks` or `months` create/update -> DENIED.
6. **ID poisoning** with 200-char or invalid-char `weekId` (`/weeks/bad!id...`) -> DENIED.
7. **Resource exhaustion** (2000-char `meetingDate` or oversized array `shipments` > 20 items) -> DENIED.
8. **Cross-member PII read** (member A reading member B's `/private/contact` email) -> DENIED.
9. **Client-supplied timestamp spoofing** (`createdAt` != `request.time`) -> DENIED.
10. **Immutable ownerId overwrite** during workspace update (`ownerId` changed by non-admin) -> DENIED.
11. **Blanket list scraping** on `/workspaces` or `/invites` by non-member/non-owner -> DENIED.
12. **Orphaned subcollection write** under a non-existent `/workspaces/fake-id/weeks/wk-1` -> DENIED.
