# ADR 0001 — Monorepo with NestJS, Prisma/MySQL and Next.js

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

A two-store retailer needs a single system covering catalog, stock, purchasing, orders, returns, courier reconciliation and
reporting, deployable on shared Node hosting without Docker, Redis or background workers. The owner wants one codebase and
one deployment pipeline.

## Decision

Use a pnpm monorepo with:

- `apps/api`: NestJS 11 + Prisma 6 + MySQL 8, Swagger, session cookie auth.
- `apps/web`: Next.js 15 App Router + Tailwind + shadcn-style Radix components.
- `packages/shared`: enums, permissions, SKU/phone/money rules and Zod schemas shared by both apps.

MySQL was chosen over PostgreSQL because the target hosting provides MySQL 8 and the team is familiar with it.

## Consequences

- One lockfile, shared types, consistent validation between API and forms.
- No cross-service network calls; simple deployment.
- In-memory throttling and local uploads are acceptable for a single process; horizontal scaling would need changes.
- Prisma's offline tooling is limited; schema changes in constrained environments use the repository's wasm-based script.
