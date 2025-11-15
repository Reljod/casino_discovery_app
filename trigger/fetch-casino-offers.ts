import { task, logger, metadata } from "@trigger.dev/sdk";
import { ChatPerplexity } from "@langchain/community/chat_models/perplexity";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { db } from "../lib/db";
import { casinos, casinoOffers } from "../lib/db/schema";
import { eq, and } from "drizzle-orm";

interface CasinoOfferResult {
  offerName: string;
  offerType: string;
  expectedDeposit: number | null;
  expectedBonus: number | null;
  casinoId: number;
  sources?: string[];
}

interface CasinoBatch {
  id: number;
  name: string;
  state: string;
}

// Zod schema for structured output validation of casino offers
const CasinoOfferSchema = z.object({
  offerName: z.string().describe("Name of the promotional offer (must include quantifiable value like amount, percentage, or specific type like lossback/insurance)"),
  offerType: z.string().describe("Type of offer (e.g., Deposit (Cashable), No Deposit Bonus, Free Spins, Lossback, Insurance, Cashback)"),
  expectedDeposit: z.number().nullable().optional().describe("Expected deposit amount in dollars (required if offer requires a deposit)"),
  expectedBonus: z.number().nullable().optional().describe("Expected bonus amount in dollars (required if offer provides a bonus amount)"),
  casinoName: z.string().describe("The exact casino name from the casinos list provided in the query"),
  state: z.string().describe("The state code (e.g., NJ, MI, PA, WV) for this casino"),
  sources: z.array(z.string()).optional().describe("Array of URLs from sources where this offer information was found"),
});

const CasinoOfferListSchema = z.array(CasinoOfferSchema);

// Zod schema for offer deduplication mapping
const OfferDeduplicationSchema = z.object({
  nameMapping: z.record(z.string(), z.string()).describe("Map of original offer name to deduplicated/standardized offer name"),
});

// State code to full name mapping for Perplexity location filter
const STATE_MAP: Record<string, { name: string; region: string }> = {
  "NJ": { name: "New Jersey", region: "New Jersey" },
  "MI": { name: "Michigan", region: "Michigan" },
  "PA": { name: "Pennsylvania", region: "Pennsylvania" },
  "WV": { name: "West Virginia", region: "West Virginia" },
};

/**
 * Fetches promotional offers for a batch of casinos using Perplexity AI
 */
