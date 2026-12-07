# Contributing

This is a private business system. These rules keep history trustworthy.

## Ground rules

1. **Never rewrite history.** No hard deletes of products, orders, receipts, returns, movements, allocations or audit rows.
   Use archive flags or superseding records.
2. **Never trust the client for scope or money.** Store scope comes from the session; prices, totals and stock are computed
   on the server.
3. **Never mutate stock without a movement row.** All stock writes go through `InventoryLedgerService` (conditional SQL
   update + append-only `InventoryMovement`).
4. **Never edit a confirmed settlement.** Corrections go through the audited correction workflow; raw provider payloads are
   append-only snapshots.
5. **No floats for money.** Use `Prisma.Decimal`, the shared `decimal-string` helpers, or strings at API boundaries.
6. **Do not claim verification you did not perform.** Update `IMPLEMENTATION_STATUS.md` with what actually ran.

## Workflow

```bash
pnpm install
pnpm --filter @tasnim/shared build
pnpm typecheck          # requires network for prisma generate
pnpm test
pnpm lint

# with the API running against a seeded MySQL database:
pnpm smoke       # read-only HTTP checks
pnpm test:e2e    # write-path business flow (use a non-production database)
```

- Work on the current Arena branch; do not create or push other branches.
- Keep commits scoped and descriptive.
- Add/extend unit tests for pure business logic (pricing, allocation, normalisation, transitions).
- If you change `prisma/schema.prisma`, regenerate the migration with
  `cd apps/api && node scripts/offline-prisma.mjs validate && node scripts/offline-prisma.mjs types && node scripts/offline-prisma.mjs sql > prisma/migrations/<timestamp>_<name>/migration.sql`
  (or `prisma migrate dev` when the engine is available).

## API conventions

- Route prefix `/api/v1`; controllers grouped per domain; Swagger tags on every controller.
- DTOs use `class-validator`; every query is paginated with `page`/`pageSize`/`search`/`sortBy`/`sortDir`.
- Permissions are declared with `@RequirePermissions('domain.action')` and must exist in `packages/shared/src/permissions.ts`.
- Every mutation writes an audit entry with before/after values (credentials are stripped by the sanitizer).
- Store-scoped handlers call `StoreContextService.requireActiveStore(auth, headerStoreId)`.

## Frontend conventions (Phase 4)

- Server components fetch through the same API client; mutations go through TanStack Query.
- Forms use React Hook Form + the shared Zod schemas; never duplicate validation rules.
- Hide navigation by permission, but always assume the API enforces it.
- Mobile-first layouts; the product picker is a full-screen e-commerce experience on phones.

## Pull requests

- Describe what changed, what was executed (commands + output), and what remains unverified.
- Include screenshots for UI changes at 390px and 1280px widths.
