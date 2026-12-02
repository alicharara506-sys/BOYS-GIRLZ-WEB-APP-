import { createServer } from "node:net";
import { once } from "node:events";
import { test as base, type BrowserContext, type APIRequestContext, type LaunchOptions, type Request } from "@playwright/test";
export { expect, type Page } from "@playwright/test";

// Both local test servers bind this exact interface. Check the port too, so a
// fixture cannot accidentally submit a form to a different service on the machine.
export function isFixtureUrl(url: URL, baseURL: string) {
  const origin = new URL(baseURL);
  return origin.protocol === "http:" && origin.hostname === "127.0.0.1" &&
    !url.username && !url.password && url.host === origin.host && ["http:", "ws:"].includes(url.protocol);
}

export async function restrictBrowser(context: BrowserContext, baseURL: string) {
  await context.route((url) => !isFixtureUrl(url, baseURL), (route) => route.abort("blockedbyclient"));
  await context.routeWebSocket((url) => !isFixtureUrl(url, baseURL), (socket) =>
    socket.close({ code: 1008, reason: "Local fixture connections only" }));
}

// The browser context's proxy is a sink. Relay intercepted posts through the
// independent fixture client, which only accepts the specific loopback origin.
export async function replayLocalPost(client: Pick<APIRequestContext, "post">, request: Request) {
  const headers = await request.allHeaders();
  return client.post(request.url(), {
    headers: { Origin: headers.origin, "Content-Type": headers["content-type"] },
    data: request.postDataBuffer() ?? undefined,
  });
}

// Chromium routes every HTTP(S) and WebSocket hop through its proxy settings,
// including redirects that Playwright's context routing does not intercept.
// The proxy is only a local sink. It never opens a connection or forwards data.
export async function withLocalBrowserNetwork(baseURL: string, use: (options: LaunchOptions) => Promise<void>) {
  const local = new URL(baseURL);
  if (!isFixtureUrl(local, baseURL) || !local.port) throw new Error("Select a loopback browser fixture with an explicit port.");
  const sink = createServer((socket) => socket.destroy());
  sink.listen(0, "127.0.0.1");
  await once(sink, "listening");
  try {
    const address = sink.address();
    if (!address || typeof address === "string") throw new Error("Local browser isolation did not start.");
    await use({
      // Remove Chromium's implicit broad loopback exception before allowing the one fixture.
      proxy: { server: `http://127.0.0.1:${address.port}`, bypass: `<-loopback>,${local.host}` },
      args: ["--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
    });
  } finally {
    await new Promise<void>((resolve, reject) => sink.close((error) => error ? reject(error) : resolve()));
  }
}

export const test = base.extend<{ localRequest: Pick<APIRequestContext, "get" | "post"> }>({
  // An inherited Playwright remote-browser endpoint must never receive fixture data.
  // eslint-disable-next-line no-empty-pattern -- Playwright requires fixture dependencies to be destructured.
  connectOptions: [async ({}, use) => { await use(undefined); }, { scope: "worker" }],
  // eslint-disable-next-line no-empty-pattern -- This fixture only needs worker metadata.
  launchOptions: [async ({}, use, worker) => {
    await withLocalBrowserNetwork(String(worker.project.use.baseURL), use);
  }, { scope: "worker" }],
  serviceWorkers: "block",
  context: async ({ context, baseURL }, use) => {
    await restrictBrowser(context, baseURL!);
    await use(context);
  },
  localRequest: async ({ request, baseURL }, use) => {
    const local = (input: string) => {
      const url = new URL(input, baseURL);
      if (!isFixtureUrl(url, baseURL!) || url.protocol !== "http:") throw new Error("Local fixture requests only.");
      return url.href;
    };
    await use({
      get: (url, opts) => request.get(local(url), { ...opts, maxRedirects: 0 }),
      post: (url, opts) => request.post(local(url), { ...opts, maxRedirects: 0 }),
    });
  },
});