async function fetchOffersForCasinoBatch(
  casinoBatch: CasinoBatch[],
  state: string
): Promise<CasinoOfferResult[]> {
  // Map PERPLEXITY_API_KEY to PPLX_API_KEY if needed for compatibility
  if (!process.env.PPLX_API_KEY && process.env.PERPLEXITY_API_KEY) {
    process.env.PPLX_API_KEY = process.env.PERPLEXITY_API_KEY;
  }
  if (!process.env.PPLX_API_KEY) {
    throw new Error("PPLX_API_KEY or PERPLEXITY_API_KEY environment variable is not set");
  }

  // Initialize ChatPerplexity with sonar-pro model for deeper research
  const chat = new ChatPerplexity({
    model: "sonar-pro",
    temperature: 0.1,
    maxTokens: 16000,
  });

  // Create JSON format with casino name and state
  const casinosJson = JSON.stringify(
    casinoBatch.map((c) => ({
      name: c.name,
      state: c.state,
    })),
    null,
    2
  );

  const stateInfo = STATE_MAP[state] || { name: state, region: state };

  // Construct search query for promotional offers
  const query = `Find current QUANTIFIABLE promotional offers and bonuses for the following casinos in ${stateInfo.name} (${state}):

CASINOS (JSON format):
${casinosJson}

    CRITICAL: Only find promotional offers for casinos that are licensed and operational in ${stateInfo.name} (${state}). 
    Do NOT include offers from casinos in other states. Only return offers for casinos listed above.
    
    IMPORTANT: Only include offers that have specific, quantifiable values such as:
    - Specific dollar amounts (e.g., "$100 bonus", "$50 deposit match")
    - Specific percentages (e.g., "200% match bonus", "100% deposit bonus")
    - Specific number of free spins (e.g., "250 free spins", "100 spins")
    - Lossback/insurance offers (e.g., "10% lossback", "insurance on losses")
    - Cashback offers with specific percentages (e.g., "20% cashback")
    
    For each casino, find quantifiable promotional offers including:
    - Welcome bonuses with specific amounts/percentages
    - Deposit bonuses with specific match percentages or amounts
    - No deposit bonuses with specific bonus amounts
    - Free spins offers with specific spin counts
    - Match bonuses with specific percentages (e.g., "200% match", "100% match")
    - Reload bonuses with specific amounts/percentages
    - Lossback/insurance offers with specific percentages
    - Cashback offers with specific percentages
    
    EXCLUDE generic offers without specific numbers, such as:
    - "Welcome bonus" (without amounts)
    - "Deposit bonus" (without percentages)
    - "Free spins" (without count)
    - Generic promotional descriptions
    
    For each offer, provide:
    - Offer name (exact promotional offer name, must include the quantifiable value)
    - Offer type (e.g., "Deposit (Cashable)", "No Deposit Bonus", "Free Spins", "Lossback", "Insurance", etc.)
    - Expected deposit amount (if applicable, in dollars - REQUIRED if offer requires a deposit)
    - Expected bonus amount (if applicable, in dollars - REQUIRED if offer provides a bonus amount)
    - Casino name (MUST match exactly one of the casino names from the JSON above)
    - State (MUST be "${state}" - the state code for all casinos in this query)
    - Source URLs (array of URLs where this offer information was found - prioritize official casino websites and reputable review sites)
    
    IMPORTANT: Only return offers for casinos that are in the JSON list above. Use the exact casino name from the JSON, not variations.
    
    Only include offers that are currently active and available AND have quantifiable values.`;

  logger.log(`Fetching offers for batch of ${casinoBatch.length} casinos in ${state}`, {
    casinoCount: casinoBatch.length,
    state,
    casinoNames: casinoBatch.map((c) => c.name),
  });

  try {
    // Use structured output with Zod schema, including raw response for metadata
    const chatWithStructure = chat.withStructuredOutput(CasinoOfferListSchema, {
      method: "jsonSchema",
      includeRaw: true,
    });

    // Prepare web search options with user location filter for state-specific results
    const webSearchOptions = {
      user_location: {
        country: "US",
        region: stateInfo.region,
      },
    };

    // Invoke the model with system and user messages, including web_search_options
    const structuredResponse = await chatWithStructure.invoke(
      [
        {
          role: "system",
          content:
            "You are a research assistant that extracts structured data about QUANTIFIABLE casino promotional offers from web search results. Only include offers with specific amounts, percentages, or quantifiable types (like lossback/insurance). Always prioritize official casino websites and reputable sources. Reject any offers that don't have specific numeric values or quantifiable characteristics. Only return offers for casinos in the specified state.",
        },
        {
          role: "user",
          content: query,
        },
      ],
      {
        web_search_options: webSearchOptions,
      } as any
    );

    // Extract parsed results from structured output
    const parsedResults = structuredResponse.parsed || structuredResponse;

    // Extract citations/search results from raw response metadata
    const rawResponse = structuredResponse.raw || structuredResponse;
    const rawResponseAny = rawResponse as any;
    const searchResults = rawResponseAny?.response_metadata?.search_results ||
                         rawResponseAny?.additional_kwargs?.search_results || [];
    const citations = rawResponseAny?.response_metadata?.citations ||
                     rawResponseAny?.additional_kwargs?.citations || [];

    // Create a map of potential source URLs
    const sourceUrls: string[] = [
      ...(Array.isArray(citations) ? citations : []),
      ...(Array.isArray(searchResults)
        ? searchResults.map((result: any) => {
            if (typeof result === "string") return result;
            return result.url || result;
          })
        : []),
    ].filter((url): url is string => typeof url === "string" && url.startsWith("http"));

    logger.log(`Received response for casino batch`, {
      offersCount: Array.isArray(parsedResults) ? parsedResults.length : 0,
      citationsCount: citations.length,
      searchResultsCount: searchResults.length,
      sourceUrlsCount: sourceUrls.length,
    });

    // Ensure parsedResults is an array
    if (!Array.isArray(parsedResults)) {
      const errorMessage = `Structured output failed: expected array but got ${typeof parsedResults}`;
      logger.error(errorMessage, { parsedResults });
      throw new Error(errorMessage);
    }

    // Validate and process results
    const offerResults: CasinoOfferResult[] = parsedResults
      .map((item: any) => {
        // Collect source URLs from structured output and citations
        const structuredSourceUrls = Array.isArray(item.sources)
          ? item.sources
          : item.source
          ? [item.source]
          : [];

        // Combine structured output URLs with all available citations/search results
        const allSourceUrls = [
          ...structuredSourceUrls,
          ...sourceUrls,
        ].filter((url, idx, arr) => {
          if (typeof url !== "string" || !url.startsWith("http")) return false;
          return arr.indexOf(url) === idx; // Remove duplicates
        });

        // Map casinoName from response to actual casino ID
        const responseCasinoName = item.casinoName || "";
        const responseState = item.state || state;
        
        // Find matching casino by name (case-insensitive) and state
        let actualCasinoId: number | null = null;
        for (const casino of casinoBatch) {
          if (
            casino.name.toLowerCase() === responseCasinoName.toLowerCase() &&
            casino.state === responseState
          ) {
            actualCasinoId = casino.id;
            break;
          }
        }

        return {
          offerName: item.offerName || "",
          offerType: item.offerType || "",
          expectedDeposit: item.expectedDeposit ?? null,
          expectedBonus: item.expectedBonus ?? null,
          casinoId: actualCasinoId,
          sources: allSourceUrls.length > 0 ? allSourceUrls : undefined,
        };
      })
      .filter((offer) => {
        // Must have valid offer name and casino ID
        if (!offer.offerName || offer.offerName.trim() === "" || offer.casinoId === null || offer.casinoId === undefined) {
          return false;
        }

        // Check if offer is quantifiable:
        // 1. Has expectedDeposit or expectedBonus values
        // 2. Has offerType indicating quantifiable offer (Lossback, Insurance, Cashback)
        // 3. Offer name contains numbers/percentages (indicating quantifiable value)
        const hasNumericValues = (offer.expectedDeposit !== null && offer.expectedDeposit !== undefined) ||
                                (offer.expectedBonus !== null && offer.expectedBonus !== undefined);
        
        const hasQuantifiableType = offer.offerType && (
          offer.offerType.toLowerCase().includes("lossback") ||
          offer.offerType.toLowerCase().includes("insurance") ||
          offer.offerType.toLowerCase().includes("cashback")
        );

        const nameHasNumbers = /\d/.test(offer.offerName) || 
                              /%/.test(offer.offerName) ||
                              /\$/.test(offer.offerName);

        // Include if it has numeric values, quantifiable type, or numbers in the name
        return hasNumericValues || hasQuantifiableType || nameHasNumbers;
      })
      .map((offer) => ({
        offerName: offer.offerName,
        offerType: offer.offerType,
        expectedDeposit: offer.expectedDeposit,
        expectedBonus: offer.expectedBonus,
        casinoId: offer.casinoId!,
        sources: offer.sources,
      }));

    logger.log(`Found ${offerResults.length} offers for casino batch`, {
      casinoCount: casinoBatch.length,
      offersCount: offerResults.length,
    });

    return offerResults;
  } catch (error: any) {
    logger.error(`Error fetching offers for casino batch`, { error, casinoBatch });
    throw error;
  }
}

