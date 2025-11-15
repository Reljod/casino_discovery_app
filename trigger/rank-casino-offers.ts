import { task, logger, metadata } from "@trigger.dev/sdk";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { db } from "../lib/db";
import { casinos, casinoOffers, casinoOffersRanking } from "../lib/db/schema";
import { eq, and, max, desc, asc } from "drizzle-orm";

interface OfferForRanking {
  id: number;
  casinoId: number;
  casinoName: string;
  offerName: string;
  offerType: string | null;
  expectedDeposit: number | null;
  expectedBonus: number | null;
  state: string;
}

interface RankedOffer {
  casinoOfferId: number;
  rank: number;
  reasoning: string;
}

// Zod schema for structured output validation of ranked offers
const RankedOfferSchema = z.object({
  casinoOfferId: z.number().describe("The ID of the casino offer being ranked"),
  rank: z.number().int().positive().describe("The rank position (1 = best, 2 = second best, etc.)"),
  reasoning: z.string().describe("Brief explanation of why this offer ranks at this position"),
});

const RankedOfferListSchema = z.array(RankedOfferSchema);

/**
 * Gets all unique casino offers (latest version per casino+offer combination) grouped by state
 * Fetches all offers and deduplicates in memory to keep only the latest version of each unique offer
 */
async function getUniqueOffersByState(): Promise<Map<string, OfferForRanking[]>> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  // Get all offers with casino information, ordered by version descending
  // This ensures we process latest versions first when deduplicating
  const allOffers = await db
    .select({
      id: casinoOffers.id,
      casinoId: casinoOffers.casinoId,
      casinoName: casinos.name,
      offerName: casinoOffers.offerName,
      offerType: casinoOffers.offerType,
      expectedDeposit: casinoOffers.expectedDeposit,
      expectedBonus: casinoOffers.expectedBonus,
      state: casinos.state,
      version: casinoOffers.version,
    })
    .from(casinoOffers)
    .innerJoin(casinos, eq(casinoOffers.casinoId, casinos.id))
    .orderBy(desc(casinoOffers.version), asc(casinoOffers.casinoId), asc(casinoOffers.offerName));

  // Deduplicate: keep only the latest version of each unique offer (casino + offer name)
  // Since we ordered by version DESC, the first occurrence of each casino+offer combination is the latest
  const uniqueOffersMap = new Map<string, OfferForRanking>();

  for (const offer of allOffers) {
    const key = `${offer.casinoId}:${offer.offerName}`;
    if (!uniqueOffersMap.has(key)) {
      uniqueOffersMap.set(key, {
        id: offer.id,
        casinoId: offer.casinoId,
        casinoName: offer.casinoName,
        offerName: offer.offerName,
        offerType: offer.offerType,
        expectedDeposit: offer.expectedDeposit,
        expectedBonus: offer.expectedBonus,
        state: offer.state || "UNKNOWN",
      });
    }
  }

  // Group offers by state
  const offersByState = new Map<string, OfferForRanking[]>();

  for (const offer of uniqueOffersMap.values()) {
    const state = offer.state;
    if (!offersByState.has(state)) {
      offersByState.set(state, []);
    }
    offersByState.get(state)!.push(offer);
  }

  logger.log(`Found unique offers grouped by state`, {
    totalStates: offersByState.size,
    totalOffers: uniqueOffersMap.size,
    offersPerState: Object.fromEntries(
      Array.from(offersByState.entries()).map(([state, offers]) => [state, offers.length])
    ),
  });

  return offersByState;
}

/**
 * Uses Grok (xAI) to rank casino offers for a specific state
 * Returns ranked offers with reasoning
 */
