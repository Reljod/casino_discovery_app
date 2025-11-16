import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { casinoOffers, casinos } from "@/lib/db/schema";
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

    // First get the offer to get the casinoId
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

    // Then get the casino
    const casino = await db
      .select()
      .from(casinos)
      .where(eq(casinos.id, offer[0].casinoId))
      .limit(1);

    if (casino.length === 0) {
      return NextResponse.json(
        {
          error: "Casino not found",
          message: `No casino found for offer ID ${id}`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      id: casino[0].id,
      name: casino[0].name,
      type: casino[0].type,
      state: casino[0].state,
      code: casino[0].code,
      sourceUrls: casino[0].sourceUrls,
      version: casino[0].version,
      createdAt: casino[0].createdAt?.toISOString() || null,
      updatedAt: casino[0].updatedAt?.toISOString() || null,
    });
  } catch (error) {
    console.error("Error fetching casino for offer:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch casino",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

