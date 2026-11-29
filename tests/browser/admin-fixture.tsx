// Browser-only harness: actual owner components, in-memory actions, no auth or database routes.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import CommerceApp from "../../src/admin/commerce/CommerceApp";
import { Accounting, Purchases } from "../../src/admin/commerce/Finance";
import { ProductEditor } from "../../src/admin/commerce/Products";
import {
  Check,
  Modal,
  Select,
  TokenContext,
} from "../../src/admin/commerce/ui";
import { InlineSelect } from "../../src/admin/commerce/InlineSelect";
import { AddProductModal } from "../../src/admin/commerce/AddProductModal";
import { StockGrid } from "../../src/admin/commerce/StockGrid";
import type { CommerceSnapshot } from "../../src/server/commerce/queries.server";
import "../../src/admin/commerce/commerce.css";

declare global {
  interface Window {
    __adminCommands: {
      intent: string;
      payload: Record<string, unknown>;
      contentType: string;
      fileName: string;
    }[];
    __adminReply?: { error?: string; success?: string };
  }
}
window.__adminCommands = [];
const fixtureCase = new URLSearchParams(window.location.search).get("case");
const snapshot = {
  shops: [{ id: "fixture-shop", name: "Fixture shop" }],
  categories: [
    { id: "fixture-category", shopId: "fixture-shop", name: "Tops" },
  ],
  products: [
    {
      id: "fixture-product",
      name: "Fixture top",
      archived: false,
      cost: 500,
      nameAr: "",
      description: "",
      descriptionAr: "",
      slug: "fixture-top",
      brand: "Fixture",
      gender: "Unisex",
      shopId: "fixture-shop",
      categoryId: "fixture-category",
      price: 2000,
      onlinePrice: 2000,
      discountType: null,
      discountValue: 0,
      imageUrl: "",
      colorMode: "single",
      colorDetails: [
        {
          name: "Blue",
          nameAr: "",
          hex: "#0000ff",
          available: true,
          images: [],
        },
      ],
      variants: [
        { id: "fixture-variant", size: "2–3 Years", color: "Blue", stock: 3 },
      ],
    },
  ],
  suppliers: [{ id: "fixture-supplier", name: "Fixture supplier" }],
  orders: [],
  purchases: [],
  journals: [],
  expenses: [],
  accounts: [],
  drawers: [
    {
      id: "closed",
      closedAt: "2026-11-18T18:00:00Z",
      opening: 1000,
      expected: 1500,
      counted: 1500,
      variance: 0,
      note: "Prior session",
    },
  ],
  activeDrawer: {
    id: "active",
    opening: 2000,
    payments: [
      { id: "payment", amount: 1000, createdAt: "2026-11-19T12:00:00Z" },
    ],
    cashEvents: [{ id: "event", amount: -500, reason: "Expense" }],
  },
  pagination: { page: 2, pageSize: 50, total: 60 },
  attention: { lowStock: 0 },
  settings: { demo: false },
  report: { from: "2026-11-01", to: "2026-11-19" },
} as unknown as CommerceSnapshot;

function Defaults() {
  const [refreshed, setRefreshed] = useState(false);
  return (
    <>
      <Select
        name="status"
        label="Order status"
        value={refreshed ? "delivered" : "pending"}
        options={["pending", "confirmed", "delivered"]}
      />
      <Check name="published" label="Published" value={!refreshed} />
      <button onClick={() => setRefreshed(true)}>
        Refresh loader defaults
      </button>
    </>
  );
}
function Dialogs() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("");
  return (
    <>
      <button onClick={() => setOpen(true)}>Open quick sale</button>
      {open && (
        <Modal title="Quick sale" onClose={() => setOpen(false)}>
          <label>
            Sale draft
            <input name="draft" />
          </label>
          <InlineSelect
            kind="category"
            value={category}
            onChange={setCategory}
            options={snapshot.categories}
            shopId="fixture-shop"
          />
          <button>Last parent action</button>
        </Modal>
      )}
    </>
  );
}
function Media() {
  const [open, setOpen] = useState(true);
  return open ? (
    <AddProductModal
      data={snapshot}
      product={snapshot.products[0]}
      onClose={() => setOpen(false)}
      onCreated={() => setOpen(false)}
    />
  ) : (
    <p>Editor closed</p>
  );
}
function Stock() {
  const [product, setProduct] = useState(snapshot.products[0]);
  return (
    <>
      <StockGrid product={product} />
      <button onClick={() => setProduct({ ...product, variants: product.variants.map((variant) => ({ ...variant, stock: variant.stock - 1 })) })}>
        Refresh stock after another sale
      </button>
    </>
  );
}
function Fixture() {
  return (
    <TokenContext.Provider value="browser-fixture-only">
      <div className="co-app">
        <main style={{ width: "100%" }}>
          {fixtureCase === "defaults" ? (
            <Defaults />
          ) : fixtureCase === "dialogs" ? (
            <Dialogs />
          ) : fixtureCase === "media" ? (
            <Media />
          ) : fixtureCase === "stock" ? (
            <Stock />
          ) : fixtureCase === "expense" ? (
            <Accounting data={snapshot} />
          ) : fixtureCase === "purchase" ? (
            <Purchases data={snapshot} />
          ) : fixtureCase === "drawer" ? (
            <CommerceApp
              snapshot={snapshot}
              csrfToken="browser-fixture-only"
              email="fixture@example.test"
            />
          ) : (
            <ProductEditor data={snapshot} id="new" />
          )}
        </main>
      </div>
    </TokenContext.Provider>
  );
}
const router = createMemoryRouter(
  [
    {
      path: "/admin/*",
      element: <Fixture />,
      action: async ({ request }) => {
        const form = await request.formData();
        const file = form.get("imageFile");
        window.__adminCommands.push({
          intent: String(form.get("intent")),
          payload: JSON.parse(String(form.get("payload"))),
          contentType: request.headers.get("content-type") || "",
          fileName: file instanceof File ? file.name : "",
        });
        await new Promise((resolve) => window.setTimeout(resolve, 120));
        return (
          window.__adminReply || {
            success: "Saved successfully.",
            result: { id: "saved-fixture" },
          }
        );
      },
    },
  ],
  {
    initialEntries: [
      fixtureCase === "drawer"
        ? "/admin/cash-drawer?page=2"
        : "/admin/products/new",
    ],
  },
);
createRoot(document.getElementById("admin-fixture-root")!).render(
  <RouterProvider router={router} />,
);
