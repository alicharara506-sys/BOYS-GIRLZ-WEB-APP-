# Boys & Girlz

Developer handoff · 26 November 2026  
**Edits by Zeina Mouslmany**

Boys & Girlz is a bilingual English/Arabic storefront and single-owner retail system. React Router 7 renders the shop and handles same-origin actions on Express 5. Prisma 7 connects catalogue, inventory, POS, guest checkout, orders and finance to PostgreSQL. The Render service uses a pooled Neon connection, backend JWT sessions and signed Cloudinary uploads.

## Run locally

Use Node.js 24.7 or newer and a local PostgreSQL database. Set the two database URLs and authentication settings in a private environment file. Local setup applies migrations and initializes the shop. Owner bootstrap is an explicit, one-time command. See [setup instructions](SETUP.md).

```sh
npm ci --include=dev --include=optional
npm run setup
npm run owner:bootstrap
npm start
```

Open the [storefront](http://127.0.0.1:5181/) or [owner administration](http://127.0.0.1:5181/admin).

## Find the code

| Location | Responsibility |
| --- | --- |
| `src/routes.ts`, `src/routes/` | Public and owner routes, server loaders and form actions |
| `src/pages/`, `src/components/`, `src/state/`, `src/i18n/` | Storefront, bag, wishlist, language and RTL presentation |
| `src/admin/commerce/` | POS, camera reader, inventory labels, product editor, orders and reporting |
| `src/domain/`, `src/server/commerce/` | Pricing, delivery, variant identifiers, sale transactions, stock and ledger |
| `src/server/admin-auth.server.ts`, `src/server/admin-media.server.ts` | Owner sessions, form protection and image uploads |
| `prisma/schema.prisma`, `prisma/migrations/` | Data model and ordered PostgreSQL schema and policy changes |
| `scripts/`, `.github/workflows/verify.yml` | Setup, server lifecycle, build and CI |

## Verification and release

Run `npm test`, `npm run lint` and `npm run build`. Run database and browser tests on this machine with a dedicated loopback database, local credentials and mocked media. Hosted CI performs source checks and builds. The build generates Prisma and Router types, typechecks the source, and creates client and server bundles.

The [migration audit](docs/migration-audit.md) maps the old system. The [migration runbook, verification results and approval checklist](docs/backend-migration.md) cover backup, import, reconciliation, image transfer and release. The [operations guide](docs/operations.md) covers checkout, proxy configuration, health and shutdown.

## Retail behavior to preserve

- Money is stored in integer USD cents. Online checkout and owner-created online orders require server-priced confirmation. If the total changes, the buyer or owner reviews it again.
- Online orders reserve eligible stock. The owner reviews pending orders daily and cancels abandoned orders to release inventory. In-store POS can sell a known variant at zero or negative stock. Whish payments need owner verification.
- Each new size and color combination receives a stable `BG` code. Product edits preserve existing identifiers. Labels encode the stored barcode in Code 128 and show the discounted in-store price. Camera and keyboard scans use the same variant lookup.
- Product photos belong to their selected color. A square transparent PNG up to 1600 × 1600 with the full item centered works across phone and desktop. The upload pipeline converts it to WebP. Storefront WhatsApp links open a prefilled message for the customer to send.
