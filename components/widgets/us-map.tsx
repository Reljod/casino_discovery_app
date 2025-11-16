"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
} from "react-simple-maps";
import { geoCentroid } from "d3-geo";

const geoUrl = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";

interface StateStats {
  state: string;
  casinoCount: number;
  offerCount: number;
  missingCasinos?: number;
  missingOffers?: number;
}

interface StatesResponse {
  version: number;
  previousVersion?: number;
  states: StateStats[];
  previousStates?: StateStats[];
}

// Supported states: NJ, MI, PA, WV
const SUPPORTED_STATES = new Set(["NJ", "MI", "PA", "WV"]);

// Color scale for supported states
const getStateColor = (value: number, maxValue: number, metric: "casinos" | "offers" | "missing" | "missingOffers"): string => {
  if (value === 0) return "#e5e7eb"; // gray for 0
  const intensity = Math.min(value / maxValue, 1);
  
  if (metric === "missing" || metric === "missingOffers") {
    // Red gradient from light to dark for missing casinos/offers
    const hue = 0; // red
    const saturation = 60 + intensity * 40; // 60-100%
    const lightness = 90 - intensity * 40; // 90-50%
    return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  } else if (metric === "offers") {
    // Yellow gradient from light to dark for casino offers
    const hue = 45; // yellow
    const saturation = 70 + intensity * 30; // 70-100%
    const lightness = 85 - intensity * 35; // 85-50%
    return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  } else {
    // Blue gradient from light to dark for casinos
    const hue = 210; // blue
    const saturation = 60 + intensity * 40; // 60-100%
    const lightness = 90 - intensity * 40; // 90-50%
    return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  }
};

// State name mapping for display (abbreviation -> full name)
const STATE_NAMES: Record<string, string> = {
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

// Reverse mapping: full name -> abbreviation
const STATE_NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(STATE_NAMES).map(([code, name]) => [name, code])
);

async function fetchStateStats(): Promise<StatesResponse> {
  const response = await fetch("/api/dashboard/states?version=latest&includePrevious=true");
  if (!response.ok) {
    throw new Error("Failed to fetch state statistics");
  }
  return response.json();
}

interface TooltipData {
  stateCode: string;
  stateName: string;
  casinoCount: number;
  offerCount: number;
  missingCasinos: number;
  missingOffers: number;
  x: number;
  y: number;
}