async function rankOffersForState(
  state: string,
  offers: OfferForRanking[]
): Promise<RankedOffer[]> {
  if (!process.env.XAI_API_KEY && !process.env.GROK_API_KEY) {
    throw new Error("XAI_API_KEY or GROK_API_KEY environment variable is not set");
  }

  const apiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY;

  // Initialize ChatOpenAI with xAI's Grok endpoint
  const chat = new ChatOpenAI({
    modelName: "grok-4-fast-reasoning",
    apiKey: apiKey,
    configuration: {
      baseURL: "https://api.x.ai/v1",
    },
    temperature: 0.2, // Low temperature for consistent ranking
    maxTokens: 8000,
  } as any);

  // Create JSON format with all offer details
  const offersJson = JSON.stringify(
    offers.map((offer) => ({
      casinoOfferId: offer.id,
      casinoName: offer.casinoName,
      offerName: offer.offerName,
      offerType: offer.offerType,
      expectedDeposit: offer.expectedDeposit,
      expectedBonus: offer.expectedBonus,
    })),
    null,
    2
  );

  const prompt = `You are an expert at analyzing casino promotional offers. Your task is to rank casino offers for ${state} from BEST to WORST.

CASINO OFFERS (JSON format):
${offersJson}

CRITICAL INSTRUCTIONS:
1. Analyze ALL details about each offer to determine which offers are better:
   - Expected deposit requirements (lower is generally better, but consider context)
   - Expected bonus amounts (higher is generally better)
   - Offer types (e.g., No Deposit Bonus is often better than Deposit Bonus, but consider amounts)
   - Overall value proposition
   - Terms and conditions implied by the offer type

2. Rank offers from BEST (rank 1) to WORST (rank ${offers.length})
   - Rank 1 = Best offer
   - Rank ${offers.length} = Worst offer
   - Each rank must be unique (no ties)

3. Consider multiple factors:
   - Bonus amount relative to deposit requirement
   - Ease of access (no deposit vs deposit required)
   - Overall value proposition
   - Offer type attractiveness
   - Any combination of factors that make an offer more valuable

4. Provide brief reasoning (1-2 sentences) for each ranking explaining why that offer ranks at that position

5. Return rankings for ALL offers - every offer must have a rank

Return ONLY valid JSON array in this format:
[
  {
    "casinoOfferId": 123,
    "rank": 1,
    "reasoning": "Brief explanation of why this ranks #1"
  },
  {
    "casinoOfferId": 456,
    "rank": 2,
    "reasoning": "Brief explanation of why this ranks #2"
  },
  ...
]`;

  logger.log(`Ranking ${offers.length} offers for state ${state}`, {
    state,
    offerCount: offers.length,
  });

  try {
    // Use structured output with Zod schema
    const chatWithStructure = chat.withStructuredOutput(RankedOfferListSchema, {
      method: "jsonSchema",
    });

    const response = await chatWithStructure.invoke([
      {
        role: "system",
        content:
          "You are an expert casino offer analyst. Analyze all offer details comprehensively and rank offers from best to worst. Always provide brief, clear reasoning for each ranking.",
      },
      {
        role: "user",
        content: prompt,
      },
    ]);

    const rankedOffers = response || [];

    // Validate that all offers were ranked
    if (rankedOffers.length !== offers.length) {
      logger.warn(`LLM returned ${rankedOffers.length} rankings but expected ${offers.length}`, {
        state,
        expected: offers.length,
        received: rankedOffers.length,
      });
    }

    // Validate that all casino offer IDs are present
    const rankedOfferIds = new Set(rankedOffers.map((r) => r.casinoOfferId));
    const offerIds = new Set(offers.map((o) => o.id));
    const missingIds = Array.from(offerIds).filter((id) => !rankedOfferIds.has(id));

    if (missingIds.length > 0) {
      logger.warn(`Some offers were not ranked: ${missingIds.join(", ")}`, {
        state,
        missingIds,
      });
    }

    logger.log(`Ranked ${rankedOffers.length} offers for ${state}`, {
      state,
      rankedCount: rankedOffers.length,
    });

    return rankedOffers;
  } catch (error: any) {
    logger.error(`Error ranking offers for ${state}`, { error, state, offerCount: offers.length });
    throw error;
  }
}

/**
 * Stores rankings in the database
 */
async function storeRankings(
  rankings: RankedOffer[],
  state: string,
  version: number
): Promise<{ stored: number; errors: number }> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  let stored = 0;
  let errors = 0;

  for (const ranking of rankings) {
    try {
      await db.insert(casinoOffersRanking).values({
        casinoOfferId: ranking.casinoOfferId,
        state,
        rank: ranking.rank,
        reasoning: ranking.reasoning,
        version,
      });

      stored++;
      logger.log(`Inserted ranking for offer ${ranking.casinoOfferId} (rank ${ranking.rank})`, {
        casinoOfferId: ranking.casinoOfferId,
        rank: ranking.rank,
        state,
        version,
      });
    } catch (error: any) {
      errors++;
      logger.error(`Failed to store ranking for offer ${ranking.casinoOfferId}`, {
        casinoOfferId: ranking.casinoOfferId,
        state,
        version,
        error: error.message,
      });
    }
  }

  return { stored, errors };
}

/**
 * State-specific task: Ranks casino offers for a single state
 */
export const rankCasinoOffersForState = task({
  id: "rank-casino-offers-for-state",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { state: string; offers: OfferForRanking[] }) => {
    const { state, offers } = payload;

    logger.log(`Starting ranking for state: ${state}`, {
      state,
      offerCount: offers.length,
    });

    metadata.set("status", "ranking").set("state", state).set("offerCount", offers.length);

    try {
      const rankedOffers = await rankOffersForState(state, offers);

      metadata.set("status", "completed").set("rankedCount", rankedOffers.length);

      logger.log(`Completed ranking for ${state}`, {
        state,
        rankedCount: rankedOffers.length,
      });

      return rankedOffers;
    } catch (error: any) {
      metadata.set("status", "failed").set("error", error.message);
      logger.error(`Failed to rank offers for ${state}`, {
        state,
        error: error.message,
      });
      throw error;
    }
  },
});

