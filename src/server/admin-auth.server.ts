import { randomBytes, timingSafeEqual } from "node:crypto";
import { redirect } from "react-router";
import { readFormBody } from "./request-body.server";
import { AttemptLimiter } from "../../scripts/request-security.mjs";
import {
  currentOwner,
  isRefreshToken,
  normalizeEmail,
  revokeOwnerSession,
  rotateOwnerSession,
  sessionSeconds,
  startOwnerSession,
  validateAuthConfig,
} from "./owner-session.server";

export { validateAuthConfig };
export const adminHeaders = {
  "Cache-Control": "no-store, private",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
};
const failures = new AttemptLimiter();
const refreshes = new AttemptLimiter();
let pendingLogins = 0;

type CookieKind = "access" | "refresh" | "csrf";
function secureCookies(request: Request) {
  return (
    process.env.NODE_ENV === "production" ||
    new URL(request.url).protocol === "https:"
  );
}
function cookieName(request: Request, kind: CookieKind) {
  return (secureCookies(request) ? "__Host-" : "") + "bng-" + kind;
}
function cookie(request: Request, kind: CookieKind) {
  const prefix = cookieName(request, kind) + "=";
  const matches = (request.headers.get("Cookie") || "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c.startsWith(prefix));
  return matches.length === 1 ? matches[0].slice(prefix.length) : "";
}
function setCookie(
  headers: Headers,
  request: Request,
  kind: CookieKind,
  value: string,
  maxAge: number,
) {
  // All cookie values are locally generated base64url, hex or compact JWT strings.
  headers.append(
    "Set-Cookie",
    `${cookieName(request, kind)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies(request) ? "; Secure" : ""}`,
  );
}
function csrfToken(request: Request, headers: Headers, rotate = false) {
  const existing = cookie(request, "csrf");
  if (!rotate && /^[a-f0-9]{64}$/.test(existing)) return existing;
  const token = randomBytes(32).toString("hex");
  setCookie(headers, request, "csrf", token, sessionSeconds);
  return token;
}
export function verifyAdminPost(request: Request, form?: FormData) {
  const origin = process.env.APP_ORIGIN || new URL(request.url).origin;
  const expected = cookie(request, "csrf");
  const received =
    request.headers.get("X-CSRF-Token") || String(form?.get("csrfToken") || "");
  if (
    request.method !== "POST" ||
    request.headers.get("Origin") !== origin ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    !/^[a-f0-9]{64}$/.test(received) ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(received))
  )
    throw new Response(
      "The sign-in page expired or the request could not be verified. Reload and try again.",
      { status: 403, headers: adminHeaders },
    );
}

function retryResponse(headers: Headers) {
  headers.set("Retry-After", "900");
  return Response.json(
    { error: "Too many attempts. Try again later." },
    { status: 429, headers },
  );
}
function clientAddress(request: Request) {
  return request.headers.get("x-bng-client-address") || "local";
}
async function authResult<T>(request: Request, operation: Promise<T>) {
  try {
    return await operation;
  } catch {
    // Database and signing errors can contain connection metadata. Keep those
    // objects out of the Router default error logger and the HTTP response.
    const id = request.headers.get("x-request-id");
    console.error(
      JSON.stringify({
        event: "auth_dependency_unavailable",
        requestId: id && /^[a-f0-9-]{36}$/i.test(id) ? id : undefined,
      }),
    );
    throw new Response(
      "Sign-in is temporarily unavailable. Please try again.",
      {
        status: 503,
        headers: { ...adminHeaders, "Retry-After": "15" },
      },
    );
  }
}
function setSessionCookies(
  request: Request,
  headers: Headers,
  session: NonNullable<Awaited<ReturnType<typeof startOwnerSession>>>,
) {
  const now = Date.now();
  setCookie(
    headers,
    request,
    "access",
    session.access,
    Math.max(0, Math.ceil((session.accessExpiresAt - now) / 1000)),
  );
  setCookie(
    headers,
    request,
    "refresh",
    session.refresh,
    Math.max(0, Math.ceil((session.sessionExpiresAt - now) / 1000)),
  );
}
function clearSessionCookies(request: Request, headers: Headers) {
  setCookie(headers, request, "access", "", 0);
  setCookie(headers, request, "refresh", "", 0);
}
export function adminReturnPath(value: string | null) {
  if (!value || !/^\/admin(?:\/|\?|$)/i.test(value) || /[\\\r\n]/.test(value))
    return "/admin";
  const url = new URL(value, "https://local.invalid");
  return /^\/admin(?:\/|$)/i.test(url.pathname) &&
    !/^\/admin\/(?:login|logout)\/?$/i.test(url.pathname)
    ? url.pathname + url.search
    : "/admin";
}