/**
 * Stores offers in the database
 */
async function storeOffers(
  offers: CasinoOfferResult[]
): Promise<{ stored: number; updated: number; errors: number }> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  let stored = 0;
  let updated = 0;
  let errors = 0;

  for (const offer of offers) {
    try {
      const casinoId = offer.casinoId;
      if (!casinoId) {
        logger.warn(`Casino ID missing for offer: ${offer.offerName}`, {
          offerName: offer.offerName,
        });
        errors++;
        continue;
      }

      // Check if offer already exists (by casino_id and offer_name)
      const existing = await db
        .select()
        .from(casinoOffers)
        .where(
          and(
            eq(casinoOffers.casinoId, casinoId),
            eq(casinoOffers.offerName, offer.offerName)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        // Merge source URLs: combine existing and new, remove duplicates
        const existingUrls = (existing[0].sources as string[]) || [];
        const newUrls = offer.sources || [];
        const mergedUrls = [
          ...existingUrls,
          ...newUrls,
        ].filter((url, idx, arr) => {
          if (typeof url !== "string" || !url.startsWith("http")) return false;
          return arr.indexOf(url) === idx; // Remove duplicates
        });

        // Update existing offer
        await db
          .update(casinoOffers)
          .set({
            offerType: offer.offerType || existing[0].offerType,
            expectedDeposit: offer.expectedDeposit ?? existing[0].expectedDeposit,
            expectedBonus: offer.expectedBonus ?? existing[0].expectedBonus,
            sources: mergedUrls.length > 0 ? mergedUrls : existing[0].sources,
            updatedAt: new Date(),
          })
          .where(eq(casinoOffers.id, existing[0].id));

        updated++;
        logger.log(`Updated offer: ${offer.offerName} for casino ID ${casinoId}`, {
          sourcesCount: mergedUrls.length,
        });
      } else {
        // Insert new offer
        await db.insert(casinoOffers).values({
          casinoId,
          offerName: offer.offerName,
          offerType: offer.offerType,
          expectedDeposit: offer.expectedDeposit,
          expectedBonus: offer.expectedBonus,
          sources: offer.sources || [],
        });

        stored++;
        logger.log(`Inserted new offer: ${offer.offerName} for casino ID ${casinoId}`);
      }
    } catch (error: any) {
      errors++;
      logger.error(`Failed to store offer: ${offer.offerName}`, {
        offer: offer.offerName,
        casinoId: offer.casinoId,
        error: error.message,
      });
    }
  }

    return { stored, updated, errors };
}