/**
 * Main task: Ranks casino offers for all states
 * Processes each state in parallel using batchTriggerAndWait
 */
export const rankCasinoOffers = task({
  id: "rank-casino-offers",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async () => {
    if (!db) {
      throw new Error("Database connection not available");
    }

    logger.log("Starting casino offers ranking pipeline");

    // Get max version from ranking table and increment for new ranking version
    const maxVersionResult = await db
      .select({ maxVersion: max(casinoOffersRanking.version) })
      .from(casinoOffersRanking);

    const maxVersion = maxVersionResult[0]?.maxVersion ?? -1;
    const newVersion = maxVersion + 1;

    logger.log(`Calculated new ranking version: ${newVersion} (max existing: ${maxVersion})`, {
      maxVersion,
      newVersion,
    });

    metadata.set("status", "fetching").set("version", newVersion);

    // Get all unique offers grouped by state
    const offersByState = await getUniqueOffersByState();

    if (offersByState.size === 0) {
      logger.warn("No offers found in database");
      return {
        totalStates: 0,
        totalOffers: 0,
        rankingsStored: 0,
        errors: 0,
        version: newVersion,
      };
    }

    logger.log(`Found offers in ${offersByState.size} states`, {
      stateCount: offersByState.size,
      totalOffers: Array.from(offersByState.values()).reduce((sum, offers) => sum + offers.length, 0),
    });

    metadata.set("status", "processing").set("stateCount", offersByState.size);

    // Create batches for each state
    const stateBatches = Array.from(offersByState.entries()).map(([state, offers]) => ({
      payload: { state, offers },
    }));

    // Process all states in parallel using batchTriggerAndWait
    const batchResults = await rankCasinoOffersForState.batchTriggerAndWait(stateBatches);

    logger.log("All state ranking tasks completed", {
      totalTasks: batchResults.runs.length,
    });

    // Collect all rankings from all states
    const allRankings: Array<{ ranking: RankedOffer; state: string }> = [];
    const stateStats: Record<
      string,
      { success: boolean; count: number; error?: string }
    > = {};

    for (let i = 0; i < batchResults.runs.length; i++) {
      const run = batchResults.runs[i];
      const state = stateBatches[i].payload.state;

      if (run.ok) {
        const stateRankings = run.output;
        allRankings.push(...stateRankings.map((r) => ({ ranking: r, state })));
        stateStats[state] = { success: true, count: stateRankings.length };

        logger.log(`Successfully ranked ${stateRankings.length} offers in ${state}`, {
          state,
          count: stateRankings.length,
        });
      } else {
        const errorMessage =
          run.error instanceof Error
            ? run.error.message
            : typeof run.error === "string"
            ? run.error
            : JSON.stringify(run.error) || "Unknown error";
        logger.error(`Failed to rank offers in ${state}`, {
          state,
          error: errorMessage,
        });
        stateStats[state] = {
          success: false,
          count: 0,
          error: errorMessage,
        };
      }
    }

    logger.log(`Collected ${allRankings.length} rankings from all states`, {
      totalRankings: allRankings.length,
      successfulStates: Object.values(stateStats).filter((s) => s.success).length,
      failedStates: Object.values(stateStats).filter((s) => !s.success).length,
    });

    // Store all rankings in database
    metadata.set("status", "storing").set("totalRankings", allRankings.length);

    logger.log(`Storing ${allRankings.length} rankings in database (version ${newVersion})`);

    let totalStored = 0;
    let totalErrors = 0;

    // Group rankings by state for batch storage
    const rankingsByState = new Map<string, RankedOffer[]>();
    for (const { ranking, state } of allRankings) {
      if (!rankingsByState.has(state)) {
        rankingsByState.set(state, []);
      }
      rankingsByState.get(state)!.push(ranking);
    }

    // Store rankings per state
    for (const [state, rankings] of rankingsByState.entries()) {
      const result = await storeRankings(rankings, state, newVersion);
      totalStored += result.stored;
      totalErrors += result.errors;
    }

    logger.log(`Stored rankings`, {
      stored: totalStored,
      errors: totalErrors,
      version: newVersion,
    });

    metadata
      .set("status", "completed")
      .set("totalRankings", allRankings.length)
      .set("stored", totalStored)
      .set("errors", totalErrors)
      .set("version", newVersion);

    const summary = {
      totalStates: offersByState.size,
      totalOffers: Array.from(offersByState.values()).reduce((sum, offers) => sum + offers.length, 0),
      rankingsStored: totalStored,
      errors: totalErrors,
      version: newVersion,
      byState: stateStats,
    };

    logger.log("Casino offers ranking completed", summary);

    return summary;
  },
});

