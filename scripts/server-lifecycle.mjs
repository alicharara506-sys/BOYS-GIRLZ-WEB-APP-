import { setTimeout, clearTimeout } from "node:timers";

function validateTimeout(timeoutMs) {
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > 2_147_483_647
  )
    throw new Error(
      "The server timeout must be a positive integer within the timer range.",
    );
}

// One deadline covers HTTP draining and connection-pool cleanup. Cleanup still starts
// after a forced drain, but the caller can exit when a dependency fails to close.
export async function drainServer(server, closeResources, timeoutMs = 30_000) {
  validateTimeout(timeoutMs);
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    const drained = await Promise.race([
      new Promise((resolve) => server.close(() => resolve(true))),
      deadline,
    ]);
    if (!drained) server.closeAllConnections();
    const cleaned = await Promise.race([
      Promise.resolve()
        .then(closeResources)
        .then(() => true),
      deadline,
    ]);
    return drained && cleaned;
  } finally {
    clearTimeout(timer);
  }
}

// A timed-out check stays coalesced until its underlying query settles. Repeated health
// polls therefore cannot queue more database connections during an outage.
export function createReadinessProbe(check, timeoutMs = 2000) {
  validateTimeout(timeoutMs);
  let active;
  return () => {
    if (active) return active.result;
    let timer;
    const operation = Promise.resolve().then(check);
    const state = {
      result: Promise.race([
        operation.then(
          () => true,
          () => false,
        ),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(false), timeoutMs);
        }),
      ]),
    };
    active = state;
    const settled = () => {
      clearTimeout(timer);
      if (active === state) active = undefined;
    };
    operation.then(settled, settled);
    return state.result;
  };
}
