# Shop database and media migration

The [architecture audit](migration-audit.md) records the original dependencies and schema. [Setup and configuration](../SETUP.md) lists the variables and commands. All migration examples below are operator steps. Production writes, environment changes and deployment each require the owner's approval.

## Runtime

```mermaid
flowchart LR
  Browser[Storefront and owner browser] -->|Same-origin loaders and actions| Render[Render · Express and React Router]
  Browser -->|Visible tab checks catalogue revision| Render
  Render -->|One pooled Prisma client| Neon[(Neon PostgreSQL)]
  Render -->|Login, renewal and authorization| Auth[Backend JWT authentication]
  Auth -->|Owner and hashed refresh sessions| Neon
  Render -->|Signed product image upload| Cloud[Cloudinary]
  Browser -->|Responsive image delivery| Cloud
```

Commerce remains server-authoritative. The public projection selects published, unarchived, website-visible products and active variants. Integer-cent discounts, guest checkout, stock holds, POS, ledger and historical order lines retain their existing contracts. Product removal uses the established archive/unpublish flow and retains sales history. A database trigger advances a revision in the same transaction as product, variant, color, category and settings changes. A visible storefront tab checks `GET /api/catalog/revision` every 30 seconds and on return to visibility or connectivity. Matching ETags return 304. A changed revision reloads the storefront's existing Router loaders, including menu and category data. Checks stop on unmount. A failed poll shows a stock-update notice and retries.

The auth API has `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout` and `GET /api/auth/me`. A browser starts with `me`, which returns a CSRF token even with an anonymous 401. Send it in `X-CSRF-Token` or the form, together with the same-origin cookies. Login rotates the CSRF token. The backend checks passwords with Argon2id, signs ten-minute access JWTs and validates their algorithm, issuer, audience, expiry, role, owner and active session. Refresh secrets are opaque, randomly generated, hashed in PostgreSQL and rotated on use. Reuse revokes the session family. Logout revokes the session and clears the cookies. Sessions expire after seven days. Production cookies are host-only, HttpOnly, Secure and SameSite=Lax. Public registration is unavailable. Customers check out as guests.

## Backup and inventory

1. Inventory the source branch, schema version, public tables, owner UUID, order-number sequences, category/product counts, stock and photo references. Retain the original seven SQL files in `supabase/migrations` for comparison. The three active migrations under `prisma/migrations` cover commerce, owner sessions and media.
2. Use a restricted PostgreSQL service definition and password file. Capture a consistent custom-format backup locally, for example `pg_dump --dbname=service=bng_source --format=custom --no-owner --file=shop-backup.dump`. Run `pg_restore --list shop-backup.dump`, calculate its SHA-256, encrypt it and restrict access. Preserve provider-supported Auth recovery separately. The application importer reads only the approved application tables.
3. Export original storage **bytes** and paths, including variant photos and campaign references. Record a checksum manifest. Retain original objects until the owner has independently accepted the replacement.
4. Restore the backup into an empty isolated local PostgreSQL environment with the source's required extensions, roles and provider schema dependencies. Verify row counts, images and ledger balances there. Logical dumps of application tables alone can still refer to legacy auth/storage objects. Keep this restore separate from the Neon target.

## Data transfer

Use a fresh destination for each rehearsal, with a read-only source snapshot. Test fixtures, demo data and all test transfers stay on this machine. Select only approved business data for the eventual hosted destination. Keep the release destination offline from application traffic until reconciliation completes.

1. In the administrative terminal, point `DIRECT_URL` at the empty destination and run `npm run db:migrate` twice, followed by `npm run db:status`. Prisma tracks the applied SQL. A new destination has schema and a revision row. **Import before shop initialization, demo seeding, owner activation or image replacement.**
2. Set `SOURCE_DATABASE_URL` to the source snapshot. Run `npm run db:import -- --dry-run`. This performs the import and checks in a destination transaction and rolls it back. It takes locks and needs administrative rights even in dry-run mode.
3. Review counts and errors for every table. Unknown source tables, divergence, destination-only rows, inconsistent stock or incompatible schema require investigation. Repair the source snapshot or choose a different destination before retrying. The utility does not truncate or replace existing business rows.
4. After approval for the destination, run `npm run db:import -- --apply`, then `npm run db:import -- --verify`. Save both reports privately. Verification compares table and key coverage, source columns per row, generated amounts, inventory totals, image counts, foreign-key definitions and references, and next order/purchase numbers. Retries accept identical rows. Timestamps, money, JSON and sequence values stay in PostgreSQL precision. The source transaction is read-only.
5. Confirm key store records, prices, historical transactions and consent fields against the backup. Record the source high-water mark and verified snapshot time. Run `npm run db:init` for required accounts/defaults after reconciliation. Activate the single imported UUID with a new owner password. Verification against the unmodified snapshot precedes these intentional changes.
6. For final cutover, obtain approval for a source write freeze and capture a final consistent backup. Repeat into a fresh destination if the source changed since rehearsal. This importer intentionally rejects changed rows on an earlier destination. It is a snapshot importer, not a change-data-capture service.