/**
 * Gets all existing offer names from the database
 * Returns both a Set for case-insensitive lookup and the unique original names array
 */
async function getExistingOfferNames(): Promise<{
  caseInsensitiveSet: Set<string>;
  originalNames: string[];
}> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const existingOffers = await db.select({ offerName: casinoOffers.offerName }).from(casinoOffers);
  const allNames = existingOffers.map((o) => o.offerName.trim());
  
  // Deduplicate names (case-insensitive) while preserving original casing
  const seenLowercase = new Set<string>();
  const uniqueOriginalNames: string[] = [];
  
  for (const name of allNames) {
    const lowerName = name.toLowerCase();
    if (!seenLowercase.has(lowerName)) {
      seenLowercase.add(lowerName);
      uniqueOriginalNames.push(name);
    }
  }
  
  const caseInsensitiveSet = new Set(uniqueOriginalNames.map((n) => n.toLowerCase()));

  return {
    caseInsensitiveSet,
    originalNames: uniqueOriginalNames,
  };
}

/**
 * Uses Grok (xAI) to deduplicate casino offer names
 * Returns a map of original offer name -> standardized offer name
 */
async function deduplicateOfferNames(
  offerNames: string[],
  existingNames: { caseInsensitiveSet: Set<string>; originalNames: string[] }
): Promise<Map<string, string>> {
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
    temperature: 0.1,
    maxTokens: 4000,
  } as any);

  // Create prompt with existing names and new names
  const existingNamesList = existingNames.originalNames.sort();
  const newNamesList = offerNames.sort();

  const prompt = `You are a data deduplication expert. Your task is to identify duplicate casino offer names and create a mapping from original names to standardized names.

EXISTING OFFER NAMES IN DATABASE (use these exact names if a new offer matches):
${existingNamesList.length > 0 ? existingNamesList.map((n, i) => `${i + 1}. ${n}`).join("\n") : "None"}

NEW OFFER NAMES TO DEDUPLICATE:
${newNamesList.map((n, i) => `${i + 1}. ${n}`).join("\n")}

RULES:
1. If a new offer name matches an existing name in the database (case-insensitive, ignoring punctuation variations), use the EXACT existing name from the database.
2. If multiple new names refer to the same promotional offer (e.g., "100% Match Bonus" and "100% Match Bonus on First Deposit"), standardize them to one canonical name.
3. Keep names consistent and professional (use the most complete/descriptive version when possible).
4. Return a JSON object with "nameMapping" field containing original name -> standardized name pairs.
5. Include ALL names in the mapping, even if they don't change (original -> original).

Return ONLY valid JSON in this format:
{
  "nameMapping": {
    "Original Offer Name 1": "Standardized Offer Name 1",
    "Original Offer Name 2": "Standardized Offer Name 2",
    ...
  }
}`;

  logger.log("Deduplicating casino offer names with Grok", {
    newOfferNamesCount: offerNames.length,
    existingOfferNamesCount: existingNames.originalNames.length,
  });

  try {
    // Use structured output with Zod schema
    const chatWithStructure = chat.withStructuredOutput(OfferDeduplicationSchema, {
      method: "jsonSchema",
    });

    const response = await chatWithStructure.invoke([
      {
        role: "system",
        content:
          "You are a data quality expert specializing in name deduplication. Always return valid JSON.",
      },
      {
        role: "user",
        content: prompt,
      },
    ]);

    const nameMapping = response.nameMapping || {};
    const mapping = new Map<string, string>();

    // Convert the object to a Map
    for (const [original, standardized] of Object.entries(nameMapping)) {
      mapping.set(original, standardized);
    }

    // Calculate statistics
    const standardizedNames = Array.from(mapping.values());
    const uniqueStandardized = new Set(standardizedNames);
    const existingNamesLowercase = new Set(
      existingNames.originalNames.map((n) => n.toLowerCase())
    );
    
    // Count how many were mapped to existing names
    let mappedToExisting = 0;
    for (const standardized of uniqueStandardized) {
      if (existingNamesLowercase.has(standardized.toLowerCase())) {
        mappedToExisting++;
      }
    }
    
    const trulyNew = uniqueStandardized.size - mappedToExisting;

    logger.log("Offer name deduplication completed", {
      totalMappings: mapping.size,
      uniqueStandardized: uniqueStandardized.size,
      mappedToExisting,
      trulyNew,
      existingNamesProvided: existingNames.originalNames.length,
      newNamesProvided: offerNames.length,
    });

    return mapping;
  } catch (error: any) {
    logger.error("Error deduplicating offer names with Grok", { error });
    throw error;
  }
}

