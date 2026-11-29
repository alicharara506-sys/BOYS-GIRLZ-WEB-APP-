import "dotenv/config";
import express from "express";
import compression from "compression";
import helmet from "helmet";
import { createRequestHandler } from "@react-router/express";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  configureTrustedProxy,
  checkoutRateLimit,
  frameOptionsPolicy,
} from "./request-security.mjs";
import { drainServer, createReadinessProbe } from "./server-lifecycle.mjs";
import { register } from "tsx/esm/api";
register();
const { supabaseConfig } = await import("../src/server/supabase.server.ts");
supabaseConfig();
const { db, closeDatabase } =
  await import("../src/server/commerce/db.server.ts");
process.env.BNG_COMMERCE = "1";
const port = Number(process.env.PORT || 5181);
const host = process.env.HOST || "127.0.0.1";
const production = process.argv.includes("--production");
if (production && process.env.BNG_LOCAL_SUPABASE === "true")
  throw new Error("Local Supabase is available only in development mode.");
const app = express();
app.disable("x-powered-by");
configureTrustedProxy(app, process.env.TRUST_PROXY || "");
let closing = false;
const log = (event, fields = {}) =>
  console.log(JSON.stringify({ event, ...fields }));
app.use((req, res, next) => {
  req.headers["x-request-id"] = randomUUID();
  res.setHeader("X-Request-ID", req.headers["x-request-id"]);
  const started = performance.now();
  res.on("finish", () =>
    log("request", {
      requestId: req.headers["x-request-id"],
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - started),
    }),
  );
  if (closing)
    return res
      .status(503)
      .set("Retry-After", "5")
      .send("Server is restarting. Please retry shortly.");
  next();
});
// Security headers. CSP is report-only below while inline Router scripts await
// tested nonce support. HTTPS-only HSTS is sent in production only.
app.use(
  helmet({
    contentSecurityPolicy: false,
    xFrameOptions: false, // Admin route responses supply the single DENY policy.
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    // Product photos and the logo may be shown by other sites' link previews and image search.
    crossOriginResourcePolicy: { policy: "cross-origin" },
    strictTransportSecurity: production
      ? { maxAge: 31536000, includeSubDomains: true }
      : false,
  }),
);
app.use(frameOptionsPolicy);
// Diagnostic policy: report-only observes inline scripts before enforcing a nonce policy.
// Self-hosted fonts need only self; Supabase images/connect and GA4 use exact configured origins.
const supabaseOrigin = new URL(supabaseConfig().url).origin;
const supabaseSocket = supabaseOrigin.replace(/^http/, "ws");
app.use(
  helmet.contentSecurityPolicy({
    reportOnly: true,
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'", "https://www.googletagmanager.com"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", "data:", supabaseOrigin],
      connectSrc: [
        "'self'",
        supabaseOrigin,
        supabaseSocket,
        "https://www.google-analytics.com",
      ],
      frameAncestors: ["'self'"],
      formAction: ["'self'"],
    },
  }),
);
app.use(checkoutRateLimit());
app.get("/health/live", (_req, res) =>
  res.set("Cache-Control", "no-store").json({ status: "ok" }),
);
const readiness = createReadinessProbe(() => db.$queryRaw`SELECT 1`);
app.get("/health/ready", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (await readiness()) {
    res.json({ status: "ready" });
  } else {
    log("dependency_unavailable", { dependency: "database" });
    res.status(503).json({ status: "unavailable" });
  }
});
// Gzip/deflate for pages and files, so crawlers and phones download far less.
app.use(compression());
let vite;
if (!production) {
  const { createServer } = await import("vite");
  vite = await createServer({
    server: { middlewareMode: true, hmr: { port: port + 100 } },
    appType: "custom",
  });
  app.use(vite.middlewares);
} else {
  // Built files under /assets have a content hash in their name, so they never change: cache for a
  // year. Everything else in build/client (robots.txt, llms.txt, favicon…) for an hour.
  app.use(
    "/assets",
    express.static("build/client/assets", { immutable: true, maxAge: "1y" }),
  );
  app.use(express.static("build/client", { maxAge: "1h" }));
}
app.use(
  createRequestHandler({
    build: production
      ? await import("../build/server/index.js")
      : () => vite.ssrLoadModule("virtual:react-router/server-build"),
    mode: production ? "production" : "development",
  }),
);
app.use((error, req, res, _next) => {
  void _next; // Express recognizes error handlers by their four-argument signature.
  log("request_error", {
    requestId: req.headers["x-request-id"],
    name: error?.name || "Error",
  });
  if (!res.headersSent)
    res.status(500).json({
      error: "The request could not be completed. Please retry.",
      requestId: req.headers["x-request-id"],
    });
  else res.end();
});
const server = app.listen(port, host, () =>
  log("server_started", {
    host,
    port,
    mode: production ? "production" : "development",
  }),
);
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
const stop = async () => {
  if (closing) return;
  closing = true;
  log("shutdown_started");
  try {
    const drained = await drainServer(
      server,
      async () => {
        await vite?.close();
        await closeDatabase();
      },
      Number(process.env.SHUTDOWN_TIMEOUT_MS || 30_000),
    );
    log("shutdown_complete", { drained });
    process.exit(drained ? 0 : 1);
  } catch (error) {
    log("shutdown_error", { name: error?.name || "Error" });
    process.exit(1);
  }
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
