import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { casinoOffers } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: idParam } = await params;
    const id = parseInt(idParam, 10);

    if (isNaN(id)) {
      return NextResponse.json(
        {
          error: "Invalid casino ID",
          message: "Casino ID must be a valid number",
        },
        { status: 400 }
      );
    }

    if (!db) {
      throw new Error("Database connection not available");
    }

    const offers = await db
      .select()
      .from(casinoOffers)
      .where(eq(casinoOffers.casinoId, id))
      .orderBy(casinoOffers.createdAt);

    return NextResponse.json({
      items: offers.map((offer) => ({
        id: offer.id,
        casinoId: offer.casinoId,
        offerName: offer.offerName,
        offerType: offer.offerType,
        expectedDeposit: offer.expectedDeposit,
        expectedBonus: offer.expectedBonus,
        sources: offer.sources,
        version: offer.version,
        createdAt: offer.createdAt?.toISOString() || null,
        updatedAt: offer.updatedAt?.toISOString() || null,
      })),
    });
  } catch (error) {
    console.error("Error fetching casino offers:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch casino offers",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

