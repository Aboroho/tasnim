# Tasnim — Multi-Store Shoes & Bags Business Management

Production-oriented monorepo for a two-store women's shoes & bags retailer in Bangladesh selling through Facebook, a website, phone/WhatsApp and walk-in traffic.

- **API**: NestJS 11 (TypeScript), Prisma 6, MySQL 8, Swagger, session cookie auth, RBAC, store scoping
- **Web**: Next.js 15 App Router, Tailwind CSS, shadcn-style Radix components, TanStack Query, React Hook Form + Zod
- **Shared**: `@tasnim/shared` — enums, permission catalog, SKU rules, money helpers, Zod schemas

> **Implementation status:** see [`IMPLEMENTATION_STATUS.md`](./IMPLEMENTATION_STATUS.md) and [`HANDOFF.md`](./HANDOFF.md).
> Migrations, seed, API build/boot, the read-only smoke suite and a full write-path end-to-end test run in CI against
> MySQL 8.4 (latest green run: `47771489867`). Browser/phone QA, non-admin role walkthrough and live Steadfast calls are
> still unverified — see the status file before making production claims.

---

## Repository layout

```
apps/
  api/            NestJS API (src/modules/*, prisma/schema.prisma, offline-prisma.mjs)
  web/            Next.js application
packages/
  shared/         Shared enums, permissions, SKU/phone/money utilities, Zod schemas
docs/             Business, architecture, database, API, frontend, security, deployment,
                  integration, operations and ADR documentation
prompts/          Project prompt and how it is used
```

## Quick start (local development)

Requirements: Node 22+, pnpm 10.34.9, MySQL 8.

```bash
pnpm install
pnpm --filter @tasnim/shared build
cp apps/api/.env.example apps/api/.env        # fill DATABASE_URL and secrets
pnpm --filter @tasnim/api prisma:generate     # needs network or a working Prisma engine
pnpm --filter @tasnim/api prisma:migrate
pnpm --filter @tasnim/api prisma:seed

pnpm dev:api                                  # http://localhost:4000/api/v1 · docs /api/docs
pnpm dev:web                                  # http://localhost:3000
```

Default seeded admin: `admin@tasnim.local` / value of `SEED_ADMIN_PASSWORD` (fallback `ChangeMe123!`).
The account is created with `mustChangePassword=true`; change it on first login. Never reuse the default in production.

### Useful scripts

| Command | What it does |
| --- | --- |
| `pnpm typecheck` | Builds `@tasnim/shared` then type-checks every package |
| `pnpm test` | API Jest unit tests (money, SKUs, phones, courier/return mapping) |
| `pnpm smoke` | Read-only HTTP checks against a running API |
| `pnpm test:e2e` | Full write-path business flow against a seeded database (mutates only uniquely named records) |
| `pnpm build` | Builds shared, API and web |
| `pnpm db:deploy` | Applies committed migrations in production |
| `pnpm db:seed` | Idempotent reference-data seed |

## Data model in one paragraph

Catalog (categories, brands, reusable attributes/values, products, auto-generated variants with `BASE-SKU-COLOR-SIZE`
SKUs) is business-wide. Stock lives per **store + variant** with separate physical, reserved, in-transit, with-courier,
awaiting-inspection and damaged columns. Weighted average cost is business-wide. Orders snapshot product names, SKUs and
prices and track item-level delivery outcomes. Returns require physical receipt before inspection and restock. Courier
settlements are fetched from the provider by Payment ID, stored with immutable raw snapshots, matched to orders by
invoice/consignment, confirmed once, and corrected only through an audited correction workflow. Every stock and settlement
change is an append-only record.

## Conventions

- API prefix `/api/v1`, docs at `/api/docs`, health at `/health`.
- Response envelope: `{ success, data, meta?, requestId? }` / `{ success: false, error: {...} }`.
- Store scope comes from the session (`activeStoreId`) and an optional `x-store-id` consistency header. A client can never
  choose a store it is not assigned to.
- Money is `Prisma.Decimal` in the database, strings in JSON, and never JavaScript floats.
- Archived records are never hard-deleted when they have history.

## Documentation

- [Business overview](docs/business/overview.md)
- [Architecture](docs/architecture/overview.md)
- [Database](docs/database/schema.md)
- [API reference](docs/api/README.md)
- [Frontend](docs/frontend/ui.md)
- [Security](docs/security/security.md)
- [Deployment on Hostinger](docs/deployment/hostinger.md)
- [Steadfast integration](docs/integrations/steadfast.md)
- [Operations runbook](docs/operations/runbook.md)
- [Architecture decision records](docs/adr/0001-monorepo-and-stack.md)

## Licence

Proprietary — built for the business owner. No public licence is granted.
