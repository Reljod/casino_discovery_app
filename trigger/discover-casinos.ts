import { task, logger, metadata } from "@trigger.dev/sdk";
import { ChatPerplexity } from "@langchain/community/chat_models/perplexity";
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
  const query = `Find ALL licensed and operational casinos in ${stateFullName} (${state}), including BOTH physical casinos AND online casinos.
    Prioritize official sources including:
    - ${stateFullName} Division of Gaming Enforcement or Gaming Commission
    - ${stateFullName} Gaming Control Board
    - Official state regulatory databases
    - State gaming authority websites
    - Online casino licensing authorities
    
    For each casino (physical or online), provide:
    - Casino name (full legal name)
    - Casino type (e.g., Commercial Casino, Racino, Tribal Casino, Online Casino, etc.)
    - State (${state})
    - Source URLs (array of official regulatory pages or licensing authority websites where this information was found - include all sources that mention this casino)
    
    Include both:
    - Physical/land-based casinos
    - Online casinos licensed to operate in ${stateFullName}
    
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
 * Stores or updates a casino in the database
 */
async function upsertCasino(casino: CasinoResult): Promise<void> {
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
      sourceUrls: casino.sourceUrls || [],
    });

    logger.log(`Inserted new casino: ${casino.name} in ${casino.state}`, {
      sourceUrlsCount: casino.sourceUrls?.length || 0,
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

    // Store all casinos in database
    metadata.set("status", "storing").set("totalCasinos", allCasinos.length);

    logger.log(`Storing ${allCasinos.length} casinos in database`);

    if (!db) {
      throw new Error("Database connection not available");
    }

    let storedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;

    for (const casino of allCasinos) {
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
      stored: storedCount,
      updated: updatedCount,
      errors: errorCount,
      byState: results,
    };

    logger.log("Casino discovery completed", summary);

    return summary;
  },
});

