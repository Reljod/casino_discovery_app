import { db } from "./db";
import { casinos, casinoOffers } from "./db/schema";
import { eq, and, max, sql, count, lt, desc } from "drizzle-orm";

export interface DashboardStats {
  version: number;
  totalCasinos: number;
  totalStates: number;
  totalPromotions: number;
}

export interface DashboardFilters {
  state?: string;
  casinoId?: number;
}

export interface StateLevelStats {
  state: string;
  casinoCount: number;
  offerCount: number;
}

/**
 * Gets the latest version number from the casinos table
 */
export async function getLatestVersion(): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const result = await db
    .select({ maxVersion: max(casinos.version) })
    .from(casinos);

  return result[0]?.maxVersion ?? 0;
}

/**
 * Gets the previous version number (latest - 1)
 * Returns 0 if no previous version exists
 */
export async function getPreviousVersion(): Promise<number> {
  const latest = await getLatestVersion();
  return Math.max(0, latest - 1);
}

/**
 * Gets total number of casinos for a given version, optionally filtered by state
 */
export async function getTotalCasinos(
  version: number,
  state?: string
): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const conditions = [eq(casinos.version, version)];
  if (state) {
    conditions.push(eq(casinos.state, state));
  }

  const result = await db
    .select({ count: count() })
    .from(casinos)
    .where(and(...conditions));

  return result[0]?.count ?? 0;
}

/**
 * Gets total number of unique states for a given version
 */
export async function getTotalStates(version: number): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const result = await db
    .select({ count: sql<number>`COUNT(DISTINCT ${casinos.state})` })
    .from(casinos)
    .where(eq(casinos.version, version));

  return Number(result[0]?.count ?? 0);
}

/**
 * Gets total number of promotions for a given version, optionally filtered by state or casinoId
 */
export async function getTotalPromotions(
  version: number,
  filters?: DashboardFilters
): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const conditions = [eq(casinoOffers.version, version)];

  // If filtering by casinoId, add that condition
  if (filters?.casinoId) {
    conditions.push(eq(casinoOffers.casinoId, filters.casinoId));
  }

  // If filtering by state, we need to join with casinos table
  if (filters?.state) {
    const result = await db
      .select({ count: count() })
      .from(casinoOffers)
      .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
      .where(
        and(
          eq(casinoOffers.version, version),
          eq(casinos.state, filters.state)
        )
      );

    return result[0]?.count ?? 0;
  }

  // No state filter, just count promotions
  const result = await db
    .select({ count: count() })
    .from(casinoOffers)
    .where(and(...conditions));

  return result[0]?.count ?? 0;
}

/**
 * Gets all dashboard statistics for a given version with optional filters
 */
export async function getDashboardStats(
  version: number,
  filters?: DashboardFilters
): Promise<DashboardStats> {
  const [totalCasinos, totalStates, totalPromotions] = await Promise.all([
    getTotalCasinos(version, filters?.state),
    getTotalStates(version),
    getTotalPromotions(version, filters),
  ]);

  return {
    version,
    totalCasinos,
    totalStates,
    totalPromotions,
  };
}

/**
 * Gets state-level statistics (casino count and offer count) for all states for a given version
 * Returns statistics for all 50 US states, with 0 counts for states not in the database
 */
export async function getStateLevelStats(
  version: number
): Promise<StateLevelStats[]> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  // Get casino counts grouped by state
  const casinoCounts = await db
    .select({
      state: casinos.state,
      count: count(),
    })
    .from(casinos)
    .where(eq(casinos.version, version))
    .groupBy(casinos.state);

  // Get offer counts grouped by state (requires join with casinos)
  const offerCounts = await db
    .select({
      state: casinos.state,
      count: count(),
    })
    .from(casinoOffers)
    .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
    .where(
      and(
        eq(casinoOffers.version, version),
        eq(casinos.version, version)
      )
    )
    .groupBy(casinos.state);

  // Create maps for quick lookup
  const casinoMap = new Map<string, number>();
  const offerMap = new Map<string, number>();

  casinoCounts.forEach((row) => {
    casinoMap.set(row.state, Number(row.count));
  });

  offerCounts.forEach((row) => {
    offerMap.set(row.state, Number(row.count));
  });

  // List of all 50 US states (abbreviations)
  const allStates = [
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
    "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
    "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
    "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
    "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
  ];

  // Return statistics for all states
  return allStates.map((state) => ({
    state,
    casinoCount: casinoMap.get(state) ?? 0,
    offerCount: offerMap.get(state) ?? 0,
  }));
}

export interface RecentCasino {
  id: number;
  name: string;
  state: string;
  createdAt: Date | null;
}

export interface RecentCasinoOffer {
  id: number;
  offerName: string;
  casinoId: number;
  casinoName: string;
  createdAt: Date | null;
}

/**
 * Gets recent casinos ordered by created_at DESC with cursor-based pagination
 */
export async function getRecentCasinos(
  limit: number = 20,
  cursor?: string
): Promise<{ items: RecentCasino[]; nextCursor: string | null }> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const query = db
    .select({
      id: casinos.id,
      name: casinos.name,
      state: casinos.state,
      createdAt: casinos.createdAt,
    })
    .from(casinos);

  let results;
  if (cursor) {
    const cursorDate = new Date(cursor);
    results = await query
      .where(lt(casinos.createdAt, cursorDate))
      .orderBy(desc(casinos.createdAt))
      .limit(limit + 1);
  } else {
    results = await query
      .orderBy(desc(casinos.createdAt))
      .limit(limit + 1);
  }

  const hasMore = results.length > limit;
  const items = hasMore ? results.slice(0, limit) : results;

  const lastItem = items.length > 0 ? items[items.length - 1] : null;
  const nextCursor =
    hasMore && lastItem && lastItem.createdAt
      ? lastItem.createdAt.toISOString()
      : null;

  return {
    items,
    nextCursor,
  };
}

/**
 * Gets recent casino offers ordered by created_at DESC with cursor-based pagination
 */
export async function getRecentCasinoOffers(
  limit: number = 20,
  cursor?: string
): Promise<{ items: RecentCasinoOffer[]; nextCursor: string | null }> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const query = db
    .select({
      id: casinoOffers.id,
      offerName: casinoOffers.offerName,
      casinoId: casinoOffers.casinoId,
      casinoName: casinos.name,
      createdAt: casinoOffers.createdAt,
    })
    .from(casinoOffers)
    .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id));

  let results;
  if (cursor) {
    const cursorDate = new Date(cursor);
    results = await query
      .where(lt(casinoOffers.createdAt, cursorDate))
      .orderBy(desc(casinoOffers.createdAt))
      .limit(limit + 1);
  } else {
    results = await query
      .orderBy(desc(casinoOffers.createdAt))
      .limit(limit + 1);
  }

  const hasMore = results.length > limit;
  const items = hasMore ? results.slice(0, limit) : results;

  const lastItem = items.length > 0 ? items[items.length - 1] : null;
  const nextCursor =
    hasMore && lastItem && lastItem.createdAt
      ? lastItem.createdAt.toISOString()
      : null;

  return {
    items,
    nextCursor,
  };
}

