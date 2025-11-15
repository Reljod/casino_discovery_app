import { NextRequest, NextResponse } from "next/server";
import {
  getRecentCasinos,
  getRecentCasinoOffers,
} from "@/lib/dashboard";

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

    const limit = limitParam ? parseInt(limitParam, 10) : 20;
    if (isNaN(limit) || limit <= 0 || limit > 100) {
      return NextResponse.json(
        {
          error: "Invalid limit parameter",
          message: "Limit must be a number between 1 and 100",
        },
        { status: 400 }
      );
    }

    if (type === "casinos") {
      const result = await getRecentCasinos(limit, cursor);
      return NextResponse.json({
        items: result.items.map((item) => ({
          id: item.id,
          name: item.name,
          state: item.state,
          createdAt: item.createdAt?.toISOString() || null,
        })),
        nextCursor: result.nextCursor,
      });
    } else {
      const result = await getRecentCasinoOffers(limit, cursor);
      return NextResponse.json({
        items: result.items.map((item) => ({
          id: item.id,
          offerName: item.offerName,
          casinoId: item.casinoId,
          casinoName: item.casinoName,
          createdAt: item.createdAt?.toISOString() || null,
        })),
        nextCursor: result.nextCursor,
      });
    }
  } catch (error) {
    console.error("Error fetching recent activities:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch recent activities",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