export async function getLoginState(request: Request) {
  const headers = new Headers(adminHeaders);
  try {
    validateAuthConfig();
  } catch {
    return {
      configured: false,
      csrfToken: "",
      renewable: false,
      headers,
      email: undefined,
    };
  }
  const token = csrfToken(request, headers);
  const user = await authResult(
    request,
    currentOwner(cookie(request, "access")),
  );
  return {
    configured: true,
    csrfToken: token,
    headers,
    renewable: isRefreshToken(cookie(request, "refresh")),
    email: user?.email,
  };
}
export async function ownerMe(request: Request) {
  const headers = new Headers(adminHeaders);
  const csrf = csrfToken(request, headers);
  const owner = await authResult(
    request,
    currentOwner(cookie(request, "access")),
  );
  if (!owner)
    return Response.json(
      { user: null, csrfToken: csrf },
      { status: 401, headers },
    );
  const { expiresAt, ...user } = owner;
  return Response.json({ user, expiresAt, csrfToken: csrf }, { headers });
}
export async function requireAdmin(request: Request) {
  const headers = new Headers(adminHeaders);
  const user = await authResult(
    request,
    currentOwner(cookie(request, "access")),
  );
  if (!user) {
    const url = new URL(request.url);
    const path = adminReturnPath(url.pathname + url.search);
    const target =
      path === "/admin"
        ? "/admin/login"
        : "/admin/login?returnTo=" + encodeURIComponent(path);
    throw redirect(target, { headers });
  }
  return { ...user, csrfToken: csrfToken(request, headers), headers };
}
export async function requireAdminMutation(
  request: Request,
  readForm: (request: Request) => Promise<FormData>,
) {
  const user = await requireAdmin(request);
  const form = await readForm(request);
  verifyAdminPost(request, form);
  return { user, form };
}
export async function loginAdmin(
  request: Request,
  form: FormData,
  api = false,
) {
  verifyAdminPost(request, form);
  validateAuthConfig();
  const headers = new Headers(adminHeaders);
  const email = normalizeEmail(String(form.get("email") || ""));
  const emailKey = "email:" + email.slice(0, 255);
  if (pendingLogins >= 4) return retryResponse(headers);
  const finish = failures.reserve([
    { key: emailKey, limit: 5 },
    { key: "ip:" + clientAddress(request), limit: 20 },
  ]);
  if (!finish) return retryResponse(headers);
  let failed = false;
  pendingLogins++;
  try {
    const session = await authResult(
      request,
      startOwnerSession(email, String(form.get("password") || "")),
    );
    if (!session) {
      failed = true;
      return Response.json(
        { error: "The email or password is incorrect." },
        { status: 401, headers },
      );
    }
    failures.clearFailures(emailKey);
    setSessionCookies(request, headers, session);
    const csrf = csrfToken(request, headers, true);
    return api
      ? Response.json(
          {
            user: session.owner,
            csrfToken: csrf,
            expiresAt: session.accessExpiresAt,
          },
          { headers },
        )
      : redirect(
          adminReturnPath(new URL(request.url).searchParams.get("returnTo")),
          { status: 303, headers },
        );
  } finally {
    pendingLogins--;
    finish(failed);
  }
}
export async function refreshAdmin(request: Request, form?: FormData) {
  verifyAdminPost(request, form);
  const headers = new Headers(adminHeaders);
  const finish = refreshes.reserve([
    { key: clientAddress(request), limit: 90 },
  ]);
  if (!finish) return retryResponse(headers);
  finish(true);
  const session = await authResult(
    request,
    rotateOwnerSession(cookie(request, "refresh")),
  );
  if (!session) {
    clearSessionCookies(request, headers);
    return Response.json(
      { error: "Your session has expired. Sign in again." },
      { status: 401, headers },
    );
  }
  setSessionCookies(request, headers, session);
  return Response.json(
    { user: session.owner, expiresAt: session.accessExpiresAt },
    { headers },
  );
}
export async function logoutAdmin(
  request: Request,
  form?: FormData,
  api = false,
) {
  verifyAdminPost(request, form ?? (await readFormBody(request, 16 * 1024)));
  const headers = new Headers(adminHeaders);
  await authResult(
    request,
    revokeOwnerSession(cookie(request, "access"), cookie(request, "refresh")),
  );
  clearSessionCookies(request, headers);
  setCookie(headers, request, "csrf", "", 0);
  return api
    ? new Response(null, { status: 204, headers })
    : redirect("/admin/login", { status: 303, headers });
}
