import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Example schema - can be expanded based on requirements
export const casinos = pgTable("casinos", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

