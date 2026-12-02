# Backend migration audit · 30 November 2026

The checkout was clean on `website-cleanup`. The source for this audit was the tracked application, Prisma schema, seven historical SQL migrations, scripts, tests and Render blueprint. Live production contents and provider settings were outside the inspection.

| Before | Feature and risk | Replacement |
| --- | --- | --- |
| `scripts/supabase-connection.mjs`, `prisma.config.ts`, `src/server/commerce/db.server.ts` | Prisma 7 with the pg adapter already implements commerce transactions. The connection validator binds the DB to a specific provider and certificate. | Keep the shared Prisma client. Bound its pool, verify TLS, and use the direct endpoint for explicit migrations. |
| `supabase/migrations/`, `scripts/setup-*.mjs`, `prisma/seed.ts` | Schema, business checks, computed dollar amounts, aggregate stock, allowlist and timestamp triggers are mixed with grants to API roles, bucket policies and logical publication. Setup also initializes business data. | Portable migration history, separate initialization and optional local demo seed. Keep original SQL for export reconciliation. |
| `src/server/admin-auth.server.ts`, `src/routes/admin*` | Password login via the SSR SDK, a single UUID linked to hosted auth, owner guards, CSRF forms, export and upload authorization. Customer records support guest ordering and POS. | Backend password verification, short access JWT, revocable rotating session, same owner guards and guest checkout. |
| `src/server/admin-media.server.ts`, `src/routes/admin-media.tsx`, product editors and commerce operations | One cover URL plus ordered per-color JSON photos. Uploads were decoded with Sharp, then stored in a public bucket. URL-only references make safe replacement and cleanup difficult. | Keep cover/gallery shapes and stock identity. Verify signed server uploads, store asset metadata and validate attachment inside the save transaction. |
| `src/server/commerce/queries.server.ts`, `src/root.tsx`, `src/components/CatalogRealtime.tsx` | PostgREST queried public columns and active variants. Root hydration exposed a publishable key to subscribe to a revision table. Product details, SEO and category pages indirectly used this path. | Explicit Prisma public projection and publication filters. Browser polls a same-origin revision resource and React Router reloads changed snapshots. |
| `scripts/server.mjs`, `render.yaml`, `.env.example`, CI and test tooling | Startup required provider Auth settings. Readiness only checked connectivity. Tests included provider-specific policies and a Docker CLI stack, with some test dependencies missing from the manifest. | Validate backend configuration, probe the application schema, use isolated PostgreSQL and exercise guards through application endpoints. |

## Data to preserve

The Prisma schema describes products, product colors, size/color variants, shops, categories, stock movements, suppliers, purchases and lines, supplier payments, customers and children, orders and lines, payments, returns and lines, drawers, cash events, parked sales, expenses, accounts, journals and lines, liabilities, gift cards, loyalty entries, promos, campaigns and recipients, settings and the owner allowlist. SQL also maintains a catalogue revision. Prices are integer cents. POS stock can be negative. Optional products on quick-sale lines, discounts, generated totals, order numbers, unique codes, cost history, campaign media and historical financial references must survive import.

## Sequence

1. Rebuild the application-owned database schema and validate its constraints in isolation.
2. Replace the auth and media providers at their existing server boundaries. Move public reads to the same Prisma client and replace browser subscriptions.
3. Exercise public and protected flows, setup, import retries, builds and integration tests. Reconcile the backup with a separate destination before transferring image references.
4. Have the owner review staging, production backup/restore, credentials, verification and rollback before an approved write freeze and cutover.
