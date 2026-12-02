# Local setup and Render configuration

## Local shop

1. Install Node.js 24.7 or newer, npm and PostgreSQL. Create an empty local database and a role that owns it. Install the app with `npm ci --include=dev --include=optional`.
2. Copy the names from `.env.example` into a private environment. Preserve any existing configuration needed by the old application. Use the same loopback PostgreSQL database for both `DATABASE_URL` and `DIRECT_URL` locally. Local development permits an unencrypted loopback connection. Hosted connections require verified TLS.
3. Generate at least 32 bytes of random key material with a password manager or secret generator. Set `JWT_ACCESS_SECRET` and `APP_ORIGIN=http://127.0.0.1:5181`. Keep development and production keys separate.
4. Run `npm run setup`, then `npm run db:status` and `npm run db:check`. Setup generates the Prisma client, applies pending migrations and initializes accounts and shop defaults. To rehearse a business-data import, use the migration runbook's empty-destination sequence instead.
5. Supply `OWNER_EMAIL` and `OWNER_PASSWORD` to a **one-time process** through a private environment. Use a unique password of at least 12 characters. Run `npm run owner:bootstrap`, then remove those variables. For an imported allowlist, first verify the data and supply the matching `OWNER_ID` UUID. Bootstrap refuses a second configured owner. Startup never creates one.
6. Run `npm start` and open `http://127.0.0.1:5181/admin/login`. A new shop starts with an empty catalogue. Optional `npm run db:seed` creates repeatable demonstration data for a local development database.

## Local verification

Use a separate local PostgreSQL database with a name ending in `_test`. Keep its connection strings, throwaway owner credentials, and JWT key in an ignored private environment file. Set `BNG_TEST_DATABASE=1`, `BNG_TEST_ADMIN_EMAIL` and `BNG_TEST_ADMIN_PASSWORD`. Set both database URLs to this database. Run local setup and bootstrap the matching test owner. Set these variables in the terminal or preload the file for each command. For example, `node --env-file=.data/test.env --import tsx --test --test-concurrency=1 tests/*.integration.test.ts` uses that file for the integration suite.

| Command | What it exercises |
| --- | --- |
| `npm test` | Unit and regression suites, including a two-database migration rehearsal using local embedded PostgreSQL |
| `npm run test:integration` | The database-backed catalogue, transactions, JWT sessions and mock Cloudinary lifecycle |
| `npm run test:storefront` | Local Playwright storefront and owner UI fixtures |
| `npm run test:owner` | Local browser-to-backend login, permissions, POS, catalogue revalidation and guest checkout |
| `npm run lint`, `npm run typecheck`, `npm run build` | Source checks and production bundles |

The database tests require a loopback address and nonproduction mode. Use synthetic records and mock media locally. The storefront fixture and owner suites start separate loopback servers. Configure the installed Playwright browser channels for the machine. Hosted CI runs the build and source checks. Keep all test records, uploads, logs, screenshots and private environment files on the local machine.

## Environment by process

| Process | Variable | Configuration |
| --- | --- | --- |
| Render backend | `DATABASE_URL` | Neon pooled PostgreSQL URL, typically with a `-pooler` host. Use the intended branch, database, and a private runtime role. Verify TLS. |
| Migration/administrative terminal | `DIRECT_URL` | Direct, unpooled endpoint on that same branch and database. Use a schema-owning administrative role. The Render web process only needs the runtime URL. |
| Render backend | `JWT_ACCESS_SECRET`, `APP_ORIGIN` | Random server-only signing secret and exact canonical HTTPS origin, with no path or trailing slash. The refresh token is random and stored as a digest. |
| Render backend and approved media jobs | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Private server settings for the intended environment. The provider's public image delivery URL reaches the browser. |
| Optional backend | `IMAGE_MAX_UPLOAD_BYTES`, `LEGACY_IMAGE_ORIGINS` | Positive upload limit up to 15728640 bytes. Comma-separated exact HTTPS image origins for transition-period CSP. |
| Render | `NODE_ENV`, `NODE_VERSION`, `HOST`, `PORT` | Production mode, current Node 24 LTS patch, bind to `0.0.0.0`, honor Render’s assigned port. |
| Render | `TRUST_PROXY`, `SHUTDOWN_TIMEOUT_MS` | Confirm the actual trusted edge IPs/CIDRs. Shutdown defaults to 30000 ms. |
| Frontend build | `VITE_PUBLIC_SITE_URL`, `VITE_CATALOG_VERIFIED` | Canonical public origin and catalogue publication setting. Other public business/analytics settings are listed in `.env.example`. Frontend requests use the same origin. |
| Import only | `SOURCE_DATABASE_URL` | Read-only connection to the approved legacy shop snapshot. Use the direct destination URL. A provider CA, when required, can be supplied with `NODE_EXTRA_CA_CERTS`. |
| Image transfer only | `LEGACY_STORAGE_ORIGIN` | Exact HTTPS origin for the old public product-image bucket, without a trailing slash. |
| Bootstrap only | `OWNER_EMAIL`, `OWNER_PASSWORD`, `OWNER_ID` | Set for the bootstrap process. The UUID applies to an imported allowlist. |