/**
 * Task: Fetches promotional offers for a batch of casinos
 */
export const fetchCasinoOffersForBatch = task({
  id: "fetch-casino-offers-for-batch",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { casinos: CasinoBatch[]; state: string }) => {
    const { casinos: casinoBatch, state } = payload;

    logger.log(`Starting offer fetch for batch of ${casinoBatch.length} casinos in ${state}`, {
      casinoCount: casinoBatch.length,
      state,
    });

    metadata
      .set("status", "fetching")
      .set("casinoCount", casinoBatch.length)
      .set("state", state);

    try {
      const offers = await fetchOffersForCasinoBatch(casinoBatch, state);

      metadata
        .set("status", "completed")
        .set("offersFound", offers.length);

      logger.log(`Completed offer fetch for batch`, {
        casinoCount: casinoBatch.length,
        offersCount: offers.length,
      });

      return offers;
    } catch (error: any) {
      metadata.set("status", "failed").set("error", error.message);
      logger.error(`Failed to fetch offers for batch`, {
        casinoCount: casinoBatch.length,
        error: error.message,
      });
      throw error;
    }
  },
});

/**
 * Task: Deduplicates casino offers by offer name
 */
export const deduplicateCasinoOffers = task({
  id: "deduplicate-casino-offers",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { offerNames: string[] }) => {
    const { offerNames } = payload;

    if (!db) {
      throw new Error("Database connection not available");
    }

    logger.log(`Starting offer deduplication for ${offerNames.length} offers`, {
      offerNamesCount: offerNames.length,
    });

    metadata
      .set("status", "deduplicating")
      .set("offerNamesCount", offerNames.length);

    try {
      // Get existing offer names from database
      const existingOfferNames = await getExistingOfferNames();
      
      const nameMapping = await deduplicateOfferNames(offerNames, existingOfferNames);

      metadata
        .set("status", "completed")
        .set("uniqueOffers", nameMapping.size);

      logger.log(`Completed offer deduplication`, {
        originalCount: offerNames.length,
        uniqueCount: nameMapping.size,
      });

      return { nameMapping: Object.fromEntries(nameMapping) };
    } catch (error: any) {
      metadata.set("status", "failed").set("error", error.message);
      logger.error(`Failed to deduplicate offers`, {
        offerNamesCount: offerNames.length,
        error: error.message,
      });
      throw error;
    }
  },
});

