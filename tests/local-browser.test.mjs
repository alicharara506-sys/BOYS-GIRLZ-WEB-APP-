import test from "node:test";
import assert from "node:assert/strict";
import { URL } from "node:url";
import { request } from "node:http";
import { register } from "tsx/esm/api";
register();
const { isFixtureUrl, restrictBrowser, withLocalBrowserNetwork } = await import("./helpers/local-browser.ts");

test("browser fixtures restrict HTTP and WebSocket connections to their own loopback server", async () => {
  const base = "http://127.0.0.1:5583";
  const rules = [];
  await restrictBrowser({
    route: (match, handler) => rules.push({ match, handler }),
    routeWebSocket: (match, handler) => rules.push({ match, handler }),
  }, base);
  assert.equal(rules.length, 2);
  for (const rule of rules) {
    for (const url of [base + "/shop", "ws://127.0.0.1:5583/hmr"])
      assert.equal(rule.match(new URL(url)), false);
    for (const url of ["https://analytics.example", "wss://analytics.example", "http://127.0.0.1:5482", "http://127.0.0.1.example:5583", "http://customer@127.0.0.1:5583"])
      assert.equal(rule.match(new URL(url)), true);
  }
  let aborted = false, closed = false;
  await rules[0].handler({ abort: () => { aborted = true; } });
  await rules[1].handler({ close: () => { closed = true; } });
  assert.ok(aborted && closed);
  assert.equal(isFixtureUrl(new URL("https://external.example"), "https://external.example"), false);
});

test("Chromium uses an owned loopback denial socket for all other origins and redirect hops", async () => {
  const base = "http://127.0.0.1:5583";
  await assert.rejects(withLocalBrowserNetwork("https://hosted.example:5583", async () => {}), /loopback/);
  await withLocalBrowserNetwork(base, async ({ proxy, args }) => {
    const local = new URL(proxy.server);
    assert.equal(local.hostname, "127.0.0.1");
    assert.equal(proxy.bypass, "<-loopback>,127.0.0.1:5583");
    assert.ok(args.includes("--disable-quic"));
    for (const [method, path] of [["GET", "http://unused.invalid/"], ["CONNECT", "unused.invalid:443"]]) {
      // Send raw proxy traffic only to the local listener. It closes the socket without DNS or forwarding.
      await assert.rejects(new Promise((resolve, reject) => {
        const req = request({ hostname: local.hostname, port: local.port, path, method }, resolve);
        req.once("error", reject);
        req.once("connect", resolve);
        req.end();
      }), (error) => error.code === "ECONNRESET");
    }
  });
});
