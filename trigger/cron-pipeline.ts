import { logger, schedules, metadata } from "@trigger.dev/sdk/v3";
import { discoverCasinos } from "./discover-casinos";
import { discoverCasinoOffers } from "./fetch-casino-offers";
import { rankCasinoOffers } from "./rank-casino-offers";
import { db } from "../lib/db";
import { cronRuns } from "../lib/db/schema";
import { max, eq } from "drizzle-orm";

/**
 * Scheduled task that runs daily at 3AM UTC
 * Executes the casino discovery pipeline in sequence:
 * 1. Discover casinos
 * 2. Fetch casino offers
 * 3. Rank casino offers
 */
export const cronPipeline = schedules.task({
  id: "cron-pipeline",
  cron: "0 3 * * *", // Daily at 3:00 AM UTC
  run: async (payload) => {
    logger.log("Starting daily casino discovery pipeline", {
      scheduledTime: payload.timestamp,
      lastRun: payload.lastTimestamp,
    });

    if (!db) {
      throw new Error("Database connection not available");
    }

    // Get the latest completed version from cron_runs table
    const latestVersionResult = await db
      .select({ maxVersion: max(cronRuns.version) })
      .from(cronRuns)
      .where(eq(cronRuns.status, "completed"));
    
    const latestVersion = latestVersionResult[0]?.maxVersion ?? 0;
    const newVersion = latestVersion + 1;

    logger.log(`Calculated new version: ${newVersion} (latest completed: ${latestVersion})`, {
      latestVersion,
      newVersion,
    });

    metadata.set("status", "running").set("scheduledTime", payload.timestamp.toISOString()).set("version", newVersion);

    const startedAt = new Date();

    const results = {
      discoverCasinos: null as any,
      discoverCasinoOffers: null as any,
      rankCasinoOffers: null as any,
      errors: [] as string[],
    };

    // Step 1: Discover casinos
    logger.log("Step 1: Starting casino discovery");
    metadata.set("status", "discovering-casinos");

    try {
      const discoverResult = await discoverCasinos.triggerAndWait({});
      if (discoverResult.ok) {
        results.discoverCasinos = discoverResult.output;
        logger.log("Step 1 completed: Casino discovery successful", {
          summary: discoverResult.output,
        });
      } else {
        const errorMsg = `Casino discovery failed: ${discoverResult.error}`;
        results.errors.push(errorMsg);
        logger.error(errorMsg, { error: discoverResult.error });
        metadata.set("status", "failed").set("failedStep", "discover-casinos");
        return {
          success: false,
          results,
          error: errorMsg,
        };
      }
    } catch (error: any) {
      const errorMsg = `Casino discovery threw an error: ${error.message}`;
      results.errors.push(errorMsg);
      logger.error(errorMsg, { error });
      metadata.set("status", "failed").set("failedStep", "discover-casinos");
      return {
        success: false,
        results,
        error: errorMsg,
      };
    }

    // Step 2: Fetch casino offers
    logger.log("Step 2: Starting casino offers discovery");
    metadata.set("status", "fetching-offers");

    try {
      const offersResult = await discoverCasinoOffers.triggerAndWait({});
      if (offersResult.ok) {
        results.discoverCasinoOffers = offersResult.output;
        logger.log("Step 2 completed: Casino offers discovery successful", {
          summary: offersResult.output,
        });
      } else {
        const errorMsg = `Casino offers discovery failed: ${offersResult.error}`;
        results.errors.push(errorMsg);
        logger.error(errorMsg, { error: offersResult.error });
        metadata.set("status", "failed").set("failedStep", "discover-casino-offers");
        return {
          success: false,
          results,
          error: errorMsg,
        };
      }
    } catch (error: any) {
      const errorMsg = `Casino offers discovery threw an error: ${error.message}`;
      results.errors.push(errorMsg);
      logger.error(errorMsg, { error });
      metadata.set("status", "failed").set("failedStep", "discover-casino-offers");
      return {
        success: false,
        results,
        error: errorMsg,
      };
    }

    // Step 3: Rank casino offers
    logger.log("Step 3: Starting casino offers ranking");
    metadata.set("status", "ranking-offers");

    try {
      const rankResult = await rankCasinoOffers.triggerAndWait();
      if (rankResult.ok) {
        results.rankCasinoOffers = rankResult.output;
        logger.log("Step 3 completed: Casino offers ranking successful", {
          summary: rankResult.output,
        });
      } else {
        const errorMsg = `Casino offers ranking failed: ${rankResult.error}`;
        results.errors.push(errorMsg);
        logger.error(errorMsg, { error: rankResult.error });
        metadata.set("status", "failed").set("failedStep", "rank-casino-offers");
        return {
          success: false,
          results,
          error: errorMsg,
        };
      }
    } catch (error: any) {
      const errorMsg = `Casino offers ranking threw an error: ${error.message}`;
      results.errors.push(errorMsg);
      logger.error(errorMsg, { error });
      metadata.set("status", "failed").set("failedStep", "rank-casino-offers");
      return {
        success: false,
        results,
        error: errorMsg,
      };
    }

    // All steps completed successfully
    const completedAt = new Date();
    metadata.set("status", "completed");

    // Insert cron run record with completed status
    // Only completed runs are stored so dashboard only shows successful runs
    await db.insert(cronRuns).values({
      version: newVersion,
      startedAt: startedAt,
      completedAt: completedAt,
      status: "completed",
    });

    logger.log("Daily casino discovery pipeline completed successfully", {
      version: newVersion,
      discoverCasinos: results.discoverCasinos,
      discoverCasinoOffers: results.discoverCasinoOffers,
      rankCasinoOffers: results.rankCasinoOffers,
    });

    return {
      success: true,
      version: newVersion,
      results,
      completedAt: completedAt.toISOString(),
    };
  },
});

