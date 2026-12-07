# Tasnim — Multi-Store Shoes & Bags Business Management

Monorepo for a Bangladesh women's shoes & bags retailer. Current owner-approved launch channels are Facebook, Website and Offline, with two physical stores; see `docs/business/business-rules.md` for binding policy and historical compatibility notes.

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

Catalog and variants are business-wide; stock is per store+variant with reservations as an availability overlay and distinct custody states. WAC includes business-owned custody. Dispatch is custody transfer; delivery recognizes sale/COGS. Order-level discounts stay separate from line discounts. Returns require physical receipt and inspection before sellable restock. Courier settlements use immutable snapshots and explicit allocations; one order may have multiple Payment IDs. Existing schema/service does not yet satisfy all these approved rules. See the policy review and ordered implementation plan before asserting compliance.

## Conventions

- API prefix `/api/v1`, docs at `/api/docs`, health at `/health`.
- Response envelope: `{ success, data, meta?, requestId? }` / `{ success: false, error: {...} }`.
- Store scope comes from the session (`activeStoreId`) and an optional `x-store-id` consistency header. A client can never
  choose a store it is not assigned to.
- Money is `Prisma.Decimal` in the database, strings in JSON, and never JavaScript floats.
- Archived records are never hard-deleted when they have history.

## Documentation

- [Business overview](docs/business/overview.md)
- [Approved business rules](docs/business/business-rules.md)
- [Open decisions and policy/code review](docs/decisions/OPEN-DECISIONS.md)
- [Accounting requirements](docs/accounting/accounting-requirements.md)
- [Operational implementation plan](docs/implementation-plan-operational.md)
- [Domain specifications](docs/modules/README.md)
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
