import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const casinos = pgTable("casinos", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type"), // e.g., "Commercial Casino", "Racino", "Tribal Casino", "Online Casino", etc.
  state: text("state").notNull(), // NJ, MI, PA, WV
  code: text("code"), // Unique casino code with state (e.g., "CP-NJ", "B-MI")
  sourceUrls: text("source_urls").array(), // Array of URLs from different sources where this casino information was found
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

