# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

CatalogFlow AI is an **internal tool for SPB Textile** — a SellerMitra-like catalog
manager that takes garment product data through an AI pipeline to marketplace-ready
listings, processed images, and (simulated) marketplace pushes. It is internal-only:
no subscription, no credits, multi-user with role-based access. The marketplaces it
targets are Amazon, Flipkart, Myntra, Meesho, Shopify, and JioMart.

**Important: external providers run in simulated mode.** Image processing, Dropbox
uploads, AI listing copy, and all marketplace pushes write *records and placeholder
payloads* to the database rather than calling real APIs. This is deliberate — it
prevents accidental marketplace transmission during internal testing. When asked to
"integrate" or "connect" a provider, the work is replacing the simulated layer in
`lib/catalog/` and `lib/integrations/` with real API calls, not building from scratch.

## Commands

```bash
npm run dev              # Next.js dev server
npm run build            # prisma generate && next build (build ALWAYS regenerates the Prisma client)
npm run lint             # next lint (eslint: next/core-web-vitals + next/typescript)
npm run prisma:migrate   # prisma migrate dev — create/apply a migration after schema.prisma changes
npm run prisma:generate  # regenerate Prisma client only
npm run prisma:studio    # Prisma Studio DB browser
npm run db:seed          # tsx prisma/seed.ts — seeds users, seller accounts, categories, agents, integrations
```

There is **no test runner** in this project. "Run build and fix all errors" (see
`AGENTS.md`) is the verification loop — `npm run build` is the gate, since it runs
`prisma generate` and the full TypeScript/Next type-check.

Seed login: `admin@spbtextile.com` / `CatalogFlow@123` (a `staff` user
`catalog@spbtextile.com` is also seeded).

## Architecture

Next.js 15 App Router + React 19 + TypeScript (strict) + Tailwind CSS, with Prisma
over PostgreSQL (Supabase). Path alias `@/*` maps to the repo root. `jose` for JWT,
`bcryptjs` for password hashing, `zod` for input validation.

### Request flow & auth

- `middleware.ts` guards `/dashboard/*` and `/login` by reading the
  `catalogflow_session` HTTP-only cookie and verifying the JWT. Unauthenticated
  dashboard requests redirect to `/login`; authenticated `/login` requests redirect
  to `/dashboard`.
- `lib/jwt.ts` owns the session token shape (`SessionPayload`: userId, email, name,
  role), 7-day expiry, and `JWT_SECRET` (must be ≥24 chars or it throws).
- `lib/session.ts` exposes `getSession` / `requireSession` / `getCurrentUser`, **all
  wrapped in `React.cache()`** so they dedupe within a single server request (layout
  + page + nested components share one DB hit). Keep new per-request data fetchers
  cached the same way — see `.jules/bolt.md`.
- `lib/prisma.ts` is the singleton client (stashed on `globalThis` in non-production
  to survive HMR). Always import `prisma` from here; never `new PrismaClient()`.

### Mutations: Server Actions, not API routes

Almost all writes go through `"use server"` actions, not REST endpoints. The three
action files are the main entry points for behavior:

- `app/dashboard/actions.ts` — workspace admin (users, seller accounts, assignments,
  category profiles).
- `app/dashboard/catalog-actions.ts` — products, images, listings, prints, bulk jobs,
  agent runs, memory. This is the busiest file.
- `app/dashboard/settings/actions.ts` — integration connection settings.
- `app/dashboard/image-studio/actions.ts` — the prompt-to-product image studio flow.

Every action follows the same contract, and new actions must too:
1. Call a `requireSession`-based guard first (`requireManager`, `requireCatalogEditor`,
   `requireSettingsManager`) that checks role via `lib/rbac.ts`.
2. Parse `FormData` with the `readRequired`/`readOptional` helpers and validate with a
   `zod` schema (enums like `marketplaceSchema`, `imageRoleSchema` are redefined per file).
3. For staff (non-admin) catalog edits, additionally call `assertSellerAccess` to
   confirm the user has a non-`viewer` assignment to that seller account.
4. Mutate via `prisma`, then `revalidatePath(...)` for every affected dashboard route.

The only API routes (`app/api/*`) are: JWT login/logout, the marketplace Excel export
download, OAuth start/callback per provider, and provider connection-test endpoints.
Prefer a Server Action over a new API route unless you specifically need an HTTP
endpoint (download, OAuth redirect, external webhook).

### Authorization model (two layers)

- **Role** (`UserRole`: super_admin, admin, staff, viewer) — coarse capability gates
  in `lib/rbac.ts`: `canManageWorkspace` (admin+), `canEditCatalog` (staff+).
- **Seller-account assignment** (`UserSellerAccount` with a `PermissionLevel`) — staff
  only get to a seller account's data if assigned with a level above `viewer`. Admins
  bypass this via `canManageWorkspace`. Any new catalog mutation scoped to a seller
  account must enforce this with `assertSellerAccess`.

