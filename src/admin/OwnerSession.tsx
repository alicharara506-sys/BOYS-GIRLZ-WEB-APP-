import { useEffect } from "react";

let pending: Promise<number | null> | undefined;
async function requestSession(): Promise<number | null> {
  // A second tab may already have renewed the shared HttpOnly cookies.
  const me = await fetch("/api/auth/me", { cache: "no-store" });
  if (!me.ok && me.status !== 401) throw new Error("Session check unavailable");
  const state = await me.json();
  if (me.ok && state.expiresAt > Date.now() + 60_000) return state.expiresAt;
  const result = await fetch("/api/auth/refresh", {
    method: "POST",
    headers: { "X-CSRF-Token": state.csrfToken },
    body: new URLSearchParams(),
    cache: "no-store",
  });
  if (result.status === 401) return null;
  if (!result.ok) throw new Error("Session renewal unavailable");
  return (await result.json()).expiresAt;
}
function renew(): Promise<number | null> {
  if (!pending) {
    const job = (async () =>
      navigator.locks
        ? await navigator.locks.request("bng-owner-session", requestSession)
        : await requestSession())();
    pending = job.finally(() => {
      pending = undefined;
    });
  }
  return pending;
}

// Mounted only by the authenticated admin route, or on sign-in with a refresh cookie.
// The server enforces authorization independently of this browser timer.
export default function OwnerSession({
  expiresAt,
  returnTo,
}: {
  expiresAt?: number;
  returnTo?: string;
}) {
  useEffect(() => {
    let stopped = false;
    let renewing = false;
    let nextCheck = expiresAt ? expiresAt - 60_000 : 0;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      if (!stopped && !document.hidden && !renewing)
        timer = setTimeout(check, Math.max(0, nextCheck - Date.now()));
    }
    async function check() {
      if (stopped || document.hidden || renewing) return;
      renewing = true;
      try {
        const next = await renew();
        if (stopped) return;
        if (next === null) {
          stopped = true;
          if (!returnTo)
            window.location.replace(
              "/admin/login?returnTo=" +
                encodeURIComponent(location.pathname + location.search),
            );
          return;
        }
        if (returnTo) {
          stopped = true;
          window.location.replace(returnTo);
          return;
        }
        // A token issued in the family's final minute lasts only until the absolute deadline.
        nextCheck = next - Date.now() > 60_000 ? next - 60_000 : next + 500;
      } catch {
        // Keep the owner's draft on transient connectivity failures.
        nextCheck = Date.now() + 20_000;
      } finally {
        renewing = false;
        schedule();
      }
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("online", schedule);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("online", schedule);
    };
  }, [expiresAt, returnTo]);
  return null;
}
