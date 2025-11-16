import { db } from "./db";
import { casinos, casinoOffers, cronRuns } from "./db/schema";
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
  missingCasinos?: number;
  missingOffers?: number;
}

/**
 * Gets the latest version number from the cron_runs table
 * Only returns completed runs to ensure dashboard only shows successful pipeline executions
 */
export async function getLatestVersion(): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const result = await db
    .select({ maxVersion: max(cronRuns.version) })
    .from(cronRuns)
    .where(eq(cronRuns.status, "completed"));

  return result[0]?.maxVersion ?? 1;
}

/**
 * Gets the previous version number
 * Returns 0 as a fixed value for "previous" version
 */
export async function getPreviousVersion(): Promise<number> {
  return 0;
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
 * Gets count of missing casinos per state (casinos that exist in current version but not in previous version)
 * Casinos are matched by name
 * Returns a map of state code -> missing count
 */
export async function getMissingCasinosByState(
  currentVersion: number,
  previousVersion: number
): Promise<Map<string, number>> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const missingByState = new Map<string, number>();

  if (previousVersion < 0 || previousVersion >= currentVersion) {
    return missingByState;
  }

  // Get all casinos from previous version
  const previousCasinos = await db
    .select({
      state: casinos.state,
      name: casinos.name,
    })
    .from(casinos)
    .where(eq(casinos.version, previousVersion));

  // Get all casinos from current version
  const currentCasinos = await db
    .select({
      state: casinos.state,
      name: casinos.name,
    })
    .from(casinos)
    .where(eq(casinos.version, currentVersion));

  if (currentCasinos.length === 0) {
    return missingByState;
  }

  // Create a lookup set for previous version casinos grouped by state
  // Map<state, Set<casinoName>>
  const previousLookupByState = new Map<string, Set<string>>();
  for (const casino of previousCasinos) {
    if (!previousLookupByState.has(casino.state)) {
      previousLookupByState.set(casino.state, new Set());
    }
    previousLookupByState.get(casino.state)!.add(casino.name);
  }

  // Group current casinos by state and count missing ones
  // For each casino in current version, check if it exists in previous version
  // If a casino from current doesn't exist in previous, it's missing (new)
  const currentByState = new Map<string, Set<string>>();
  for (const casino of currentCasinos) {
    if (!currentByState.has(casino.state)) {
      currentByState.set(casino.state, new Set());
    }
    currentByState.get(casino.state)!.add(casino.name);
  }

  // Count missing casinos per state
  // Check each casino from current version against previous version
  for (const [state, currentSet] of currentByState) {
    const previousSet = previousLookupByState.get(state) || new Set();
    let missingCount = 0;
    // Check each casino from current version against previous version
    for (const casinoName of currentSet) {
      // If casino from current doesn't exist in previous, it's missing (new)
      if (!previousSet.has(casinoName)) {
        missingCount++;
      }
    }
    // Include all states, even if missingCount is 0
    missingByState.set(state, missingCount);
  }

  return missingByState;
}

/**
 * Gets count of casinos that exist in current version but not in previous version
 * Casinos are matched by name
 */
export async function getMissingCasinosCount(
  currentVersion: number,
  previousVersion: number
): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  if (previousVersion < 0 || previousVersion >= currentVersion) {
    return 0;
  }

  // Get all casinos from previous version
  const previousCasinos = await db
    .select({
      name: casinos.name,
    })
    .from(casinos)
    .where(eq(casinos.version, previousVersion));

  // Get all casinos from current version
  const currentCasinos = await db
    .select({
      name: casinos.name,
    })
    .from(casinos)
    .where(eq(casinos.version, currentVersion));

  if (currentCasinos.length === 0) {
    return 0;
  }

  // Create a lookup set for previous version casinos (by name)
  const previousLookup = new Set<string>();
  for (const casino of previousCasinos) {
    previousLookup.add(casino.name);
  }

  // Count unique casinos from current that don't exist in previous
  // Deduplicate current casinos by name
  const currentLookup = new Set<string>();
  for (const casino of currentCasinos) {
    currentLookup.add(casino.name);
  }

  // Count missing casinos (casinos in current that don't exist in previous)
  let missingCount = 0;
  for (const casinoName of currentLookup) {
    if (!previousLookup.has(casinoName)) {
      missingCount++;
    }
  }

  return missingCount;
}