### The agent pipeline (the core domain logic)

`lib/catalog/` is the brain. There are no real LLM/agent processes — "agents" are a
**registry of metadata rows plus synchronous TypeScript functions** that record
`AgentRun` history as they run.

- `agent-definitions.ts` — `AGENT_BLUEPRINTS`, the 20-agent registry (1 master
  `spb_manager` + 19 specialists) and `PIPELINE_MARKETPLACES`. `syncAgentDefinitions()`
  upserts these into the DB; it is called lazily before agent runs and on product create.
- `master-agent.ts` — the orchestrator. `runMasterAgent()` chains the pipeline:
  ensure variants → audit images → generate print asset (if category requires print) →
  generate listings (only if image readiness allows) → save category memory → write a
  quality-check run → write the manager run → update product status. Every step calls
  `writeAgentRun(...)` to persist an `AgentRun`. `processBulkJob()` runs the same
  primitives item-by-item over a `BulkJob` synchronously (no real queue/worker yet,
  despite the Upstash config).
- `image-rules.ts` — **enforced business rule, read this before touching images:**
  `<3` images = blocked (no listing/export/push), `3–6` = draft listing only (not
  marketplace-ready), `7+` = marketplace-ready, hard cap of `8` images. Listing/push
  functions call `evaluateImageReadiness()` and throw when it's not satisfied.
- `sku.ts` — SKU/model-number generation from category `skuRules` JSON
  (`PREFIX-BRAND-COLOR-SIZE-P{pack}-{seq}`), size-range expansion, variant SKUs.
- `listings.ts` — `generateListingCopy(product, marketplace)` builds per-marketplace
  titles/bullets/descriptions deterministically from product attributes (the simulated
  stand-in for the AI Listing Agent).
- `design-studio.ts` — the prompt-to-product Image Studio: 7 marketplace poses,
  print-placement QA, then runs the standard pipeline primitives.

### Integrations layer

`lib/integrations/definitions.ts` is the source of truth: `INTEGRATION_BLUEPRINTS`
declares each provider's display metadata, OAuth/API config, and — critically — the
list of `secretEnvKeys` it needs. **Secrets are never stored in the DB**; only the env
*key names* and public config are. `lib/integrations/status.ts` computes connection
status by checking whether those env vars are present at runtime. The Settings page
and the "Test environment" feature rely on this. When adding a provider, add a
blueprint entry, extend the `IntegrationProvider` enum in `schema.prisma`, add the env
keys to `.env.example`, and migrate.

### Data model

`prisma/schema.prisma` (~30 models/enums) is the spec. Key chains: `User` ↔
`UserSellerAccount` ↔ `SellerAccount`; `CategoryProfile` → `Product` → (`ProductVariant`,
`ProductImage`, `MarketplaceListing`, `PrintAsset`, `MarketplacePush`); `AgentDefinition`
→ `AgentRun`; plus `BulkJob`/`BulkJobItem`, `AgentMemory`, `IntegrationConnection`.
Status enums (`ProductStatus`, `ListingStatus`, `ImageReadinessStatus`, etc.) drive UI
and pipeline gating — prefer extending an existing enum to adding free-text status.

### UI

Server components by default. Pages live under `app/dashboard/<feature>/page.tsx` and
fetch their own data via cached session helpers + `prisma`. Shared primitives are in
`components/dashboard/ui.tsx` (`StatCard`, `SectionHeader`, `Field`, `DataPanel`,
`EmptyState`, `StatusBadge`, and the `inputClass`/`buttonClass`/etc. Tailwind class
constants). The custom palette (`ink`, `moss`, `paper`, `line`, `muted`, `amber`,
`berry`) is defined in `tailwind.config.ts` — use these tokens, not raw hex/grays.

## Conventions

- Forms post directly to Server Actions; reuse the `readRequired`/`readOptional` +
  `zod` validation pattern already present in each actions file rather than inventing
  a new parsing style.
- After any mutation, `revalidatePath` every dashboard route whose data changed.
- Keep provider behavior in simulated mode unless the task is explicitly to wire a
  real API; preserve the "record/placeholder" responses (look for `mode: "simulated"`
  and "Configure real credentials..." messages) and the readiness/permission gates.
- The project is built in phases (`BUILD_PHASES.md`); all 7 phases are implemented.
  `AGENTS.md` is the standing instruction set for coding agents: build incrementally,
  run the build and fix all errors, keep the UI simple for non-technical staff.

## Reference docs in repo

- `README.md` — setup, implemented features, production-cutover checklist.
- `PROJECT_MASTER.md` — full product/domain spec (data model, agents, marketplaces).
- `BUILD_PHASES.md` — phase breakdown (all marked implemented).
- `AGENTS.md` — coding-agent operating rules.
- `.jules/bolt.md` — accumulated learnings (currently: always `React.cache()` per-request fetchers).
