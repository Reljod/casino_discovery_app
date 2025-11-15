import { task, logger, metadata } from "@trigger.dev/sdk";
import { ChatPerplexity } from "@langchain/community/chat_models/perplexity";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { db } from "../lib/db";
import { casinos } from "../lib/db/schema";
import { eq, and } from "drizzle-orm";

interface CasinoResult {
  name: string;
  type: string;
  state: string;
  sourceUrls?: string[];
}

// Zod schema for structured output validation
const CasinoSchema = z.object({
  name: z.string().describe("Full legal name of the casino"),
  type: z.string().describe("Type of casino (e.g., Commercial Casino, Racino, Tribal Casino, Online Casino)"),
  state: z.string().describe("State code (e.g., NJ, MI, PA, WV)"),
  sourceUrls: z.array(z.string()).optional().describe("Array of URLs from official sources where this casino information was found"),
});

const CasinoListSchema = z.array(CasinoSchema);

// Zod schema for name deduplication mapping
const NameDeduplicationSchema = z.object({
  nameMapping: z.record(z.string(), z.string()).describe("Map of original casino name to deduplicated/standardized name"),
});

/**
 * Searches for casinos in a specific state using Perplexity AI via Langchain
 * Prioritizes official sources (state gaming commissions, regulatory databases)
 * LangSmith tracing is automatically enabled when LANGSMITH_API_KEY and LANGSMITH_TRACING=true are set
 */
async function searchCasinosForState(
  state: string,
  stateFullName: string
): Promise<CasinoResult[]> {
  // Langchain ChatPerplexity automatically reads PPLX_API_KEY from environment
  // Map PERPLEXITY_API_KEY to PPLX_API_KEY if needed for compatibility
  if (!process.env.PPLX_API_KEY && process.env.PERPLEXITY_API_KEY) {
    process.env.PPLX_API_KEY = process.env.PERPLEXITY_API_KEY;
  }
  if (!process.env.PPLX_API_KEY) {
    throw new Error("PPLX_API_KEY or PERPLEXITY_API_KEY environment variable is not set");
  }

  // Initialize ChatPerplexity with sonar model
  // API key is automatically read from PPLX_API_KEY environment variable
  const chat = new ChatPerplexity({
    model: "sonar",
    temperature: 0.2, // Lower temperature for more consistent, factual responses
    maxTokens: 4000,
  });

  // Construct search query prioritizing official sources
  const query = `Find ALL licensed and operational ONLINE casinos in ${stateFullName} (${state}).
    Prioritize official sources including:
    - ${stateFullName} Division of Gaming Enforcement or Gaming Commission
    - ${stateFullName} Gaming Control Board
    - Official state regulatory databases
    - State gaming authority websites
    - Online casino licensing authorities
    
    For each online casino, provide:
    - Casino name (full legal name)
    - Casino type (must be "Online Casino")
    - State (${state})
    - Source URLs (array of official regulatory pages or licensing authority websites where this information was found - include all sources that mention this casino)
    
    IMPORTANT: Only include ONLINE casinos licensed to operate in ${stateFullName}. Do NOT include physical/land-based casinos.
    
    Only include casinos that are currently licensed and operational.`;

  logger.log(`Searching for casinos in ${stateFullName}`, { state, query });

  try {
    // Use structured output with Zod schema, including raw response for metadata
    const chatWithStructure = chat.withStructuredOutput(CasinoListSchema, {
      method: "jsonSchema",
      includeRaw: true,
    });

    // Invoke the model with system and user messages
    const structuredResponse = await chatWithStructure.invoke([
      {
        role: "system",
        content:
          "You are a research assistant that extracts structured data from web search results. Always prioritize official government and regulatory sources.",
      },
      {
        role: "user",
        content: query,
      },
    ]);

    // Extract parsed results from structured output
    const parsedResults = structuredResponse.parsed || structuredResponse;

    // Extract citations/search results from raw response metadata
    const rawResponse = structuredResponse.raw || structuredResponse;
    const rawResponseAny = rawResponse as any;
    const searchResults = rawResponseAny?.response_metadata?.search_results || 
                         rawResponseAny?.additional_kwargs?.search_results || [];
    const citations = rawResponseAny?.response_metadata?.citations || 
                     rawResponseAny?.additional_kwargs?.citations || [];
    
    // Create a map of potential source URLs (prioritize official sources)
    const sourceUrls: string[] = [
      ...(Array.isArray(citations) ? citations : []),
      ...(Array.isArray(searchResults) 
        ? searchResults.map((result: any) => {
            if (typeof result === "string") return result;
            return result.url || result;
          })
        : []),
    ].filter((url): url is string => typeof url === "string" && url.startsWith("http"));

    logger.log(`Received response for ${state}`, {
      casinosCount: parsedResults.length,
      citationsCount: citations.length,
      searchResultsCount: searchResults.length,
      sourceUrlsCount: sourceUrls.length,
    });

    // Ensure parsedResults is an array - throw error if not (Trigger.dev will retry)
    if (!Array.isArray(parsedResults)) {
      const errorMessage = `Structured output failed: expected array but got ${typeof parsedResults} for ${state}`;
      logger.error(errorMessage, { parsedResults, state });
      throw new Error(errorMessage);
    }

    // Validate and filter results, collecting all source URLs
    const casinoResults: CasinoResult[] = parsedResults
      .map((item: any, index: number) => {
        // Collect source URLs from multiple sources:
        // 1. From structured output (if provided as array or string)
        // 2. From Perplexity citations/search results
        const structuredSourceUrls = Array.isArray(item.sourceUrls)
          ? item.sourceUrls
          : item.sourceUrl
          ? [item.sourceUrl]
          : [];

        // Combine structured output URLs with all available citations/search results
        // Remove duplicates
        const allSourceUrls = [
          ...structuredSourceUrls,
          ...sourceUrls,
        ].filter((url, idx, arr) => {
          if (typeof url !== "string" || !url.startsWith("http")) return false;
          return arr.indexOf(url) === idx; // Remove duplicates
        });

        return {
          name: item.name || "",
          type: item.type || "Unknown",
          state: item.state || state,
          sourceUrls: allSourceUrls.length > 0 ? allSourceUrls : undefined,
        };
      })
      .filter(
        (casino: CasinoResult) =>
          casino.name && casino.name.trim() !== "" && casino.state
      );

    logger.log(`Found ${casinoResults.length} casinos for ${state}`, {
      state,
      count: casinoResults.length,
    });

    return casinoResults;
  } catch (error: any) {
    logger.error(`Error searching casinos for ${state}`, { error, state });
    throw error;
  }
}