/**
 * Gets count of missing casino offers per state (offers that exist in current version but not in previous version)
 * Offers are matched by offerName
 * Returns a map of state code -> missing count
 */
export async function getMissingCasinoOffersByState(
  currentVersion: number,
  previousVersion: number
): Promise<Map<string, number>> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const missingByState = new Map<string, number>();

  if (previousVersion < 0 || previousVersion >= currentVersion) {
    return missingByState;
  }

  // Get all offers from previous version with casino state info
  const previousOffers = await db
    .select({
      offerName: casinoOffers.offerName,
      state: casinos.state,
    })
    .from(casinoOffers)
    .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
    .where(eq(casinoOffers.version, previousVersion));

  // Get all offers from current version with casino state info
  const currentOffers = await db
    .select({
      offerName: casinoOffers.offerName,
      state: casinos.state,
    })
    .from(casinoOffers)
    .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
    .where(eq(casinoOffers.version, currentVersion));

  if (currentOffers.length === 0) {
    return missingByState;
  }

  // Create a lookup set for previous version offers grouped by state
  // Map<state, Set<offerName>>
  const previousLookupByState = new Map<string, Set<string>>();
  for (const offer of previousOffers) {
    if (!previousLookupByState.has(offer.state)) {
      previousLookupByState.set(offer.state, new Set());
    }
    previousLookupByState.get(offer.state)!.add(offer.offerName);
  }

  // Group current offers by state and count missing ones
  // For each offer in current version, check if it exists in previous version
  // If an offer from current doesn't exist in previous, it's missing (new)
  const currentByState = new Map<string, Set<string>>();
  for (const offer of currentOffers) {
    if (!currentByState.has(offer.state)) {
      currentByState.set(offer.state, new Set());
    }
    currentByState.get(offer.state)!.add(offer.offerName);
  }

  // Count missing offers per state
  // Check each offer from current version against previous version
  for (const [state, currentSet] of currentByState) {
    const previousSet = previousLookupByState.get(state) || new Set();
    let missingCount = 0;
    // Check each offer from current version against previous version
    for (const offerName of currentSet) {
      // If offer from current doesn't exist in previous, it's missing (new)
      if (!previousSet.has(offerName)) {
        missingCount++;
      }
    }
    // Include all states, even if missingCount is 0
    missingByState.set(state, missingCount);
  }

  return missingByState;
}

/**
 * Gets count of casino offers that exist in current version but not in previous version
 * Offers are matched by offerName
 */
export async function getMissingCasinoOffersCount(
  currentVersion: number,
  previousVersion: number
): Promise<number> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  if (previousVersion < 0 || previousVersion >= currentVersion) {
    return 0;
  }

  // Get all offers from previous version
  const previousOffers = await db
    .select({
      offerName: casinoOffers.offerName,
    })
    .from(casinoOffers)
    .where(eq(casinoOffers.version, previousVersion));

  // Get all offers from current version
  const currentOffers = await db
    .select({
      offerName: casinoOffers.offerName,
    })
    .from(casinoOffers)
    .where(eq(casinoOffers.version, currentVersion));

  if (currentOffers.length === 0) {
    return 0;
  }

  // Create a lookup set for previous version offers (by offerName)
  const previousLookup = new Set<string>();
  for (const offer of previousOffers) {
    previousLookup.add(offer.offerName);
  }

  // Count unique offers from current that don't exist in previous
  // Deduplicate current offers by offerName
  const currentLookup = new Set<string>();
  for (const offer of currentOffers) {
    currentLookup.add(offer.offerName);
  }

  // Count missing offers (offers in current that don't exist in previous)
  let missingCount = 0;
  for (const offerName of currentLookup) {
    if (!previousLookup.has(offerName)) {
      missingCount++;
    }
  }

  return missingCount;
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

