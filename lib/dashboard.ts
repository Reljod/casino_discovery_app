import { db } from "./db";
import { casinos, casinoOffers } from "./db/schema";
import { eq, and, max, sql, count } from "drizzle-orm";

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

