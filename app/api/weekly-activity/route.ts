import { NextRequest, NextResponse } from "next/server";
import {
  getLatestVersion,
  getPreviousVersion,
} from "@/lib/dashboard";
import { db } from "@/lib/db";
import { casinos, casinoOffers } from "@/lib/db/schema";
import { eq, or, asc, and, gt } from "drizzle-orm";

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

    if (type === "casinos") {
      // Fetch casinos from both latest and previous versions, sorted by name
      const query = db
        .select({
          id: casinos.id,
          name: casinos.name,
          state: casinos.state,
          version: casinos.version,
          createdAt: casinos.createdAt,
        })
        .from(casinos)
        .where(or(eq(casinos.version, latestVersion), eq(casinos.version, previousVersion)));

      let results;
      if (cursor) {
        // For cursor-based pagination, we'll use name as cursor since we're sorting by name
        const cursorName = cursor;
        results = await db
          .select({
            id: casinos.id,
            name: casinos.name,
            state: casinos.state,
            version: casinos.version,
            createdAt: casinos.createdAt,
          })
          .from(casinos)
          .where(
            and(
              or(eq(casinos.version, latestVersion), eq(casinos.version, previousVersion)),
              gt(casinos.name, cursorName)
            )
          )
          .orderBy(asc(casinos.name))
          .limit(limit + 1);
      } else {
        results = await query.orderBy(asc(casinos.name)).limit(limit + 1);
      }

      // Remove duplicates based on state, name, and createdAt
      // Prioritize old version (keep previous version when duplicates exist)
      const seen = new Map<string, typeof results[0]>();
      for (const item of results) {
        const key = `${item.state}|${item.name}|${item.createdAt?.toISOString() || ''}`;
        const existing = seen.get(key);
        if (!existing || item.version < existing.version) {
          seen.set(key, item);
        }
      }
      const deduplicatedResults = Array.from(seen.values());
      
      // Sort by name (version sorting is handled by deduplication - old versions are kept)
      deduplicatedResults.sort((a, b) => {
        return a.name.localeCompare(b.name);
      });

      const hasMore = deduplicatedResults.length > limit;
      const items = hasMore ? deduplicatedResults.slice(0, limit) : deduplicatedResults;

      const lastItem = items.length > 0 ? items[items.length - 1] : null;
      const nextCursor = hasMore && lastItem ? lastItem.name : null;

      return NextResponse.json({
        items: items.map((item) => ({
          id: item.id,
          name: item.name,
          state: item.state,
          version: item.version,
          createdAt: item.createdAt?.toISOString() || null,
        })),
        nextCursor,
      });
    } else {
      // For offers, fetch from both latest and previous versions, sorted by offer name
      const query = db
        .select({
          id: casinoOffers.id,
          offerName: casinoOffers.offerName,
          offerType: casinoOffers.offerType,
          expectedDeposit: casinoOffers.expectedDeposit,
          expectedBonus: casinoOffers.expectedBonus,
          version: casinoOffers.version,
          createdAt: casinoOffers.createdAt,
        })
        .from(casinoOffers)
        .where(
          or(eq(casinoOffers.version, latestVersion), eq(casinoOffers.version, previousVersion))
        );

      let results;
      if (cursor) {
        const cursorName = cursor;
        results = await db
          .select({
            id: casinoOffers.id,
            offerName: casinoOffers.offerName,
            offerType: casinoOffers.offerType,
            expectedDeposit: casinoOffers.expectedDeposit,
            expectedBonus: casinoOffers.expectedBonus,
            version: casinoOffers.version,
            createdAt: casinoOffers.createdAt,
          })
          .from(casinoOffers)
          .where(
            and(
              or(
                eq(casinoOffers.version, latestVersion),
                eq(casinoOffers.version, previousVersion)
              ),
              gt(casinoOffers.offerName, cursorName)
            )
          )
          .orderBy(asc(casinoOffers.offerName))
          .limit(limit + 1);
      } else {
        results = await query.orderBy(asc(casinoOffers.offerName)).limit(limit + 1);
      }

      // Remove duplicates based on offerName and createdAt
      // Prioritize old version (keep previous version when duplicates exist)
      const seen = new Map<string, typeof results[0]>();
      for (const item of results) {
        const key = `${item.offerName}|${item.createdAt?.toISOString() || ''}`;
        const existing = seen.get(key);
        if (!existing || item.version < existing.version) {
          seen.set(key, item);
        }
      }
      const deduplicatedResults = Array.from(seen.values());
      
      // Sort by offerName (version sorting is handled by deduplication - old versions are kept)
      deduplicatedResults.sort((a, b) => {
        return a.offerName.localeCompare(b.offerName);
      });

      const hasMore = deduplicatedResults.length > limit;
      const items = hasMore ? deduplicatedResults.slice(0, limit) : deduplicatedResults;

      const lastItem = items.length > 0 ? items[items.length - 1] : null;
      const nextCursor = hasMore && lastItem ? lastItem.offerName : null;

      return NextResponse.json({
        items: items.map((item) => ({
          id: item.id,
          offerName: item.offerName,
          offerType: item.offerType,
          expectedDeposit: item.expectedDeposit,
          expectedBonus: item.expectedBonus,
          version: item.version,
          createdAt: item.createdAt?.toISOString() || null,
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

