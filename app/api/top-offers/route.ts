import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { casinoOffersRanking, casinoOffers, casinos } from "@/lib/db/schema";
import { eq, and, asc, max } from "drizzle-orm";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const state = searchParams.get("state");

    if (!db) {
      throw new Error("Database connection not available");
    }

    // Get the latest version from rankings
    const maxVersionResult = await db
      .select({ maxVersion: max(casinoOffersRanking.version) })
      .from(casinoOffersRanking);

    const latestVersion = maxVersionResult[0]?.maxVersion ?? 0;

    // Build where conditions
    const conditions = [eq(casinoOffersRanking.version, latestVersion)];
    if (state && state !== "all") {
      conditions.push(eq(casinoOffersRanking.state, state));
    }

    // Build query with joins
    const results = await db
      .select({
        rank: casinoOffersRanking.rank,
        state: casinoOffersRanking.state,
        casinoName: casinos.name,
        offerName: casinoOffers.offerName,
        details: casinoOffersRanking.reasoning,
        casinoOfferId: casinoOffersRanking.casinoOfferId,
      })
      .from(casinoOffersRanking)
      .innerJoin(
        casinoOffers,
        eq(casinoOffersRanking.casinoOfferId, casinoOffers.id)
      )
      .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
      .where(and(...conditions))
      .orderBy(asc(casinoOffersRanking.rank), asc(casinoOffersRanking.state));

    return NextResponse.json({
      items: results,
    });
  } catch (error) {
    console.error("Error fetching top offers:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch top offers",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

