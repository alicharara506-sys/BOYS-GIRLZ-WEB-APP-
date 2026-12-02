import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import process from "node:process";

// All fetches are intercepted, including legacy downloads and delivery verification.
export function mockCloudinary(t, legacy) {
  const cloud = "media-fixture";
  process.env.CLOUDINARY_CLOUD_NAME = cloud;
  process.env.CLOUDINARY_API_KEY = "unit-test";
  process.env.CLOUDINARY_API_SECRET = "fixture-only";
  const state = { bytes: null, destroyed: [], rejectUpload: false, rejectDestroy: false, badMetadata: false };
  t.mock.method(globalThis, "fetch", () => assert.fail("Fixture attempted a real network request"));
  state.transport = async (url, init) => {
    const endpoint = `https://api.cloudinary.com/v1_1/${cloud}/image/`;
    if (!String(url).startsWith(endpoint)) {
      if (legacy) return legacy(url, init);
      assert.fail("Unexpected outbound request");
    }
    const form = init.body;
    const publicId = form.get("public_id");
    assert.ok(publicId.startsWith("boys-girlz/products/"));
    assert.equal(form.get("api_key"), "unit-test");
    assert.equal(init.redirect, "error");
    const signed = [...form.keys()].filter((key) => !["api_key", "signature", "file"].includes(key)).sort()
      .map((key) => `${key}=${form.get(key)}`).join("&");
    assert.equal(form.get("signature"), createHash("sha256").update(signed + "fixture-only").digest("hex"));
    if (url === endpoint + "destroy") {
      state.destroyed.push(publicId);
      return globalThis.Response.json({ result: state.rejectDestroy ? "error" : "ok" });
    }
    assert.equal(url, endpoint + "upload");
    assert.equal(form.get("overwrite"), "false");
    state.bytes = Buffer.from(await form.get("file").arrayBuffer());
    if (state.rejectUpload) return globalThis.Response.json({ internal: "private diagnostic" }, { status: 502 });
    return globalThis.Response.json({ public_id: publicId, resource_type: "image", version: 1, width: 192, height: 192,
      format: "webp", secure_url: state.badMetadata ? "https://other.example/image.webp" :
        `https://res.cloudinary.com/${cloud}/image/upload/v1/${publicId}.webp` });
  };
  return state;
}