Use `npm run db:generate` for the Prisma client, `npm run db:migrate` for a reviewed migration, and `npm run db:init` for explicit base shop initialization. The Render blueprint builds with development and optional dependencies installed and starts with `npm run start:production`. Normal startup performs configuration checks. `/health/live` checks the process and `/health/ready` probes the database schema.

### Render runtime database role

After applying the migrations, use the schema-owning role to grant application access to a standalone login. Replace `shopdb` with the dedicated shop database name and set a private password for `bng_runtime` through your database client. Keep `DIRECT_URL` in the administrative environment. Use the `bng_runtime` credentials in Render's pooled `DATABASE_URL`.

```sql
CREATE ROLE bng_runtime LOGIN;
GRANT CONNECT ON DATABASE shopdb TO bng_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO bng_runtime;

GRANT SELECT ON TABLE
  public.accounts, public.cash_events, public.catalog_revision, public.categories,
  public.children, public.customers, public.drawers, public.expenses,
  public.gift_cards, public.journal_lines, public.journals, public.liabilities,
  public.loyalty_entries, public.media_assets, public.media_references,
  public.order_lines, public.orders, public.owner_refresh_tokens,
  public.owner_sessions, public.owners, public.parked_sales, public.payments,
  public.product_colors, public.product_variants, public.products, public.promos,
  public.purchase_lines, public.purchases, public.return_lines, public.returns,
  public.settings, public.shops, public.stock_movements, public.supplier_payments,
  public.suppliers TO bng_runtime;

GRANT INSERT ON TABLE
  public.cash_events, public.categories, public.children, public.customers,
  public.drawers, public.expenses, public.gift_cards, public.journal_lines,
  public.journals, public.liabilities, public.loyalty_entries, public.media_assets,
  public.order_lines, public.orders, public.owner_refresh_tokens,
  public.owner_sessions, public.parked_sales, public.payments, public.product_colors,
  public.product_variants, public.products, public.promos, public.purchase_lines,
  public.purchases, public.return_lines, public.returns, public.settings,
  public.shops, public.stock_movements, public.supplier_payments, public.suppliers
  TO bng_runtime;

GRANT UPDATE ON TABLE
  public.catalog_revision, public.categories, public.customers, public.drawers,
  public.gift_cards, public.liabilities, public.media_assets, public.order_lines,
  public.orders, public.owner_refresh_tokens, public.owner_sessions,
  public.product_colors, public.product_variants, public.products, public.promos,
  public.purchases, public.settings, public.suppliers TO bng_runtime;

GRANT DELETE ON TABLE
  public.categories, public.children, public.media_assets, public.owner_sessions,
  public.parked_sales, public.product_colors, public.settings TO bng_runtime;

GRANT USAGE ON SEQUENCE public.orders_number_seq, public.purchases_number_seq TO bng_runtime;
```

The catalogue trigger uses the `catalog_revision` grant. Order and purchase numbering use the two sequence grants. Run `npm run db:check` with the runtime credentials after setting these grants to verify database access and reachability.

The Neon Free plan can be used. A single Render process uses up to five runtime connections and releases idle connections after 30 seconds. Check the project's current compute, storage, connection, suspension and transfer allowances. Measure wake-up latency at readiness and catalogue endpoints before approving release.
