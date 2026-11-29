import "dotenv/config";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { enforceLocalTestEnvironment } from "../scripts/test-environment.mjs";
import { publicSupabase, storageSupabase } from "../src/server/supabase.server";
import { db } from "../src/server/commerce/db.server";
import { saveCommerceProduct } from "../src/server/commerce/operations.server";
import { createSale } from "../src/server/commerce/sales.server";
import { financials } from "../src/domain/financials";
const ready = enforceLocalTestEnvironment();
after(async () => {
  if (ready) await db.$disconnect();
});
test(
  "live Supabase: anonymous visibility, private costs, negative stock and quick-sale integrity",
  { skip: !ready },
  async () => {
    const shop = await db.shop.create({
      data: { name: `Verification ${randomUUID()}` },
    });
    const category = await db.category.create({
      data: {
        name: "Verification",
        slug: `verification-${randomUUID()}`,
        shopId: shop.id,
      },
    });
    const fields = {
      name: "Verification product",
      slug: `verify-${randomUUID()}`,
      shopId: shop.id,
      categoryId: category.id,
      category: category.name,
      gender: "Unisex",
      brand: "Boys & Girlz",
      season: "All season",
      description: "Verification",
      imageUrl: "",
      price: 1000,
      onlinePrice: 1000,
      cost: 300,
      threshold: 2,
      published: true,
      featured: false,
      sizes: ["2y"],
      colors: ["Blue"],
      visibility: "pos_only",
      discountType: "amount",
      discountValue: 200,
    };
    const product = await saveCommerceProduct(fields);
    const variant = await db.variant.findFirstOrThrow({
      where: { productId: product.id },
    });
    const anon = publicSupabase();
    assert.equal(
      (await anon.from("products").select("id").eq("id", product.id)).data
        ?.length,
      0,
    );
    assert.ok((await anon.from("products").select("cost_cents")).error);
    const sale = await createSale({
      requestKey: randomUUID(),
      demo: true,
      note: "Verification test — not a customer sale",
      items: [
        { variantId: variant.id, quantity: 1 },
        { name: "Unlisted item", price: 200, quantity: 1 },
      ],
      payments: [{ method: "whish", amount: 1000 }],
    });
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: variant.id } })).stock,
      -1,
    );
    assert.equal(sale.items.find((l) => l.isQuickSale)?.productId, null);
    assert.equal(sale.items.find((l) => l.isQuickSale)?.unitCost, null);
    const journal = await db.journal.findUniqueOrThrow({
      where: { reference: `sale:${sale.id}` },
      include: { lines: true },
    });
    assert.equal(
      journal.lines.reduce((s, l) => s + l.debit - l.credit, 0),
      0,
    );
    await saveCommerceProduct({
      ...fields,
      id: product.id,
      visibility: "website_and_pos",
    });
    assert.equal(
      (await anon.from("products").select("id").eq("id", product.id)).data
        ?.length,
      1,
    );
    const value = financials(
      journal.lines.map((line) => ({
        code: line.accountId,
        type: line.accountId.startsWith("4")
          ? "income"
          : line.accountId.startsWith("5")
            ? "expense"
            : "asset",
        debit: line.debit,
        credit: line.credit,
      })),
      0,
    );
    assert.equal(value.Sales, 1000);
    assert.equal(value.COGS, 300);
    // Keep linked verification transactions for audit; remove the product from public listings.
    await db.product.update({
      where: { id: product.id },
      data: { archived: true },
    });
  },
);

