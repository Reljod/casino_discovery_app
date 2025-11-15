import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const casinos = pgTable("casinos", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type"), // e.g., "Commercial Casino", "Racino", "Tribal Casino", "Online Casino", etc.
  state: text("state").notNull(), // NJ, MI, PA, WV
  sourceUrl: text("source_url"), // URL of the source where this casino information was found
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

