import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL || "";

// Only create client if connection string is provided
let client: postgres.Sql | null = null;
if (connectionString) {
  // Disable prefetch as it is not supported for "Transaction" pool mode
  client = postgres(connectionString, { prepare: false });
}

export const db = client ? drizzle(client, { schema }) : null;