## Image transfer and cleanup

New images go through the existing owner forms and protected media endpoint. Sharp validates and decodes JPEG, PNG, GIF or WebP, strips metadata and writes WebP. The backend assigns the public ID, signs the Cloudinary request, verifies the response and stores the secure URL, format and dimensions. The reference view links covers, color gallery positions and campaign images to their existing records. A product save accepts previously retained references or a successful upload from this backend. Replacements queue unreferenced managed assets for deletion. Abandoned reservations also remain identifiable after a timeout or crash.

1. Before moving media, keep legacy source images readable and set `LEGACY_IMAGE_ORIGINS` for their exact delivery origins. Provide the transfer process with `DIRECT_URL`, Cloudinary credentials and `LEGACY_STORAGE_ORIGIN`.
2. Run `npm run media:migrate -- --dry-run` and review distinct sources, reference counts and mismatches. This utility transfers public objects in the `product-images` bucket. It reports unsupported legacy references and their affected slots. Resolve those before release. Original bundled and static images keep their local paths.
3. On an approved business-data destination, run `npm run media:migrate -- --apply`. It retains the source URL on the media record, checks the new delivery URL and content type, then atomically verifies and switches every old reference, including display order. Failures leave existing references available and produce a nonzero exit. Rerun the dry-run to count remaining legacy references. Compare images visually and retain the source-to-public-ID mapping and summary.
4. Review `npm run media:cleanup -- --dry-run`. Approved `--apply` rechecks references before deleting tracked, unreferenced Cloudinary assets. It covers queued replacements and abandoned uploads older than 24 hours. Re-run failed cleanups. This utility never deletes source bucket objects.

## Local verification

| Check | Result |
| --- | --- |
| Unit and regression (`npm test`) | 169 passed, 0 failed, 0 skipped. The two-database rehearsal ran the legacy schema and reconciled all 33 application tables, including precision, sequence continuity, inventory, image references, retries and rollback. |
| Database and service integration (`npm run test:integration`) | 25 passed, 0 failed, 0 skipped against isolated PostgreSQL with mocked Cloudinary. |
| Storefront Playwright | 39 passed across the full suite and a rerun of the five corrected cases. |
| Owner Playwright | 6 passed, 0 failed, 0 skipped. Covers session recovery, authorization, owner navigation and product edits, catalogue polling, POS and guest checkout. |
| Prisma migration and startup checks | All three migrations applied to a fresh local database. The second run found no pending migrations. Status, shop initialization, owner bootstrap and database readiness passed. The local HTTP `/health/live` and `/health/ready` returned 200. |
| ESLint, TypeScript and production build | Passed. The client and SSR bundles were generated. Vite reported an admin chunk of 596 kB before gzip. |

The Windows workspace sandbox blocked Vite's default config loader and development dependency optimizer. Verification used an ignored local harness with Vite's native config loader and separately managed loopback servers. The Render blueprint uses the normal build and start commands. Hosted Neon, live Cloudinary, the Render build environment and the production shop contents remain to be verified during the approved release workflow.

## Release and rollback checklist

- [x] Repository contains the Prisma migration history, backend JWT sessions, Cloudinary integration, revision polling, local test suites and a Render blueprint.
- [x] Build the production bundles and complete the database, integration and local browser suites.
- [ ] Provision the Neon Free database and runtime role. Limit the runtime role to the required application relations and sequences. Reserve schema ownership, migrations and owner bootstrap for the administrative role. Keep credentials off the frontend.
- [ ] Create the business Cloudinary environment. Verify delivery and upload configuration with owner-approved business media. Keep test pictures and records local.
- [ ] Verify a restorable backup, perform and reconcile the approved shop import, activate the owner, and verify every migrated image reference. Confirm legacy and new dashboards refer to the intended shop.
- [ ] Approve the final write freeze, private Render settings and deployment. Verify HTTPS login/renewal/logout, visibility, CDN delivery, proxy headers and readiness. Keep the prior application, source database, image bytes and settings available during acceptance.
- [ ] Plan rollback around writes. Before enabling writes on Neon, routing can return to the frozen source. After accepting orders on Neon, stop writes and reconcile those transactions before any switch back. Restoring a prior deployment alone can lose orders.

Retire `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, any historical `SUPABASE_DB_URL`, `BNG_LOCAL_SUPABASE`, `BNG_TEST_SUPABASE`, `BNG_ADMIN_EMAIL` and `BNG_LOCAL_ADMIN_PASSWORD` from the new service. Retain the old deployment's private rollback settings until the owner accepts cutover.
