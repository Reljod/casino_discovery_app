import { NextRequest, NextResponse } from "next/server";
import {
  getStateLevelStats,
  getLatestVersion,
  getPreviousVersion,
  getMissingCasinosByState,
  getMissingCasinoOffersByState,
} from "@/lib/dashboard";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const versionParam = searchParams.get("version") || "latest";
    const includePrevious = searchParams.get("includePrevious") === "true";

    // Determine which version to fetch
    let targetVersion: number;
    if (versionParam === "latest") {
      targetVersion = await getLatestVersion();
    } else {
      const parsedVersion = parseInt(versionParam, 10);
      if (isNaN(parsedVersion)) {
        return NextResponse.json(
          {
            error: "Invalid version parameter",
            message: "Version must be 'latest' or a valid number",
          },
          { status: 400 }
        );
      }
      targetVersion = parsedVersion;
    }

    // Get state-level statistics for latest version
    let stats = await getStateLevelStats(targetVersion);

    // If requested, also get previous version stats for comparison
    let previousStats: typeof stats | undefined;
    let prevVersion: number | undefined;
    let missingCasinosByState: Map<string, number> | undefined;
    let missingOffersByState: Map<string, number> | undefined;
    if (includePrevious) {
      prevVersion = await getPreviousVersion();
      if (prevVersion >= 0 && prevVersion < targetVersion) {
        previousStats = await getStateLevelStats(prevVersion);
        missingCasinosByState = await getMissingCasinosByState(targetVersion, prevVersion);
        missingOffersByState = await getMissingCasinoOffersByState(targetVersion, prevVersion);
        
        // Add missing casinos and offers count to stats
        stats = stats.map((stat) => ({
          ...stat,
          missingCasinos: missingCasinosByState?.get(stat.state) ?? 0,
          missingOffers: missingOffersByState?.get(stat.state) ?? 0,
        }));
      }
    }

    return NextResponse.json({
      version: targetVersion,
      previousVersion: prevVersion,
      states: stats,
      previousStates: previousStats,
    });
  } catch (error) {
    console.error("Error fetching state-level stats:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch state-level statistics",
        message:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}