/**
 * Gets all existing casino names from the database
 * Returns both a Set for case-insensitive lookup and the unique original names array
 */
async function getExistingCasinoNames(): Promise<{
  caseInsensitiveSet: Set<string>;
  originalNames: string[];
}> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  const existingCasinos = await db.select({ name: casinos.name }).from(casinos);
  const allNames = existingCasinos.map((c) => c.name.trim());
  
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
 * Uses Grok (xAI) to deduplicate casino names
 * Returns a map of original name -> standardized name
 */
async function deduplicateCasinoNames(
  casinoNames: string[],
  existingNames: { caseInsensitiveSet: Set<string>; originalNames: string[] }
): Promise<Map<string, string>> {
  if (!process.env.XAI_API_KEY && !process.env.GROK_API_KEY) {
    throw new Error("XAI_API_KEY or GROK_API_KEY environment variable is not set");
  }

  const apiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY;

  // Initialize ChatOpenAI with xAI's Grok endpoint
  // xAI's API is OpenAI-compatible, so we can use ChatOpenAI with their base URL
  const chat = new ChatOpenAI({
    modelName: "grok-4-fast-reasoning",
    apiKey: apiKey,
    configuration: {
      baseURL: "https://api.x.ai/v1",
    },
    temperature: 0.1, // Low temperature for consistent deduplication
    maxTokens: 4000,
  } as any); // Type assertion needed for custom baseURL

  // Create prompt with existing names and new names
  const existingNamesList = existingNames.originalNames.sort();
  const newNamesList = casinoNames.sort();

  const prompt = `You are a data deduplication expert. Your task is to identify duplicate casino names and create a mapping from original names to standardized names.

EXISTING CASINO NAMES IN DATABASE (use these exact names if a new casino matches):
${existingNamesList.length > 0 ? existingNamesList.map((n, i) => `${i + 1}. ${n}`).join("\n") : "None"}

NEW CASINO NAMES TO DEDUPLICATE:
${newNamesList.map((n, i) => `${i + 1}. ${n}`).join("\n")}

RULES:
1. If a new casino name matches an existing name in the database (case-insensitive, ignoring punctuation variations), use the EXACT existing name from the database.
2. If multiple new names refer to the same casino (e.g., "Caesars Palace" and "Caesar's Palace"), standardize them to one canonical name.
3. REMOVE STATE NAMES and generic suffixes from casino names as much as possible. Remove state abbreviations (NJ, MI, PA, WV, NY, CT, etc.) and full state names (New Jersey, Michigan, Pennsylvania, West Virginia, New York, Connecticut, etc.) when they appear as suffixes or separate words. Also remove generic words like "Casino" when they appear as suffixes after the brand name. Examples:
   - "Caesars Palace NJ" → "Caesars Palace"
   - "BetMGM Michigan" → "BetMGM"
   - "DraftKings Casino Pennsylvania" → "DraftKings"
   - "FanDuel Casino WV" → "FanDuel"
   - "Bet365 Casino PA" → "Bet365"
   Only keep state names if they are truly part of the brand name (e.g., "New Jersey Online Casino" if that's the actual brand).
4. Keep names consistent and professional (use full legal names when possible, but without state suffixes).
5. Return a JSON object with "nameMapping" field containing original name -> standardized name pairs.
6. Include ALL names in the mapping, even if they don't change (original -> original).

Return ONLY valid JSON in this format:
{
  "nameMapping": {
    "Original Name 1": "Standardized Name 1",
    "Original Name 2": "Standardized Name 2",
    ...
  }
}`;

  logger.log("Deduplicating casino names with Grok", {
    newNamesCount: casinoNames.length,
    existingNamesCount: existingNames.originalNames.length,
  });

  try {
    // Use structured output with Zod schema
    const chatWithStructure = chat.withStructuredOutput(NameDeduplicationSchema, {
      method: "jsonSchema",
    });

    const response = await chatWithStructure.invoke([
      {
        role: "system",
        content:
          "You are a data quality expert specializing in name deduplication. Always remove state names, abbreviations, and generic suffixes like 'Casino' from casino names unless they are truly part of the brand. Always return valid JSON.",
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

    logger.log("Name deduplication completed", {
      totalMappings: mapping.size,
      uniqueStandardized: uniqueStandardized.size,
      mappedToExisting,
      trulyNew,
      existingNamesProvided: existingNames.originalNames.length,
      newNamesProvided: casinoNames.length,
    });

    return mapping;
  } catch (error: any) {
    logger.error("Error deduplicating casino names with Grok", { error });
    throw error;
  }
}

/**
 * Generates a unique casino code based on name and state
 * Format: 4 consonant letters + state (e.g., "Caesars Palace" in NJ -> "CSSR-NJ")
 */
function generateCasinoCode(name: string, state: string): string {
  // Define vowels to exclude (A, E, I, O, U, and Y)
  const vowels = new Set(["A", "E", "I", "O", "U", "Y"]);
  
  // Extract all consonants from the name (uppercase, remove spaces and punctuation)
  const cleanedName = name.toUpperCase().replace(/[^A-Z]/g, "");
  const consonants = Array.from(cleanedName).filter((char) => !vowels.has(char));
  
  // Take first 4 consonants, pad with 'X' if needed
  let code = consonants.slice(0, 4).join("");
  
  // If we don't have 4 consonants, pad with 'X'
  if (code.length < 4) {
    code = code.padEnd(4, "X");
  }

  return `${code}-${state}`;
}

/**
 * Stores or updates a casino in the database
 */
async function upsertCasino(casino: CasinoResult & { code?: string }): Promise<void> {
  if (!db) {
    throw new Error("Database connection not available");
  }

  // Check if casino already exists (by name and state)
  const existing = await db
    .select()
    .from(casinos)
    .where(and(eq(casinos.name, casino.name), eq(casinos.state, casino.state)))
    .limit(1);

  if (existing.length > 0) {
    // Merge source URLs: combine existing and new, remove duplicates
    const existingUrls = (existing[0].sourceUrls as string[]) || [];
    const newUrls = casino.sourceUrls || [];
    const mergedUrls = [
      ...existingUrls,
      ...newUrls,
    ].filter((url, idx, arr) => {
      if (typeof url !== "string" || !url.startsWith("http")) return false;
      return arr.indexOf(url) === idx; // Remove duplicates
    });

    // Update existing casino
    await db
      .update(casinos)
      .set({
        type: casino.type || existing[0].type,
        code: casino.code || existing[0].code,
        sourceUrls: mergedUrls.length > 0 ? mergedUrls : existing[0].sourceUrls,
        updatedAt: new Date(),
      })
      .where(eq(casinos.id, existing[0].id));

    logger.log(`Updated casino: ${casino.name} in ${casino.state}`, {
      sourceUrlsCount: mergedUrls.length,
    });
  } else {
    // Insert new casino
    await db.insert(casinos).values({
      name: casino.name,
      type: casino.type,
      state: casino.state,
      code: casino.code,
      sourceUrls: casino.sourceUrls || [],
    });

    logger.log(`Inserted new casino: ${casino.name} in ${casino.state}`, {
      sourceUrlsCount: casino.sourceUrls?.length || 0,
      code: casino.code,
    });
  }
}

/**
 * State-specific task: Discovers casinos for a single state
 * Uses Langchain + Perplexity AI (sonar model) to search official state gaming commission sources
 * LangSmith tracing is automatically enabled when LANGSMITH_API_KEY and LANGSMITH_TRACING=true are set
 */
export const discoverCasinosForState = task({
  id: "discover-casinos-for-state",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { code: string; name: string }) => {
    const { code, name } = payload;

    logger.log(`Starting casino discovery for state: ${name} (${code})`, {
      state: code,
      stateName: name,
    });

    metadata
      .set("status", "searching")
      .set("state", code)
      .set("stateName", name);

    try {
      const casinos = await searchCasinosForState(code, name);

      metadata
        .set("status", "completed")
        .set("casinosFound", casinos.length);

      logger.log(`Completed casino discovery for ${code}`, {
        state: code,
        count: casinos.length,
      });

      return casinos;
    } catch (error: any) {
      metadata.set("status", "failed").set("error", error.message);
      logger.error(`Failed to discover casinos for ${code}`, {
        state: code,
        error: error.message,
      });
      throw error;
    }
  },
});

/**
 * Main task: Discovers all licensed/operational casinos in NJ, MI, PA, and WV
 * Uses Langchain + Perplexity AI (sonar model) to search official state gaming commission sources
 * LangSmith tracing is automatically enabled when LANGSMITH_API_KEY and LANGSMITH_TRACING=true are set
 */
export const discoverCasinos = task({
  id: "discover-casinos",
  retry: {
    maxAttempts: 3,
    factor: 2,
    minTimeoutInMs: 1000,
    maxTimeoutInMs: 30000,
  },
  run: async (payload: { states?: Array<{ code: string; name: string }> } = {}) => {
    const targetStates = payload.states || [
      { code: "NJ", name: "New Jersey" },
      { code: "MI", name: "Michigan" },
      { code: "PA", name: "Pennsylvania" },
      { code: "WV", name: "West Virginia" },
    ];

    logger.log("Starting casino discovery pipeline", {
      states: targetStates.map((s) => s.code),
    });

    metadata.set("status", "triggering").set("totalStates", targetStates.length);

    // Trigger all state tasks simultaneously using batchTriggerAndWait
    const batchResults = await discoverCasinosForState.batchTriggerAndWait(
      targetStates.map((state) => ({
        payload: { code: state.code, name: state.name },
      }))
    );

    console.log("Batch results:", batchResults);
    metadata.set("batchResults", JSON.stringify(batchResults));

    logger.log("All state tasks completed", {
      totalTasks: batchResults.runs.length,
    });

    metadata.set("status", "collecting").set("tasksCompleted", batchResults.runs.length);

    // Collect results from all state tasks
    // Note: runs are returned in the same order as the input array
    const allCasinos: CasinoResult[] = [];
    const results: Record<
      string,
      { success: boolean; count: number; error?: string }
    > = {};

    for (let i = 0; i < batchResults.runs.length; i++) {
      const run = batchResults.runs[i];
      const stateInfo = targetStates[i];
      const stateCode = stateInfo.code;

      if (run.ok) {
        // Task succeeded - collect casinos
        const stateCasinos = run.output;
        allCasinos.push(...stateCasinos);
        results[stateCode] = { success: true, count: stateCasinos.length };

        logger.log(`Successfully found ${stateCasinos.length} casinos in ${stateCode}`, {
          state: stateCode,
          count: stateCasinos.length,
        });
      } else {
        // Task failed - log error but continue
        const errorMessage = run.error instanceof Error 
          ? run.error.message 
          : typeof run.error === "string" 
          ? run.error 
          : JSON.stringify(run.error) || "Unknown error";
        logger.error(`Failed to discover casinos in ${stateCode}`, {
          state: stateCode,
          error: errorMessage,
        });
        results[stateCode] = {
          success: false,
          count: 0,
          error: errorMessage,
        };
      }
    }

    // Deduplicate casino names using Grok
    metadata.set("status", "deduplicating").set("totalCasinos", allCasinos.length);

    logger.log(`Deduplicating ${allCasinos.length} casino names with Grok`);

    if (!db) {
      throw new Error("Database connection not available");
    }

    // Get existing casino names from database
    const existingNames = await getExistingCasinoNames();
    logger.log(`Retrieved existing casino names from database`, {
      uniqueExistingNames: existingNames.originalNames.length,
    });

    // Get all unique casino names to deduplicate
    const uniqueCasinoNames = Array.from(
      new Set(allCasinos.map((c) => c.name.trim()))
    );

    logger.log(`Starting deduplication`, {
      newUniqueNames: uniqueCasinoNames.length,
      existingUniqueNames: existingNames.originalNames.length,
      totalCasinosFound: allCasinos.length,
    });

    // Deduplicate names using Grok
    const nameMapping = await deduplicateCasinoNames(uniqueCasinoNames, existingNames);

    // Update all casinos with deduplicated names
    // Create a case-insensitive lookup map for the name mapping
    const caseInsensitiveMapping = new Map<string, string>();
    for (const [original, standardized] of nameMapping.entries()) {
      caseInsensitiveMapping.set(original.toLowerCase().trim(), standardized);
    }

    const deduplicatedCasinos: CasinoResult[] = allCasinos.map((casino) => {
      const lookupKey = casino.name.trim();
      const standardizedName =
        nameMapping.get(lookupKey) ||
        caseInsensitiveMapping.get(lookupKey.toLowerCase()) ||
        lookupKey;
      return {
        ...casino,
        name: standardizedName,
      };
    });

    // Calculate deduplication statistics
    const standardizedUniqueNames = new Set(deduplicatedCasinos.map((c) => c.name));
    const existingNamesLowercase = new Set(
      existingNames.originalNames.map((n) => n.toLowerCase())
    );
    
    // Count how many standardized names match existing names
    let mappedToExisting = 0;
    for (const standardizedName of standardizedUniqueNames) {
      if (existingNamesLowercase.has(standardizedName.toLowerCase())) {
        mappedToExisting++;
      }
    }
    
    const trulyNew = standardizedUniqueNames.size - mappedToExisting;

    logger.log(`Deduplication complete. Updated ${allCasinos.length} casinos with standardized names`, {
      originalUniqueNames: uniqueCasinoNames.length,
      standardizedUniqueNames: standardizedUniqueNames.size,
      mappedToExisting,
      trulyNew,
      totalCasinosFound: allCasinos.length,
    });

    // Generate casino codes for all casinos
    const casinosWithCodes: (CasinoResult & { code: string })[] = deduplicatedCasinos.map(
      (casino) => {
        const code = generateCasinoCode(casino.name, casino.state);
        return {
          ...casino,
          code,
        };
      }
    );

    logger.log(`Generated casino codes for ${casinosWithCodes.length} casinos`);

    // Store all casinos in database
    metadata.set("status", "storing").set("totalCasinos", casinosWithCodes.length);

    logger.log(`Storing ${casinosWithCodes.length} casinos in database`);

    let storedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;

    for (const casino of casinosWithCodes) {
      try {
        // Check if this is a new casino or update
        const existing = await db
          .select()
          .from(casinos)
          .where(
            and(eq(casinos.name, casino.name), eq(casinos.state, casino.state))
          )
          .limit(1);

        if (existing && existing.length > 0) {
          updatedCount++;
        } else {
          storedCount++;
        }

        await upsertCasino(casino);
      } catch (error: any) {
        errorCount++;
        logger.error(`Failed to store casino: ${casino.name}`, {
          casino: casino.name,
          state: casino.state,
          error: error.message,
        });
      }
    }

    metadata
      .set("status", "completed")
      .set("storedCount", storedCount)
      .set("updatedCount", updatedCount)
      .set("errorCount", errorCount);

    const summary = {
      totalFound: allCasinos.length,
      deduplicated: casinosWithCodes.length,
      stored: storedCount,
      updated: updatedCount,
      errors: errorCount,
      byState: results,
    };

    logger.log("Casino discovery completed", summary);

    return summary;
  },
});

