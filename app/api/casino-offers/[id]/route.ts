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
          error: "Invalid casino offer ID",
          message: "Casino offer ID must be a valid number",
        },
        { status: 400 }
      );
    }

    if (!db) {
      throw new Error("Database connection not available");
    }

    const offer = await db
      .select()
      .from(casinoOffers)
      .where(eq(casinoOffers.id, id))
      .limit(1);

    if (offer.length === 0) {
      return NextResponse.json(
        {
          error: "Casino offer not found",
          message: `No casino offer found with ID ${id}`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      id: offer[0].id,
      casinoId: offer[0].casinoId,
      offerName: offer[0].offerName,
      offerType: offer[0].offerType,
      expectedDeposit: offer[0].expectedDeposit,
      expectedBonus: offer[0].expectedBonus,
      sources: offer[0].sources,
      version: offer[0].version,
      createdAt: offer[0].createdAt?.toISOString() || null,
      updatedAt: offer[0].updatedAt?.toISOString() || null,
    });
  } catch (error) {
    console.error("Error fetching casino offer:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch casino offer",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

