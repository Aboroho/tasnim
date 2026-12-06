# ADR 0004 — Database sessions, CSRF double-submit, server-side store scope

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Multiple staff roles (admin, manager, sales, inventory, courier) work across two stores on phones and desktops. The system
must not rely on client-side store filters, and must work on shared hosting without Redis.

## Decision

- Authentication uses database-backed sessions referenced by an HttpOnly cookie; only the token hash is stored.
- State-changing requests require a CSRF header matching a readable cookie (double-submit); login/logout and future
  provider webhooks are the only exceptions.
- The session carries `activeStoreId`, assigned stores, roles and the flattened permission set.
- Store-scoped services call `StoreContextService.requireActiveStore(auth, headerStoreId)`; the header is only a
  stale-context check. Cross-store access requires the `businessWide` capability.
- Permissions are checked by a global guard using `@RequirePermissions`. UI hiding is cosmetic.
- Switching stores is an explicit endpoint that updates the session and forces the client to refetch.

## Consequences

- Logout, lockout and password change revoke access immediately, without Redis.
- The client cannot widen scope with parameters.
- Shared-hosting deployment stays simple; horizontal scaling would require sticky sessions or a shared session store.
- Multi-tab users must refresh after switching stores; the `x-store-id` mismatch error surfaces this clearly.
