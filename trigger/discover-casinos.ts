import { task, logger, metadata } from "@trigger.dev/sdk/v3";
import Perplexity from "@perplexity-ai/perplexity_ai";
import { db } from "../lib/db";
import { casinos } from "../lib/db/schema";
import { eq, and } from "drizzle-orm";

interface CasinoResult {
  name: string;
  type: string;
  state: string;
  sourceUrl?: string;
}

/**
 * Searches for casinos in a specific state using Perplexity AI
 * Prioritizes official sources (state gaming commissions, regulatory databases)
 */
async function searchCasinosForState(
  state: string,
  stateFullName: string
): Promise<CasinoResult[]> {
  if (!process.env.PERPLEXITY_API_KEY) {
    throw new Error("PERPLEXITY_API_KEY environment variable is not set");
  }

  // Perplexity client automatically reads PERPLEXITY_API_KEY from environment
  const client = new Perplexity();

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
    - Source URL (the official regulatory page or licensing authority website where this information was found)
    
    Include both:
    - Physical/land-based casinos
    - Online casinos licensed to operate in ${stateFullName}
    
    Only include casinos that are currently licensed and operational.`;

  logger.log(`Searching for casinos in ${stateFullName}`, { state, query });

  try {
    const completion = await client.chat.completions.create({
      messages: [
        {
          role: "system",
          content:
            "You are a research assistant that extracts structured data from web search results. Always prioritize official government and regulatory sources.",
        },
        {
          role: "user",
          content: query,
        },
      ],
      model: "sonar",
      temperature: 0.2, // Lower temperature for more consistent, factual responses
      max_tokens: 4000,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "casino_list",
          strict: true,
          schema: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: {
                  type: "string",
                  description: "Full legal name of the casino",
                },
                type: {
                  type: "string",
                  description:
                    "Type of casino (e.g., Commercial Casino, Racino, Tribal Casino, Online Casino)",
                },
                state: {
                  type: "string",
                  description: "State code (e.g., NJ, MI, PA, WV)",
                },
                sourceUrl: {
                  type: "string",
                  description:
                    "URL of the official source where this casino information was found (regulatory website, licensing authority, etc.)",
                },
              },
              required: ["name", "type", "state"],
              additionalProperties: false,
            },
          },
        },
      },
    });

    const messageContent = completion.choices[0]?.message?.content || "";
    
    // Handle content which can be string or array of chunks
    // For structured outputs, content should be a string
    const content =
      typeof messageContent === "string"
        ? messageContent
        : Array.isArray(messageContent)
        ? messageContent
            .map((chunk) => {
              if (typeof chunk === "string") return chunk;
              // Handle different chunk types - for structured outputs we expect text chunks
              if ("text" in chunk) return chunk.text;
              return "";
            })
            .join("")
        : "";

    // Extract citations/search results from Perplexity response for source URLs
    const citations = completion.citations || [];
    const searchResults = completion.search_results || [];
    
    // Create a map of potential source URLs (prioritize official sources)
    const sourceUrls: string[] = [
      ...citations,
      ...searchResults.map((result: any) => result.url || result),
    ].filter((url): url is string => typeof url === "string" && url.startsWith("http"));

    logger.log(`Received response for ${state}`, {
      contentLength: content.length,
      usage: completion.usage,
      citationsCount: citations.length,
      searchResultsCount: searchResults.length,
      sourceUrlsCount: sourceUrls.length,
    });

    // Parse the structured JSON response
    let parsedResults: any[];
    try {
      parsedResults = JSON.parse(content);
    } catch (parseError) {
      logger.error(`Failed to parse structured output for ${state}`, {
        content: content.substring(0, 500),
        error: parseError,
      });
      return [];
    }

    // Ensure parsedResults is an array
    if (!Array.isArray(parsedResults)) {
      logger.warn(`Expected array but got ${typeof parsedResults} for ${state}`);
      return [];
    }

    // Validate and filter results, adding source URLs
    const casinoResults: CasinoResult[] = parsedResults
      .map((item: any, index: number) => {
        // Use sourceUrl from structured output if provided, otherwise use first available source URL
        const sourceUrl =
          item.sourceUrl ||
          (sourceUrls.length > 0
            ? sourceUrls[0] // Use first source URL as fallback
            : undefined);

        return {
          name: item.name || "",
          type: item.type || "Unknown",
          state: item.state || state,
          sourceUrl: sourceUrl,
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
    // Update existing casino
    await db
      .update(casinos)
      .set({
        type: casino.type || existing[0].type,
        sourceUrl: casino.sourceUrl || existing[0].sourceUrl,
        updatedAt: new Date(),
      })
      .where(eq(casinos.id, existing[0].id));

    logger.log(`Updated casino: ${casino.name} in ${casino.state}`);
  } else {
    // Insert new casino
    await db.insert(casinos).values({
      name: casino.name,
      type: casino.type,
      state: casino.state,
      sourceUrl: casino.sourceUrl,
    });

    logger.log(`Inserted new casino: ${casino.name} in ${casino.state}`);
  }
}

/**
 * Main task: Discovers all licensed/operational casinos in NJ, MI, PA, and WV
 * Uses Perplexity AI to search official state gaming commission sources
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

    metadata.set("status", "searching").set("totalStates", targetStates.length);

    const allCasinos: CasinoResult[] = [];
    const results: Record<
      string,
      { success: boolean; count: number; error?: string }
    > = {};

    // Process each state
    for (let i = 0; i < targetStates.length; i++) {
      const stateInfo = targetStates[i];
      const stateCode = stateInfo.code;
      const stateName = stateInfo.name;

      metadata
        .set("status", `searching_${stateCode}`)
        .set("currentState", stateCode)
        .set("progress", ((i + 1) / targetStates.length) * 100);

      logger.log(`Processing state: ${stateName} (${stateCode})`, {
        state: stateCode,
        progress: `${i + 1}/${targetStates.length}`,
      });

      try {
        const stateCasinos = await searchCasinosForState(stateCode, stateName);
        allCasinos.push(...stateCasinos);
        results[stateCode] = { success: true, count: stateCasinos.length };

        logger.log(`Found ${stateCasinos.length} casinos in ${stateCode}`, {
          state: stateCode,
          count: stateCasinos.length,
        });
      } catch (error: any) {
        logger.error(`Failed to search casinos in ${stateCode}`, {
          state: stateCode,
          error: error.message,
        });
        results[stateCode] = {
          success: false,
          count: 0,
          error: error.message,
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

