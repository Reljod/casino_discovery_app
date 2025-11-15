import { NextRequest, NextResponse } from "next/server";
import {
  getLatestVersion,
  getPreviousVersion,
} from "@/lib/dashboard";
import { db } from "@/lib/db";
import { casinos, casinoOffers, casinoOffersRanking } from "@/lib/db/schema";
import { eq, asc, and, max, inArray } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const type = searchParams.get("type");
    const limitParam = searchParams.get("limit");
    const cursor = searchParams.get("cursor") || undefined;

    if (!type || (type !== "casinos" && type !== "offers")) {
      return NextResponse.json(
        {
          error: "Invalid type parameter",
          message: "Type must be either 'casinos' or 'offers'",
        },
        { status: 400 }
      );
    }

    const limit = limitParam ? parseInt(limitParam, 10) : 10;
    if (isNaN(limit) || limit <= 0 || limit > 1000) {
      return NextResponse.json(
        {
          error: "Invalid limit parameter",
          message: "Limit must be a number between 1 and 1000",
        },
        { status: 400 }
      );
    }

    if (!db) {
      throw new Error("Database connection not available");
    }

    const latestVersion = await getLatestVersion();
    const previousVersion = await getPreviousVersion();

    // Get latest ranking version and create a set of casino IDs that have rank=1 offers
    const maxRankingVersionResult = await db
      .select({ maxVersion: max(casinoOffersRanking.version) })
      .from(casinoOffersRanking);
    const latestRankingVersion = maxRankingVersionResult[0]?.maxVersion ?? 0;

    // Get all casino IDs that have rank=1 offers (for any state)
    const topRankedCasinoOffers = latestRankingVersion > 0
      ? await db
          .select({
            casinoOfferId: casinoOffersRanking.casinoOfferId,
            state: casinoOffersRanking.state,
          })
          .from(casinoOffersRanking)
          .where(
            and(
              eq(casinoOffersRanking.version, latestRankingVersion),
              eq(casinoOffersRanking.rank, 1)
            )
          )
      : [];

    // Get casino IDs for top-ranked offers
    const topRankedOfferIds = Array.from(new Set(topRankedCasinoOffers.map((r) => r.casinoOfferId)));
    const topRankedCasinoIds = topRankedOfferIds.length > 0
      ? await db
          .select({
            casinoId: casinoOffers.casinoId,
          })
          .from(casinoOffers)
          .where(inArray(casinoOffers.id, topRankedOfferIds))
      : [];

    const casinosWithGoodOffers = new Set(topRankedCasinoIds.map((c) => c.casinoId));

    // Create a map of offer ID -> isTopRanked for offers
    const offerRankMap = new Map<number, boolean>();
    if (latestRankingVersion > 0) {
      const offerRankings = await db
        .select({
          casinoOfferId: casinoOffersRanking.casinoOfferId,
          rank: casinoOffersRanking.rank,
          state: casinoOffersRanking.state,
        })
        .from(casinoOffersRanking)
        .where(eq(casinoOffersRanking.version, latestRankingVersion));

      // Get casino state for each offer to match rankings correctly
      const offersWithState = await db
        .select({
          id: casinoOffers.id,
          casinoId: casinoOffers.casinoId,
          casinoState: casinos.state,
        })
        .from(casinoOffers)
        .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id));

      const offerStateMap = new Map(
        offersWithState.map((o) => [o.id, o.casinoState])
      );

      for (const ranking of offerRankings) {
        const offerState = offerStateMap.get(ranking.casinoOfferId);
        if (offerState && ranking.state === offerState && ranking.rank === 1) {
          offerRankMap.set(ranking.casinoOfferId, true);
        }
      }
    }

    if (type === "casinos") {
      // Fetch all version 0 (previous version) casinos first
      const version0Casinos = await db
        .select({
          id: casinos.id,
          name: casinos.name,
          state: casinos.state,
          version: casinos.version,
          createdAt: casinos.createdAt,
        })
        .from(casinos)
        .where(eq(casinos.version, previousVersion))
        .orderBy(asc(casinos.name));

      // Fetch all version 1 (latest version) casinos
      const version1Casinos = await db
        .select({
          id: casinos.id,
          name: casinos.name,
          state: casinos.state,
          version: casinos.version,
          createdAt: casinos.createdAt,
        })
        .from(casinos)
        .where(eq(casinos.version, latestVersion))
        .orderBy(asc(casinos.name));

      // Create a lookup set for version 0 casinos (match on state + name)
      const version0Lookup = new Set<string>();
      for (const casino of version0Casinos) {
        const key = `${casino.state}|${casino.name}`;
        version0Lookup.add(key);
      }

      // Filter version 1 casinos to only include those that don't exist in version 0
      const newVersion1Casinos = version1Casinos.filter((casino) => {
        const key = `${casino.state}|${casino.name}`;
        return !version0Lookup.has(key);
      });

      // Combine: all version 0 items + filtered version 1 items (new only)
      const allCasinos = [...version0Casinos, ...newVersion1Casinos];

      // Apply cursor-based pagination if provided
      let results = allCasinos;
      if (cursor) {
        const cursorIndex = allCasinos.findIndex((casino) => casino.name === cursor);
        if (cursorIndex >= 0) {
          results = allCasinos.slice(cursorIndex + 1);
        } else {
          // If cursor not found, find first item with name > cursor
          results = allCasinos.filter((casino) => casino.name > cursor);
        }
      }

      // Sort by name to ensure consistent ordering
      results.sort((a, b) => a.name.localeCompare(b.name));

      const hasMore = results.length > limit;
      const items = hasMore ? results.slice(0, limit) : results;

      const lastItem = items.length > 0 ? items[items.length - 1] : null;
      const nextCursor = hasMore && lastItem ? lastItem.name : null;

      return NextResponse.json({
        items: items.map((item) => ({
          id: item.id,
          name: item.name,
          state: item.state,
          version: item.version,
          createdAt: item.createdAt?.toISOString() || null,
          hasGoodOffer: casinosWithGoodOffers.has(item.id),
        })),
        nextCursor,
      });
    } else {
      // Fetch all version 0 (previous version) offers first
      const version0Offers = await db
        .select({
          id: casinoOffers.id,
          offerName: casinoOffers.offerName,
          offerType: casinoOffers.offerType,
          expectedDeposit: casinoOffers.expectedDeposit,
          expectedBonus: casinoOffers.expectedBonus,
          version: casinoOffers.version,
          createdAt: casinoOffers.createdAt,
          casinoName: casinos.name,
        })
        .from(casinoOffers)
        .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
        .where(eq(casinoOffers.version, previousVersion))
        .orderBy(asc(casinos.name));

      // Fetch all version 1 (latest version) offers
      const version1Offers = await db
        .select({
          id: casinoOffers.id,
          offerName: casinoOffers.offerName,
          offerType: casinoOffers.offerType,
          expectedDeposit: casinoOffers.expectedDeposit,
          expectedBonus: casinoOffers.expectedBonus,
          version: casinoOffers.version,
          createdAt: casinoOffers.createdAt,
          casinoName: casinos.name,
        })
        .from(casinoOffers)
        .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
        .where(eq(casinoOffers.version, latestVersion))
        .orderBy(asc(casinos.name));

      // Create a lookup set for version 0 offers (match on offerName)
      const version0Lookup = new Set<string>();
      for (const offer of version0Offers) {
        version0Lookup.add(offer.offerName);
      }

      // Filter version 1 offers to only include those that don't exist in version 0
      const newVersion1Offers = version1Offers.filter((offer) => {
        return !version0Lookup.has(offer.offerName);
      });

      // Combine: all version 0 items + filtered version 1 items (new only)
      const allOffers = [...version0Offers, ...newVersion1Offers];

      // Sort by casinoName first, then offerName to ensure consistent ordering
      allOffers.sort((a, b) => {
        const casinoCompare = a.casinoName.localeCompare(b.casinoName);
        if (casinoCompare !== 0) return casinoCompare;
        return a.offerName.localeCompare(b.offerName);
      });

      // Apply cursor-based pagination if provided
      let results = allOffers;
      if (cursor) {
        // Cursor format: "casinoName|offerName"
        const [cursorCasinoName, cursorOfferName] = cursor.split("|");
        const cursorIndex = allOffers.findIndex(
          (offer) => offer.casinoName === cursorCasinoName && offer.offerName === cursorOfferName
        );
        if (cursorIndex >= 0) {
          results = allOffers.slice(cursorIndex + 1);
        } else {
          // If cursor not found, find first item that comes after cursor
          results = allOffers.filter((offer) => {
            const casinoCompare = offer.casinoName.localeCompare(cursorCasinoName);
            if (casinoCompare > 0) return true;
            if (casinoCompare < 0) return false;
            return offer.offerName > cursorOfferName;
          });
        }
      }

      const hasMore = results.length > limit;
      const items = hasMore ? results.slice(0, limit) : results;

      const lastItem = items.length > 0 ? items[items.length - 1] : null;
      const nextCursor = hasMore && lastItem ? `${lastItem.casinoName}|${lastItem.offerName}` : null;

      return NextResponse.json({
        items: items.map((item) => ({
          id: item.id,
          offerName: item.offerName,
          offerType: item.offerType,
          expectedDeposit: item.expectedDeposit,
          expectedBonus: item.expectedBonus,
          version: item.version,
          createdAt: item.createdAt?.toISOString() || null,
          casinoName: item.casinoName,
          isGoodOffer: offerRankMap.get(item.id) ?? false,
        })),
        nextCursor,
      });
    }
  } catch (error) {
    console.error("Error fetching data:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch data",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