export function USMapWidget() {
  const [metric, setMetric] = useState<"casinos" | "offers" | "missing" | "missingOffers">("missing");
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);

  const { data, isLoading, error } = useQuery<StatesResponse>({
    queryKey: ["state-stats"],
    queryFn: fetchStateStats,
  });

  // Create maps of state codes to stats
  const stateStatsMap = new Map<string, StateStats>();
  const previousStatsMap = new Map<string, StateStats>();
  
  if (data?.states) {
    data.states.forEach((stat) => {
      stateStatsMap.set(stat.state, stat);
    });
  }
  
  if (data?.previousStates) {
    data.previousStates.forEach((stat) => {
      previousStatsMap.set(stat.state, stat);
    });
  }

  // Calculate value based on selected metric
  const getValue = (stateCode: string): number => {
    const stats = stateStatsMap.get(stateCode);
    
    if (metric === "missing") {
      // Use the missingCasinos field from the API, which correctly calculates
      // casinos that exist in current version but not in previous version
      return stats?.missingCasinos ?? 0;
    } else if (metric === "missingOffers") {
      // Use the missingOffers field from the API, which correctly calculates
      // offers that exist in current version but not in previous version
      return stats?.missingOffers ?? 0;
    } else if (metric === "casinos") {
      return stats?.casinoCount ?? 0;
    } else {
      return stats?.offerCount ?? 0;
    }
  };

  // Calculate max value for color scaling
  const maxValue = data?.states
    ? Math.max(
        ...data.states.map((s) => {
          if (metric === "missing") {
            // Use the missingCasinos field from the API
            return s.missingCasinos ?? 0;
          } else if (metric === "missingOffers") {
            // Use the missingOffers field from the API
            return s.missingOffers ?? 0;
          } else if (metric === "casinos") {
            return s.casinoCount ?? 0;
          } else {
            return s.offerCount ?? 0;
          }
        })
      )
    : 0;

  // Helper function to get all stats for a state
  const getStateInfo = (stateCode: string) => {
    const stats = stateStatsMap.get(stateCode);
    const casinoCount = stats?.casinoCount ?? 0;
    const offerCount = stats?.offerCount ?? 0;
    // Use the missingCasinos field from the API, which correctly calculates
    // casinos that exist in current version but not in previous version
    const missingCasinos = stats?.missingCasinos ?? 0;
    // Use the missingOffers field from the API, which correctly calculates
    // offers that exist in current version but not in previous version
    const missingOffers = stats?.missingOffers ?? 0;
    
    return {
      casinoCount,
      offerCount,
      missingCasinos,
      missingOffers,
    };
  };

  // Handle mouse move on geography
  const handleGeographyMouseMove = (
    geo: any,
    event: any
  ) => {
    const stateCode = (geo.properties?.name ? STATE_NAME_TO_CODE[geo.properties.name] : "") ||
                     geo.properties?.STUSPS || 
                     geo.properties?.stusps || 
                     geo.properties?.postal || 
                     geo.properties?.abbrev ||
                     "";
    
    if (!stateCode) return;

    const stateName = STATE_NAMES[stateCode] || stateCode;
    const info = getStateInfo(stateCode);
    
    // Get mouse position relative to the map container
    const mapContainer = (event.currentTarget || event.target)?.closest('svg')?.parentElement;
    if (!mapContainer) return;
    
    const rect = mapContainer.getBoundingClientRect();
    const clientX = event.clientX || (event.nativeEvent?.clientX);
    const clientY = event.clientY || (event.nativeEvent?.clientY);
    
    if (clientX === undefined || clientY === undefined) return;
    
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    setTooltip({
      stateCode,
      stateName,
      casinoCount: info.casinoCount,
      offerCount: info.offerCount,
      missingCasinos: info.missingCasinos,
      missingOffers: info.missingOffers,
      x,
      y,
    });
  };

  // Handle mouse leave
  const handleGeographyMouseLeave = () => {
    setTooltip(null);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>US State Coverage</CardTitle>
          <Select
            value={metric}
            onChange={(e) =>
              setMetric(e.target.value as "casinos" | "offers" | "missing" | "missingOffers")
            }
            className="w-48"
          >
            <option value="casinos">Number of Casinos</option>
            <option value="offers">Number of Casino Offers</option>
            <option value="missing">Missing Casinos</option>
            <option value="missingOffers">Missing Casino Offers</option>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading && (
          <div className="flex items-center justify-center h-[400px]">
            <p className="text-muted-foreground">Loading map data...</p>
          </div>
        )}
        {error && (
          <div className="flex items-center justify-center h-[400px]">
            <p className="text-destructive">
              Error loading map data. Please try again later.
            </p>
          </div>
        )}
        {!isLoading && !error && data && (
          <div className="w-full relative">
            <ComposableMap
              projection="geoAlbersUsa"
              projectionConfig={{
                scale: 1000,
                center: [0, 0],
              }}
              width={800}
              height={500}
              style={{ width: "100%", height: "auto" }}
            >
              <Geographies geography={geoUrl}>
                {({ geographies }: { geographies: any[] }) => {
                  return geographies.map((geo: any) => {
                    // Get state code from properties
                    // Prioritize converting full state name to abbreviation (most reliable for this TopoJSON)
                    const stateCode = (geo.properties?.name ? STATE_NAME_TO_CODE[geo.properties.name] : "") ||
                                     geo.properties?.STUSPS || 
                                     geo.properties?.stusps || 
                                     geo.properties?.postal || 
                                     geo.properties?.abbrev ||
                                     "";
                    const isSupported = SUPPORTED_STATES.has(stateCode);
                    const value = getValue(stateCode);

                    // Color: supported states get colored, unsupported get gray/transparent
                    const fill = isSupported && value > 0
                      ? getStateColor(value, maxValue, metric)
                      : isSupported && value === 0
                      ? "#e5e7eb" // light gray for supported states with 0
                      : "#f3f4f6"; // light gray for unsupported

                    // Stroke: gray borders for all states
                    const stroke = "#9ca3af"; // gray border

                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={0.5}
                        onMouseMove={(event) => handleGeographyMouseMove(geo, event)}
                        onMouseLeave={handleGeographyMouseLeave}
                        style={{
                          default: { outline: "none" },
                          hover: {
                            fill: isSupported && value > 0
                              ? getStateColor(value, maxValue, metric)
                              : isSupported && value === 0
                              ? "#e5e7eb"
                              : "#e5e7eb",
                            outline: "none",
                            cursor: "pointer",
                          },
                          pressed: { outline: "none" },
                        }}
                      />
                    );
                  });
                }}
              </Geographies>
              {/* Add markers with counts for supported states */}
              <Geographies geography={geoUrl}>
                {({ geographies }: { geographies: any[] }) => {
                  return geographies
                    .filter((geo: any) => {
                      // Get state code from properties
                      // Prioritize converting full state name to abbreviation (most reliable for this TopoJSON)
                      const stateCode = (geo.properties?.name ? STATE_NAME_TO_CODE[geo.properties.name] : "") ||
                                       geo.properties?.STUSPS || 
                                       geo.properties?.stusps || 
                                       geo.properties?.postal || 
                                       geo.properties?.abbrev ||
                                       "";
                      return SUPPORTED_STATES.has(stateCode);
                    })
                    .map((geo: any) => {
                      // Get state code from properties
                      // Prioritize converting full state name to abbreviation (most reliable for this TopoJSON)
                      const stateCode = (geo.properties?.name ? STATE_NAME_TO_CODE[geo.properties.name] : "") ||
                                       geo.properties?.STUSPS || 
                                       geo.properties?.stusps || 
                                       geo.properties?.postal || 
                                       geo.properties?.abbrev ||
                                       "";
                      const value = getValue(stateCode);

                      // Only show marker if value > 0
                      if (value === 0) return null;

                      // Get centroid for marker placement
                      // react-simple-maps already converts TopoJSON to GeoJSON features
                      const centroid = geoCentroid(geo);

                      return (
                        <Marker key={`marker-${geo.rsmKey}`} coordinates={centroid}>
                          <g>
                            <text
                              textAnchor="middle"
                              fontSize={10}
                              fontWeight="600"
                              fill="#374151"
                              dy="-8"
                              style={{
                                pointerEvents: "none",
                                textShadow:
                                  "0 0 3px white, 0 0 3px white, 0 0 3px white",
                              }}
                            >
                              {stateCode}
                            </text>
                            <text
                              textAnchor="middle"
                              fontSize={12}
                              fontWeight="bold"
                              fill="#1f2937"
                              dy="6"
                              style={{
                                pointerEvents: "none",
                                textShadow:
                                  "0 0 3px white, 0 0 3px white, 0 0 3px white",
                              }}
                            >
                              {value}
                            </text>
                          </g>
                        </Marker>
                      );
                    })
                    .filter(Boolean);
                }}
              </Geographies>
              {/* Add state code labels for all states */}
              <Geographies geography={geoUrl}>
                {({ geographies }: { geographies: any[] }) => {
                  return geographies
                    .filter((geo: any) => {
                      // Get state code from properties
                      const stateCode = (geo.properties?.name ? STATE_NAME_TO_CODE[geo.properties.name] : "") ||
                                       geo.properties?.STUSPS || 
                                       geo.properties?.stusps || 
                                       geo.properties?.postal || 
                                       geo.properties?.abbrev ||
                                       "";
                      // Only show labels for unsupported states (supported states already have labels with counts)
                      return stateCode && !SUPPORTED_STATES.has(stateCode);
                    })
                    .map((geo: any) => {
                      // Get state code from properties
                      const stateCode = (geo.properties?.name ? STATE_NAME_TO_CODE[geo.properties.name] : "") ||
                                       geo.properties?.STUSPS || 
                                       geo.properties?.stusps || 
                                       geo.properties?.postal || 
                                       geo.properties?.abbrev ||
                                       "";
                      
                      // Get centroid for marker placement
                      const centroid = geoCentroid(geo);

                      return (
                        <Marker key={`label-${geo.rsmKey}`} coordinates={centroid}>
                          <text
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight="500"
                            fill="#6b7280"
                            style={{
                              pointerEvents: "none",
                              textShadow:
                                "0 0 2px white, 0 0 2px white",
                            }}
                          >
                            {stateCode}
                          </text>
                        </Marker>
                      );
                    });
                }}
              </Geographies>
            </ComposableMap>
            {/* Tooltip */}
            {tooltip && (
              <div
                className="absolute z-50 bg-popover border border-border rounded-lg shadow-lg p-3 pointer-events-none min-w-[180px]"
                style={{
                  left: `${Math.min(tooltip.x + 10, 800 - 200)}px`,
                  top: `${Math.max(tooltip.y - 10, 10)}px`,
                  transform: tooltip.y < 100 ? 'translateY(0)' : 'translateY(-100%)',
                }}
              >
                <div className="text-sm font-semibold mb-2 text-popover-foreground">
                  {tooltip.stateName}
                </div>
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Casinos:</span>
                    <span className="font-medium text-popover-foreground">{tooltip.casinoCount}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Offers:</span>
                    <span className="font-medium text-popover-foreground">{tooltip.offerCount}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Missing Casinos:</span>
                    <span className="font-medium text-popover-foreground">{tooltip.missingCasinos}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Missing Offers:</span>
                    <span className="font-medium text-popover-foreground">{tooltip.missingOffers}</span>
                  </div>
                </div>
              </div>
            )}
            <div className="mt-4 flex items-center justify-center gap-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <div className={`w-4 h-4 rounded ${
                  metric === "missing" || metric === "missingOffers"
                    ? "bg-red-200" 
                    : metric === "offers" 
                    ? "bg-yellow-200" 
                    : "bg-blue-200"
                }`}></div>
                <span>Supported States</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 bg-gray-200 rounded"></div>
                <span>Unsupported States</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

