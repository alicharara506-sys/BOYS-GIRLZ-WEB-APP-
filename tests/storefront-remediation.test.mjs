import test from "node:test";
import assert from "node:assert/strict";
import { canAddToCart, matchesAvailableVariant, reconcileSelection } from "../src/state/storeCore.ts";
import { newestFirst } from "../src/data/products.ts";

const product = {
  id: "test", sizes: ["3–6 Months", "12–18 Months"], colors: ["Blue", "Purple", "Gold"],
  colorVariants: [
    { name: "Blue", available: true, sizes: ["3–6 Months"] },
    { name: "Purple", available: true, sizes: ["12–18 Months"] },
    { name: "Gold", available: false, sizes: ["3–6 Months"] },
  ],
};

test("size and color filters match one purchasable combination", () => {
  assert.equal(matchesAvailableVariant(product, "3–6 Months", "Purple"), false);
  assert.equal(matchesAvailableVariant(product, "12–18 Months", "Purple"), true);
  assert.equal(matchesAvailableVariant(product, "", "Gold"), false);
  assert.equal(matchesAvailableVariant({ ...product, available: false }, "", "Blue"), false);
});

test("catalog refresh reconciles removed or disabled selections using cart eligibility", () => {
  assert.deepEqual(reconcileSelection(product, { color: "Purple", size: "3–6 Months" }), { color: "Purple", size: "12–18 Months" });
  const refreshed = { ...product, colorVariants: product.colorVariants.map((color) => color.name === "Purple" ? { ...color, available: false } : color) };
  const selection = reconcileSelection(refreshed, { color: "Purple", size: "12–18 Months" });
  assert.deepEqual(selection, { color: "Blue", size: "3–6 Months" });
  assert.equal(canAddToCart(refreshed, selection.size, selection.color), true);
  assert.deepEqual(reconcileSelection(product, { color: "Removed", size: "Removed" }), { color: "Blue", size: "3–6 Months" });
});

test("unavailable product remains unbuyable after reconciliation", () => {
  const unavailable = { ...product, available: false };
  const selection = reconcileSelection(unavailable, { color: "Removed", size: "Removed" });
  assert.equal(canAddToCart(unavailable, selection.size, selection.color), false);
});

test("newest sorting uses real dates ahead of featured flags with deterministic ties", () => {
  const old = { id: "old", createdAt: "2025-01-01T00:00:00Z", isNew: true };
  const fresh = { id: "fresh", createdAt: "2026-11-18T00:00:00Z", isNew: false };
  assert.deepEqual([old, fresh].sort(newestFirst).map((item) => item.id), ["fresh", "old"]);
  assert.deepEqual([{ id: "b" }, { id: "a" }].sort(newestFirst).map((item) => item.id), ["a", "b"]);
  assert.ok(newestFirst(fresh, { id: "invalid", createdAt: "invalid" }) < 0);
});
