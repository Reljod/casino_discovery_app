"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useModal } from "@/components/modals/modal-context";

const STATE_ABBREV_TO_NAME: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};

interface TopOffer {
  rank: number;
  state: string;
  casinoName: string;
  offerName: string;
  details: string | null;
  casinoOfferId: number;
}

interface TopOffersResponse {
  items: TopOffer[];
}

async function fetchTopOffers(state: string | null): Promise<TopOffersResponse> {
  const params = new URLSearchParams();
  if (state && state !== "all") {
    params.append("state", state);
  }

  const response = await fetch(`/api/top-offers?${params.toString()}`);
  if (!response.ok) {
    throw new Error("Failed to fetch top offers");
  }
  return response.json();
}

function getStateFullName(abbrev: string): string {
  return STATE_ABBREV_TO_NAME[abbrev] || abbrev;
}

export function TopOffersWidget() {
  const [selectedState, setSelectedState] = useState<string>("all");
  const { openOfferModal } = useModal();

  // First, fetch all data to get available states
  const { data: allData } = useQuery<TopOffersResponse>({
    queryKey: ["top-offers", "all"],
    queryFn: () => fetchTopOffers("all"),
  });

  // Extract unique states from the data
  const availableStates = useMemo(() => {
    if (!allData?.items) return [];
    const states = new Set(allData.items.map((item) => item.state));
    return Array.from(states).sort();
  }, [allData]);

  // Fetch filtered data based on selected state (only if not "all")
  const { data: filteredData, isLoading: isLoadingFiltered, error: filteredError } = useQuery<TopOffersResponse>({
    queryKey: ["top-offers", selectedState],
    queryFn: () => fetchTopOffers(selectedState),
    enabled: selectedState !== "all" && !!allData, // Only fetch when a specific state is selected
  });

  // Use allData when "all" is selected, otherwise use filteredData
  const data = selectedState === "all" ? allData : filteredData;
  const isLoading = selectedState === "all" ? !allData : isLoadingFiltered;
  const error = selectedState === "all" ? undefined : filteredError;

  return (
    <Card className="h-[280px] flex flex-col">
      <CardHeader className="pb-3 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Top Promotional Offers</CardTitle>
          <Select
            id="state-filter"
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            className="w-[140px] h-8 text-xs"
          >
            <option value="all">All States</option>
            {availableStates.map((state) => (
              <option key={state} value={state}>
                {getStateFullName(state)}
              </option>
            ))}
          </Select>
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-hidden">
        {isLoading && (
          <div className="flex items-center justify-center h-full">
            <p className="text-xs text-muted-foreground">Loading...</p>
          </div>
        )}

        {error && (
          <div className="flex items-center justify-center h-full">
            <p className="text-xs text-destructive">Error loading top offers</p>
          </div>
        )}

        {!isLoading && !error && data && (
          <>
            {data.items.length === 0 ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-xs text-muted-foreground">No top offers found</p>
              </div>
            ) : (
              <div className="space-y-2 h-full overflow-y-auto">
                {data.items.map((offer, index) => (
                  <div
                    key={`${offer.casinoOfferId}-${offer.state}-${index}`}
                    onClick={() => openOfferModal(offer.casinoOfferId)}
                    className="border-b pb-2 last:border-b-0 last:pb-0 cursor-pointer hover:bg-muted/50 transition-colors rounded px-2 py-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-medium">#{offer.rank}</span>
                          <span className="text-xs text-muted-foreground">
                            {getStateFullName(offer.state)}
                          </span>
                        </div>
                        <p className="text-xs font-medium">{offer.offerName}</p>
                        <p className="text-xs text-muted-foreground">{offer.casinoName}</p>
                        {offer.details && (
                          <p className="text-xs text-muted-foreground mt-1">{offer.details}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

