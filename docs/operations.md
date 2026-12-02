# Operating Boys & Girlz

## Deployment boundary

Use Node.js 24.7 or newer, install development and optional packages for the build, then run `npm run build` and `npm run start:production`. Schema migrations use the direct database URL in a separate administrative session. [Setup and Render configuration](../SETUP.md)

The server defaults to `HOST=127.0.0.1` and `PORT=5181`. Configure the platform's required
bind address explicitly. The proxy must be the only publicly reachable path to the application.

## HTTPS proxy and request security

Set `TRUST_PROXY` to the actual proxy IP addresses or CIDRs supplied by the hosting provider.
Blank means no proxy trust. Do not use `true`, a hop count, or an unrestricted network range.
The trusted proxy must **replace** `X-Forwarded-Proto` and `X-Forwarded-Host`, and maintain
a trustworthy visitor `X-Forwarded-For` chain. Ambiguous protocol/host lists are rejected.
Untrusted sockets have forwarding headers removed. The server overwrites its internal visitor
address and request-ID headers before route code sees them.

Verify through the hosted HTTPS endpoint that an admin login GET sets a Secure, HttpOnly,
SameSite cookie, that matching-token same-origin admin POSTs succeed, and that foreign-origin
POSTs fail with 403. Repeat same-origin/foreign-origin checkout tests using disposable orders in
a test project. Direct requests with forged forwarding headers must not acquire a trusted origin.
Verify the final raw admin response has exactly one `X-Frame-Options: DENY`.
Public responses retain `SAMEORIGIN`.

CSP is report-only during observation: scripts, fonts and requests have narrow sources, and inline
Router scripts are intentionally reported pending tested nonce enforcement. Cloudinary delivery and configured legacy photo origins are allowed. Inline styles support React and GSAP.

## Request limits and abuse protection

Checkout JSON has a 64 KiB streamed limit. Login/logout forms have a 16 KiB limit; other normal
admin forms have a 1 MiB limit. Multipart uploads retain the 16 MiB request and 15 MiB image
limits. Missing or false Content-Length cannot bypass stream limits. Oversize requests return
413. Request headers time out after 10 seconds and incomplete HTTP requests after 30 seconds.

Login permits five failures/in-flight attempts per email and twenty per visitor address for
15 minutes. Successful login clears that email's failures. Live entries are never discarded to
admit new keys. Public checkout permits sixty requests per visitor address per 15 minutes,
including quotations; a blocked request returns 429 and Retry-After. These are bounded,
concurrency-safe **process-local** controls.

Run one application instance with these controls. Restart clears them, so configure durable
edge/WAF login and checkout limits for public exposure. Shared enforcement is required before
multiple replicas; use the hosting platform's existing capability or a reviewed database limiter
rather than introducing an unneeded cache service. Verify legitimate shared-network customers
and owner login before tightening limits.

## Pending orders and reserved inventory

Online pending orders reserve stock immediately. Only the authenticated owner changes status
or cancels through administration. Cancellation releases inventory once, including zero-value
orders; repeated cancellation has no extra effects. A legitimate lost-response retry returns the
original order even when its product later becomes unavailable.

The owner chose manual cancellation and daily review on 18 November 2026 (Asia/Beirut).
There is no automatic expiry duration: inventory remains reserved until owner action. Each day,
review pending COD/Whish orders, contact customers through the owner's normal workflow, and
cancel abandoned orders in administration. An automatic expiry would require a new business
decision and tested implementation. Whish orders remain subject to owner verification;
there is no live card-payment integration or automatic payment-provider confirmation.

## Checkout quotation and recovery

The customer first requests `intent: quote` from `/checkout` with delivery details, selections
and a UUID request key. The server reads current products, promotions and delivery settings in
a Serializable transaction without reserving stock or consuming a promotion. The quote contains
integer-cent line amounts, discounts, delivery, total, a signed confirmation token and an opaque
recovery proof. Placement sends `intent: place-order` with the same payload and token. Changes
to the reviewed amounts return HTTP 409 with the updated quote and require another confirmation.
Goods after discounts determine free-delivery eligibility. Checkout rejects a promotion that would increase the payable total. For example, a $6 discount on $99 of goods plus $5 delivery produces a $98 quote.

The browser stores only the UUID and opaque proof in session storage. On refresh, even with an
empty or stale bag, `intent: recover` looks up the already committed order using those values.
The durable server fingerprint binds every request-key retry to its original normalized payload.
Recovery returns only the order number, confirmed total and payment method; it does not reserve
stock, consume credit/promotions, or create another customer/order. Successful recovery clears
both session values. Session storage is tab-scoped: losing those values requires the owner's
normal order lookup. Older orders without a fingerprint cannot use this new recovery protocol.

Quote signing uses a process-local random key. Restart requires another quote review for an
unplaced order; committed-order recovery survives restart. Run one instance. Before adding
replicas, provide a reviewed shared signing key/rotation strategy and shared abuse enforcement.
Exchanges bind their replacement-sale key to the durable return ID, so a lost response cannot
create another replacement sale by supplying a new client sale key.

## Logging, readiness and shutdown

The server emits JSON logs with generated request ID, method, path, response status and duration.
Query strings, request bodies, passwords, cookies and authentication/payment secrets are omitted.
Unexpected Express errors expose a safe message and request ID. Forward these logs to the
hosting platform's existing log retention/alerting service and alert on 5xx, repeated 429, readiness
failure and forced shutdown. Route-specific expected validation remains visible to the owner.

`/health/live` confirms the process responds. `/health/ready` probes the catalogue revision and required media/session relations. It responds with 503 on failure or after a two-second deadline. Concurrent probes share the in-flight database check. Cloudinary delivery, cookies and backup restoration require independent verification.

SIGINT/SIGTERM stops accepting work, refuses new keep-alive requests and waits for active
HTTP requests. `SHUTDOWN_TIMEOUT_MS` defaults to 30000 and covers HTTP draining plus resource
cleanup. On timeout remaining connections are closed, cleanup starts, and shutdown exits
nonzero even if cleanup hangs. Vite and the existing Prisma pool close after draining.
Set the platform's termination grace period longer than this drain period plus pool cleanup.
Exercise an interrupted checkout in a test deployment and retry with its unchanged request key.

## Local testing and recovery

Integration and browser tests use local fixtures. All persisted test records belong in a dedicated loopback database. The [setup guide](../SETUP.md) lists the commands. Keep backups and test output in private locations outside source control.

## Supported query limits

The owner dashboard paginates histories in sets of 50. The public catalogue reads up to 5,000 published products in keyset pages of 500. Concurrent server reads share a revision-checked snapshot with a 60-second maximum lifetime on read. Visible tabs poll the revision every 30 seconds. CSV exports stream in batches of 500.

See the [migration runbook](backend-migration.md) for media cleanup, backup, restore and the production approval checklist.
