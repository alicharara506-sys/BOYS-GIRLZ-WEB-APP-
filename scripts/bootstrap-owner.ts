import "dotenv/config";
import { randomUUID } from "node:crypto";
import {
  closeDatabase,
  db,
  useDirectDatabase,
} from "../src/server/commerce/db.server";
import {
  hashOwnerPassword,
  normalizeEmail,
  validOwnerEmail,
} from "../src/server/owner-session.server";

class BootstrapError extends Error {}
async function bootstrap() {
  const email = normalizeEmail(process.env.OWNER_EMAIL || "");
  const password = process.env.OWNER_PASSWORD || "";
  const id = process.env.OWNER_ID?.trim().toLowerCase();
  if (!validOwnerEmail(email))
    throw new BootstrapError("Set OWNER_EMAIL to the shop owner's email.");
  if (password.length < 12 || Buffer.byteLength(password) > 1024)
    throw new BootstrapError(
      "Set OWNER_PASSWORD to a private password of at least 12 characters and at most 1024 bytes.",
    );
  const passwordHash = await hashOwnerPassword(password);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE public.owners IN SHARE ROW EXCLUSIVE MODE`;
    const existing = await tx.owner.findFirst();
    if (existing?.passwordHash)
      throw new BootstrapError("The owner is already configured.");
    if (existing) {
      if (id !== existing.id)
        throw new BootstrapError(
          "Set OWNER_ID to the imported allowlisted owner's UUID.",
        );
      await tx.owner.update({ where: { id }, data: { email, passwordHash } });
    } else {
      if (id)
        throw new BootstrapError(
          "OWNER_ID was supplied but the matching allowlist row has not been imported.",
        );
      await tx.owner.create({
        data: { id: randomUUID(), email, passwordHash },
      });
    }
  });
}
try {
  useDirectDatabase();
  await bootstrap();
  console.log("Shop owner configured.");
} catch (error) {
  console.error(
    error instanceof BootstrapError
      ? error.message
      : "Owner bootstrap failed. Verify the database connection and applied migrations.",
  );
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
