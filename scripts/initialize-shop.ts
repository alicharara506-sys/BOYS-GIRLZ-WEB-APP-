import "dotenv/config";
import {
  db,
  useDirectDatabase,
  closeDatabase,
} from "../src/server/commerce/db.server";
import { accounts } from "../src/server/commerce/ledger.server";

// A new installation needs its chart of accounts and the default shop/categories.
// Import an existing shop before running this separate command to preserve its IDs.
useDirectDatabase();
try {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE public.shops IN SHARE ROW EXCLUSIVE MODE`;
    await tx.account.createMany({
      data: accounts.map(([code, name, type]) => ({ code, name, type })),
      skipDuplicates: true,
    });
    if (await tx.shop.count()) return;
    await tx.shop.create({
      data: {
        name: "Boys & Girlz",
        categories: {
          create: [
            ["Tops", "بلوزات"],
            ["Bottoms", "بناطيل"],
            ["Dresses", "فساتين"],
            ["Outerwear", "ملابس خارجية"],
            ["Accessories", "إكسسوارات"],
            ["Sets", "أطقم"],
            ["Sleepwear", "ملابس نوم"],
            ["Toys", "ألعاب"],
          ].map(([name, nameAr]) => ({
            name,
            nameAr,
            slug: name.toLowerCase(),
          })),
        },
      },
    });
  });
  console.log("Shop defaults are ready.");
} catch (error) {
  console.error(
    "Shop initialization failed.",
    error instanceof Error ? error.name : "database error",
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
