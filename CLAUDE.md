# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

CatalogFlow AI is an **internal tool for SPB Textile** — a SellerMitra-like app for catalog management, AI listing generation, image processing, and marketplace publishing across Amazon, Flipkart, Myntra, Meesho, Shopify, and JioMart. It is a single-company, multi-user, role-based app. There is **no subscription, billing, or credits system** — do not add one.

**Stack:** Next.js 15 (App Router) + React 19 + TypeScript (strict) + Tailwind CSS 3 + Prisma 6 + PostgreSQL (Supabase). Auth is a hand-rolled JWT session cookie (`jose`), not NextAuth.

## Commands

```bash
npm run dev              # Next dev server
npm run build            # Runs `prisma generate` THEN `next build`
npm run lint             # next lint (eslint: next/core-web-vitals + next/typescript)
npm run prisma:migrate   # prisma migrate dev — create/apply a migration
npm run prisma:generate  # regenerate Prisma client after schema.prisma edits
npm run prisma:studio    # browse the DB
npm run db:seed          # tsx prisma/seed.ts — seeds admin user, agents, integrations
```

There is **no test runner configured** — do not assume `npm test` exists. Validate changes with `npm run lint` and `npm run build`.

After editing `prisma/schema.prisma`, run `npm run prisma:migrate` (or at minimum `prisma:generate`) before building — `@prisma/client` types must be regenerated or `build`/typecheck will fail.

Seed login: `admin@spbtextile.com` / `CatalogFlow@123`.

Requires `.env` (copy from `.env.example`): `DATABASE_URL` (Supabase Postgres) and `JWT_SECRET` (≥24 chars, enforced at runtime in `lib/jwt.ts`) are mandatory; all provider keys are optional.

## Architecture (the big picture)

### Request flow & auth
- `middleware.ts` gates `/dashboard/:path*` and `/login` by verifying the `catalogflow_session` JWT cookie. Unauthenticated dashboard hits → `/login`; authenticated `/login` hits → `/dashboard`.
- Inside server components/actions, use the helpers in `lib/session.ts`: `getSession()` (nullable), `requireSession()` (redirects if absent), `getCurrentUser()` (loads the User + assigned seller accounts). **All three are wrapped in `React.cache()`** to dedupe per-request DB calls — follow this pattern for any new per-request data fetcher (see `.jules/bolt.md`).
- Roles (`super_admin`, `admin`, `staff`, `viewer`) are checked via `lib/rbac.ts` (`canManageWorkspace`, `canEditCatalog`). Seller-account-scoped access for non-admins is enforced per-action against the `UserSellerAccount` join table (see `assertSellerAccess` in `catalog-actions.ts`).

### Mutations = Server Actions, not REST
The primary write path is **Next.js Server Actions** (`"use server"` files), not API routes:
- `app/dashboard/catalog-actions.ts` — products, images, listings, pushes, bulk jobs (the largest action file).
- `app/dashboard/actions.ts`, `app/dashboard/settings/actions.ts`, `app/dashboard/image-studio/actions.ts` — scoped to their sections.

Established action conventions to mirror:
- Start with an auth/permission guard (`requireSession()`, then a `requireCatalogEditor()`-style check or `assertSellerAccess`).
- Read form fields via `FormData` helpers (`readRequired` / `readOptional`) and validate enums with **zod**.
- After mutating, call `revalidatePath(...)` for the affected route.

API routes under `app/api/**` exist only for things that can't be server actions: auth login/logout (cookie setting), file/export downloads (`exports/marketplace`), OAuth start/callback (`integrations/oauth/...`), and provider connection tests.

### The agent pipeline (core domain logic)
`lib/catalog/` holds all business logic; the dashboard pages and actions are thin wrappers over it.
- `agent-definitions.ts` — `AGENT_BLUEPRINTS` is the **source of truth for the 20 agents** (SPB Manager + 19 specialists). They are data, not classes; `syncAgentDefinitions()` upserts them into the `AgentDefinition` table. To add/change an agent, edit this array. `PIPELINE_MARKETPLACES` lists the 6 target marketplaces.
- `master-agent.ts` — the orchestration engine. `runMasterAgent(productId, ...)` runs the full pipeline: ensure variants → audit images → generate print asset (if category requires) → generate listings (gated on image readiness) → write memory → quality-check → record an `AgentRun`. `processBulkJob` dispatches per `JobType`. Every step records an `AgentRun` via `writeAgentRun()` for an audit trail. There is **no real queue/worker** — bulk jobs process synchronously in-process.
- `sku.ts` — SKU/model-number generation from per-category `skuRules` JSON (prefix + numbering format) plus brand/color/size/pack; `splitSizes` expands a size range into variant rows.
- `image-rules.ts` — the **readiness gate that governs the whole pipeline**: `<3` images = `blocked` (no listing/export/push), `3–6` = `draft` (listing allowed, not marketplace-ready), `≥7` = `ready` (up to 8 images used). `evaluateImageReadiness()` is called throughout `master-agent.ts` to decide what's allowed.
- `listings.ts` — template-based marketplace copy generation (titles/bullets/descriptions/keywords per marketplace). Currently deterministic templates, not an LLM call.

### Simulated external providers — important
All external integrations (Photoroom, Dropbox, marketplace push APIs, image generation) run in **safe simulated mode** until real credentials are present. Marketplace "pushes" record a payload with `response: { mode: "simulated" }` and never transmit. When implementing a real provider, replace the simulated block but **keep the readiness gates and `AgentRun` logging intact**. `lib/integrations/` (`definitions.ts`, `status.ts`) tracks which providers are configured by checking for required env var names — secrets live in env, never in the DB (`IntegrationConnection.secretEnvKeys` stores only key *names*).

### Data model
`prisma/schema.prisma` is the single schema. Key chain: `User`—`UserSellerAccount`—`SellerAccount`; `CategoryProfile` + `SellerAccount` → `Product` → (`ProductVariant`, `ProductImage`, `MarketplaceListing`, `PrintAsset`, `MarketplacePush`). Jobs/agents: `BulkJob`/`BulkJobItem`, `AgentDefinition`/`AgentRun`, `AgentMemory` (reusable brand/category preferences). Heavy use of Postgres enums for statuses — when adding a status value, update both the enum in `schema.prisma` and any zod schema that mirrors it.

## Conventions
- **Import alias:** `@/*` maps to the repo root (e.g. `@/lib/catalog/master-agent`). Use it instead of relative `../../` paths.
- `lib/prisma.ts` exports a singleton `prisma` client — always import that, never `new PrismaClient()`.
- UI: shared primitives in `components/dashboard/ui.tsx`; sidebar/nav in `components/dashboard/`. Tailwind utility classes only (custom colors like `bg-paper` are defined in `tailwind.config.ts`). Keep UI simple — the users are non-technical staff.
- Money fields are Prisma `Decimal` — handle as Decimal/string, not float.

## Project docs
`PROJECT_MASTER.md` (full product spec), `BUILD_PHASES.md` (the 7 implemented phases), and `AGENTS.md` (agent-build rules) are the original planning docs. They describe intended behavior; when spec and code disagree, the code is current — but read them for domain context before large changes.