/**
 * Main task: Discovers promotional offers for all casinos
 * Groups casinos by state and processes in batches of 20 per state for deeper research
 */
export const discoverCasinoOffers = task({
  id: "discover-casino-offers",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { batchSize?: number } = {}) => {
    const batchSize = payload.batchSize || 20;

    if (!db) {
      throw new Error("Database connection not available");
    }

    logger.log("Starting casino offers discovery pipeline", {
      batchSize,
    });

    metadata.set("status", "fetching-casinos").set("batchSize", batchSize);

    // Get all casinos from database with state information
    const allCasinos = await db.select({
      id: casinos.id,
      name: casinos.name,
      state: casinos.state,
    }).from(casinos);

    logger.log(`Found ${allCasinos.length} casinos to process`, {
      totalCasinos: allCasinos.length,
    });

    if (allCasinos.length === 0) {
      logger.warn("No casinos found in database");
      return {
        totalCasinos: 0,
        batchesProcessed: 0,
        totalOffersFound: 0,
        offersStored: 0,
        offersUpdated: 0,
        errors: 0,
        uniqueOffersAfterDedup: 0,
      };
    }

    // Group casinos by state
    const casinosByState = new Map<string, CasinoBatch[]>();
    for (const casino of allCasinos) {
      const state = casino.state || "UNKNOWN";
      if (!casinosByState.has(state)) {
        casinosByState.set(state, []);
      }
      casinosByState.get(state)!.push({
        id: casino.id,
        name: casino.name,
        state: casino.state!,
      });
    }

    logger.log(`Grouped casinos into ${casinosByState.size} states`, {
      stateCount: casinosByState.size,
      states: Array.from(casinosByState.keys()),
    });

    // Create batches grouped by state (batches of batchSize per state)
    const batches: Array<{ casinos: CasinoBatch[]; state: string }> = [];
    for (const [state, stateCasinos] of casinosByState.entries()) {
      for (let i = 0; i < stateCasinos.length; i += batchSize) {
        batches.push({
          casinos: stateCasinos.slice(i, i + batchSize),
          state,
        });
      }
    }

    logger.log(`Split into ${batches.length} batches (${batchSize} casinos per batch, grouped by state)`, {
      batchCount: batches.length,
      batchSize,
      statesProcessed: casinosByState.size,
    });

    metadata.set("status", "processing-batches").set("batchCount", batches.length);

    // Process all batches using batchTriggerAndWait
    const batchResults = await fetchCasinoOffersForBatch.batchTriggerAndWait(
      batches.map((batch) => ({
        payload: { casinos: batch.casinos, state: batch.state },
      }))
    );

    logger.log("All batch tasks completed", {
      totalTasks: batchResults.runs.length,
    });

    // Collect all offers from all batches
    const allOffers: CasinoOfferResult[] = [];
    const batchStats: Record<number, { success: boolean; count: number; error?: string }> = {};

    for (let i = 0; i < batchResults.runs.length; i++) {
      const run = batchResults.runs[i];
      const batchIndex = i;

      if (run.ok) {
        const batchOffers = run.output;
        allOffers.push(...batchOffers);
        batchStats[batchIndex] = { success: true, count: batchOffers.length };

        logger.log(`Batch ${batchIndex} succeeded with ${batchOffers.length} offers`, {
          batchIndex,
          offersCount: batchOffers.length,
        });
      } else {
        const errorMessage = run.error instanceof Error
          ? run.error.message
          : typeof run.error === "string"
          ? run.error
          : JSON.stringify(run.error) || "Unknown error";
        logger.error(`Batch ${batchIndex} failed`, {
          batchIndex,
          error: errorMessage,
        });
        batchStats[batchIndex] = {
          success: false,
          count: 0,
          error: errorMessage,
        };
      }
    }

    logger.log(`Collected ${allOffers.length} offers from all batches`, {
      totalOffers: allOffers.length,
      successfulBatches: Object.values(batchStats).filter((s) => s.success).length,
      failedBatches: Object.values(batchStats).filter((s) => !s.success).length,
    });

    // Deduplicate offers by offer name BEFORE storing
    metadata.set("status", "deduplicating").set("totalOffers", allOffers.length);

    logger.log(`Deduplicating ${allOffers.length} offers by offer name`);

    if (!db) {
      throw new Error("Database connection not available");
    }

    // Get existing offer names from database
    const existingOfferNames = await getExistingOfferNames();
    logger.log(`Retrieved existing offer names from database`, {
      uniqueExistingNames: existingOfferNames.originalNames.length,
    });

    // Get all unique offer names to deduplicate
    const uniqueOfferNames = Array.from(
      new Set(allOffers.map((o) => o.offerName.trim()))
    );

    logger.log(`Starting deduplication`, {
      newUniqueNames: uniqueOfferNames.length,
      existingUniqueNames: existingOfferNames.originalNames.length,
      totalOffersFound: allOffers.length,
    });

    // Deduplicate names using Grok
    const nameMapping = await deduplicateOfferNames(uniqueOfferNames, existingOfferNames);

    // Update all offers with deduplicated names
    // Create a case-insensitive lookup map for the name mapping
    const caseInsensitiveMapping = new Map<string, string>();
    for (const [original, standardized] of nameMapping.entries()) {
      caseInsensitiveMapping.set(original.toLowerCase().trim(), standardized);
    }

    const deduplicatedOffers: CasinoOfferResult[] = allOffers.map((offer) => {
      const lookupKey = offer.offerName.trim();
      const standardizedName =
        nameMapping.get(lookupKey) ||
        caseInsensitiveMapping.get(lookupKey.toLowerCase()) ||
        lookupKey;
      return {
        ...offer,
        offerName: standardizedName,
      };
    });

    // Calculate deduplication statistics
    const standardizedUniqueNames = new Set(deduplicatedOffers.map((o) => o.offerName));
    const existingNamesLowercase = new Set(
      existingOfferNames.originalNames.map((n) => n.toLowerCase())
    );
    
    // Count how many standardized names match existing names
    let mappedToExisting = 0;
    for (const standardizedName of standardizedUniqueNames) {
      if (existingNamesLowercase.has(standardizedName.toLowerCase())) {
        mappedToExisting++;
      }
    }
    
    const trulyNew = standardizedUniqueNames.size - mappedToExisting;

    logger.log(`Deduplication complete. Updated ${allOffers.length} offers with standardized names`, {
      originalUniqueNames: uniqueOfferNames.length,
      standardizedUniqueNames: standardizedUniqueNames.size,
      mappedToExisting,
      trulyNew,
      totalOffersFound: allOffers.length,
    });

    // Store deduplicated offers in database
    metadata.set("status", "storing").set("totalOffers", deduplicatedOffers.length);

    logger.log(`Storing ${deduplicatedOffers.length} deduplicated offers in database`);

    const storeResult = await storeOffers(deduplicatedOffers);

    logger.log(`Stored offers`, {
      stored: storeResult.stored,
      updated: storeResult.updated,
      errors: storeResult.errors,
    });

    const uniqueOffersAfterDedup = standardizedUniqueNames.size;

    metadata
      .set("status", "completed")
      .set("totalOffers", allOffers.length)
      .set("stored", storeResult.stored)
      .set("updated", storeResult.updated)
      .set("errors", storeResult.errors)
      .set("uniqueOffersAfterDedup", uniqueOffersAfterDedup);

    const summary = {
      totalCasinos: allCasinos.length,
      batchesProcessed: batches.length,
      totalOffersFound: allOffers.length,
      offersStored: storeResult.stored,
      offersUpdated: storeResult.updated,
      errors: storeResult.errors,
      uniqueOffersAfterDedup,
      batchStats,
    };

    logger.log("Casino offers discovery completed", summary);

    return summary;
  },
});

