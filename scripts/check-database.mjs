import "dotenv/config";
import { checkDatabase, closeDatabase } from "../src/server/commerce/db.server.ts";

try {
  await checkDatabase();
  console.log("Runtime database and required catalogue, owner and media schema are ready.");
} catch (error) {
  console.error("Database check failed.", error.code || error.name);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
