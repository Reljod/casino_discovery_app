import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const casinos = pgTable("casinos", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type"), // e.g., "Commercial Casino", "Racino", "Tribal Casino", "Online Casino", etc.
  state: text("state").notNull(), // NJ, MI, PA, WV
  code: text("code"), // Unique casino code with state (e.g., "CP-NJ", "B-MI")
  sourceUrls: text("source_urls").array(), // Array of URLs from different sources where this casino information was found
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const casinoOffers = pgTable("casino_offers", {
  id: serial("id").primaryKey(),
  casinoId: integer("casino_id").notNull().references(() => casinos.id),
  offerName: text("offer_name").notNull(),
  offerType: text("offer_type"),
  expectedDeposit: integer("expected_deposit"),
  expectedBonus: integer("expected_bonus"),
  sources: text("sources").array(), // Array of URLs from different sources where this offer information was found
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const casinosRelations = relations(casinos, ({ many }) => ({
  offers: many(casinoOffers),
}));

export const casinoOffersRelations = relations(casinoOffers, ({ one, many }) => ({
  casino: one(casinos, {
    fields: [casinoOffers.casinoId],
    references: [casinos.id],
  }),
  rankings: many(casinoOffersRanking),
}));

export const casinoOffersRanking = pgTable("casino_offers_ranking", {
  id: serial("id").primaryKey(),
  casinoOfferId: integer("casino_offer_id").notNull().references(() => casinoOffers.id),
  state: text("state").notNull(),
  rank: integer("rank").notNull(),
  reasoning: text("reasoning"),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const casinoOffersRankingRelations = relations(casinoOffersRanking, ({ one }) => ({
  casinoOffer: one(casinoOffers, {
    fields: [casinoOffersRanking.casinoOfferId],
    references: [casinoOffers.id],
  }),
}));

export const cronRuns = pgTable("cron_runs", {
  id: serial("id").primaryKey(),
  version: integer("version").notNull(),
  startedAt: timestamp("started_at").defaultNow(),
  completedAt: timestamp("completed_at"),
  status: text("status"), // e.g., "running", "completed", "failed"
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

