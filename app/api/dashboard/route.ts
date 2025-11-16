import { NextRequest, NextResponse } from "next/server";
import {
  getDashboardStats,
  getLatestVersion,
  getPreviousVersion,
  getMissingCasinosCount,
  getMissingCasinoOffersCount,
  DashboardFilters,
} from "@/lib/dashboard";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const versionParam = searchParams.get("version") || "latest";
    const stateParam = searchParams.get("state");
    const casinoIdParam = searchParams.get("casinoId");

    // Build filters object
    const filters: DashboardFilters = {};
    if (stateParam) {
      filters.state = stateParam;
    }
    if (casinoIdParam) {
      const casinoId = parseInt(casinoIdParam, 10);
      if (!isNaN(casinoId)) {
        filters.casinoId = casinoId;
      }
    }

    // Determine which version to fetch
    let targetVersion: number;
    if (versionParam === "previous") {
      targetVersion = await getPreviousVersion();
    } else {
      // Default to latest
      targetVersion = await getLatestVersion();
    }

    // Get stats for the requested version
    const stats = await getDashboardStats(targetVersion, filters);

    // If requesting latest, also fetch previous for comparison
    let previous: typeof stats | undefined;
    let missingCasinos: number | undefined;
    let missingCasinoOffers: number | undefined;
    if (versionParam === "latest") {
      const prevVersion = await getPreviousVersion();
      if (prevVersion >= 0 && prevVersion < targetVersion) {
        previous = await getDashboardStats(prevVersion, filters);
        missingCasinos = await getMissingCasinosCount(targetVersion, prevVersion);
        missingCasinoOffers = await getMissingCasinoOffersCount(targetVersion, prevVersion);
      }
    }

    return NextResponse.json({
      ...stats,
      ...(previous && { previous }),
      ...(missingCasinos !== undefined && { missingCasinos }),
      ...(missingCasinoOffers !== undefined && { missingCasinoOffers }),
    });
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch dashboard statistics",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