test(
  "live Supabase: authenticated non-owner cannot read or mutate private commerce or upload images",
  { skip: !ready },
  async () => {
    const service = storageSupabase();
    const nonOwner = publicSupabase();
    const unique = randomUUID();
    const email = `non-owner-${unique}@boys-girlz.local`;
    const password = randomUUID();
    const filename = `verification/non-owner-${unique}.png`;
    const insertedId = randomUUID();
    let userId: string | undefined;
    let liabilityId: string | undefined;
    let storedImage = false;
    try {
      const created = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      userId = created.data.user?.id;
      assert.ifError(created.error);
      assert.ok(userId);
      assert.equal(await db.owner.count({ where: { id: userId } }), 0);
      const login = await nonOwner.auth.signInWithPassword({ email, password });
      assert.ifError(login.error);
      assert.equal(login.data.user?.id, userId);
      assert.ok(
        login.data.session,
        "the checks must run as an authenticated user",
      );
      const ownership = await nonOwner.rpc("is_shop_owner");
      assert.ifError(ownership.error);
      assert.equal(ownership.data, false);
      const fixture = await db.liability.create({
        data: {
          creditor: `Non-owner test ${unique}`,
          amount: 100,
          note: "Disposable RLS test",
        },
      });
      liabilityId = fixture.id;
      const privateRows = await nonOwner
        .from("liabilities")
        .select("id,amount_cents")
        .eq("id", fixture.id);
      assert.ifError(privateRows.error);
      assert.deepEqual(
        privateRows.data,
        [],
        "RLS must hide an existing private row",
      );
      const changed = await nonOwner
        .from("liabilities")
        .update({ amount_cents: 999 })
        .eq("id", fixture.id)
        .select("id");
      assert.ifError(changed.error);
      assert.deepEqual(changed.data, []);
      assert.equal(
        (await db.liability.findUniqueOrThrow({ where: { id: fixture.id } }))
          .amount,
        100,
      );
      const inserted = await nonOwner.from("liabilities").insert({
        id: insertedId,
        creditor: `Denied non-owner ${unique}`,
        amount_cents: 100,
      });
      assert.equal(
        inserted.error?.code,
        "42501",
        "RLS must reject creating a private record",
      );
      assert.equal(await db.liability.count({ where: { id: insertedId } }), 0);
      const escalation = await nonOwner.from("owners").insert({ id: userId });
      assert.equal(
        escalation.error?.code,
        "42501",
        "a user cannot grant themselves ownership",
      );
      const bytes = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/iF0AAAAASUVORK5CYII=",
        "base64",
      );
      const upload = await nonOwner.storage
        .from("product-images")
        .upload(filename, bytes, { contentType: "image/png" });
      storedImage = !upload.error;
      assert.ok(
        upload.error,
        "authenticated non-owners must not upload product photos",
      );
    } finally {
      // Every cleanup target was generated by this test. The local guard runs before
      // any client, and no existing owner, customer or stored image is touched.
      const cleanup = await Promise.allSettled([
        nonOwner.auth.signOut().then((result) => assert.ifError(result.error)),
        ...(userId
          ? [
              service.auth.admin
                .deleteUser(userId)
                .then((result) => assert.ifError(result.error)),
            ]
          : []),
        ...(liabilityId
          ? [db.liability.delete({ where: { id: liabilityId } })]
          : []),
        db.liability.deleteMany({ where: { id: insertedId } }),
        ...(storedImage
          ? [
              service.storage
                .from("product-images")
                .remove([filename])
                .then((result) => assert.ifError(result.error)),
            ]
          : []),
      ]);
      assert.deepEqual(
        cleanup.filter((result) => result.status === "rejected"),
        [],
        "all disposable non-owner test resources must be cleaned up",
      );
    }
  },
);

test(
  "live Supabase: owner Auth, image policies, private rows and liability currency mapping",
  {
    skip:
      !ready ||
      !process.env.BNG_TEST_ADMIN_EMAIL ||
      !process.env.BNG_TEST_ADMIN_PASSWORD,
  },
  async () => {
    const owner = publicSupabase();
    const login = await owner.auth.signInWithPassword({
      email: process.env.BNG_TEST_ADMIN_EMAIL!,
      password: process.env.BNG_TEST_ADMIN_PASSWORD!,
    });
    assert.ifError(login.error);
    assert.ok(
      (await owner.from("products").select("cost_cents").limit(1)).data,
    );
    assert.ok((await publicSupabase().from("customers").select("id")).error);
    const filename = `verification/${randomUUID()}.png`;
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/iF0AAAAASUVORK5CYII=",
      "base64",
    );
    assert.ok(
      (
        await publicSupabase()
          .storage.from("product-images")
          .upload(filename, bytes, { contentType: "image/png" })
      ).error,
    );
    const uploaded = await owner.storage
      .from("product-images")
      .upload(filename, bytes, { contentType: "image/png" });
    assert.ifError(uploaded.error);
    const publicImage = await fetch(
      owner.storage.from("product-images").getPublicUrl(filename).data
        .publicUrl,
    );
    assert.equal(publicImage.status, 200);
    assert.ifError(
      (await owner.storage.from("product-images").remove([filename])).error,
    );
    const liability = await db.liability.create({
      data: {
        creditor: "Verification only",
        amount: 100,
        settled: 40,
        note: "Disposable test",
      },
    });
    try {
      const result = await owner
        .from("liabilities")
        .select("amount,settled")
        .eq("id", liability.id)
        .single();
      assert.ifError(result.error);
      assert.equal(Number(result.data.amount), 1);
      assert.equal(Number(result.data.settled), 0.4);
    } finally {
      await db.liability.delete({ where: { id: liability.id } });
      await owner.auth.signOut();
    }
  },
);
