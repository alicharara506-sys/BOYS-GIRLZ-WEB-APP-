import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { watchCatalog } from "../src/state/watchCatalog.ts";

test("visible tabs poll once, revalidate on changes, report outages and stop when hidden or unmounted", async (t) => {
  const document = new globalThis.EventTarget();
  document.hidden = false;
  const window = new globalThis.EventTarget();
  Object.assign(globalThis, { document, window });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const responses = [];
  const request = t.mock.method(globalThis, "fetch", (path, init) => {
    assert.equal(path, "/api/catalog/revision");
    assert.equal(init.headers["If-None-Match"], '"catalog-7"');
    return new Promise((resolve) => responses.push(resolve));
  });
  const state = [];
  let reloads = 0;
  const stop = watchCatalog("7", async () => { reloads++; }, (stale) => state.push(stale));
  t.after(() => {
    stop();
    delete globalThis.document;
    delete globalThis.window;
  });
  t.mock.timers.tick(30_000);
  window.dispatchEvent(new globalThis.Event("online"));
  assert.equal(request.mock.callCount(), 1);
  responses.shift()(new globalThis.Response(null, { status: 304 }));
  await setImmediate();
  assert.deepEqual(state, [false]);
  assert.equal(reloads, 0);

  document.hidden = true;
  document.dispatchEvent(new globalThis.Event("visibilitychange"));
  t.mock.timers.tick(120_000);
  assert.equal(request.mock.callCount(), 1);
  document.hidden = false;
  document.dispatchEvent(new globalThis.Event("visibilitychange"));
  responses.shift()(new globalThis.Response(null, { status: 503 }));
  await setImmediate();
  assert.equal(state.at(-1), true);
  t.mock.timers.tick(30_000);
  responses.shift()(globalThis.Response.json({ revision: "8" }));
  await setImmediate();
  assert.equal(reloads, 1);
  assert.equal(state.at(-1), false);

  window.dispatchEvent(new globalThis.Event("online"));
  stop();
  responses.shift()(globalThis.Response.json({ revision: "9" }));
  await setImmediate();
  t.mock.timers.tick(60_000);
  assert.equal(reloads, 1);
  assert.equal(request.mock.callCount(), 4);
});
