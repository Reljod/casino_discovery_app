import { useQuery } from "@tanstack/react-query";

const STATE_ABBREV_TO_NAME: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas",
  CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho",
  IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia",
  WI: "Wisconsin", WY: "Wyoming",
};

export function getStateFullName(abbrev: string): string {
  return STATE_ABBREV_TO_NAME[abbrev] || abbrev;
}

export function formatDate(dateString: string | null): string {
  if (!dateString) return "N/A";
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export interface Casino {
  id: number;
  name: string;
  type: string | null;
  state: string;
  code: string | null;
  sourceUrls: string[] | null;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CasinoOffer {
  id: number;
  casinoId: number;
  offerName: string;
  offerType: string | null;
  expectedDeposit: number | null;
  expectedBonus: number | null;
  sources: string[] | null;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CasinoOffersResponse {
  items: CasinoOffer[];
}

async function fetchCasino(id: number): Promise<Casino> {
  const response = await fetch(`/api/casinos/${id}`);
  if (!response.ok) {
    throw new Error("Failed to fetch casino");
  }
  return response.json();
}

async function fetchCasinoOffers(id: number): Promise<CasinoOffersResponse> {
  const response = await fetch(`/api/casinos/${id}/offers`);
  if (!response.ok) {
    throw new Error("Failed to fetch casino offers");
  }
  return response.json();
}

async function fetchCasinoOffer(id: number): Promise<CasinoOffer> {
  const response = await fetch(`/api/casino-offers/${id}`);
  if (!response.ok) {
    throw new Error("Failed to fetch casino offer");
  }
  return response.json();
}

async function fetchCasinoForOffer(id: number): Promise<Casino> {
  const response = await fetch(`/api/casino-offers/${id}/casino`);
  if (!response.ok) {
    throw new Error("Failed to fetch casino");
  }
  return response.json();
}

export function useCasino(casinoId: number | null, enabled: boolean = true) {
  return useQuery<Casino>({
    queryKey: ["casino", casinoId],
    queryFn: () => fetchCasino(casinoId!),
    enabled: enabled && casinoId !== null,
  });
}

export function useCasinoOffers(casinoId: number | null, enabled: boolean = true) {
  return useQuery<CasinoOffersResponse>({
    queryKey: ["casino-offers", casinoId],
    queryFn: () => fetchCasinoOffers(casinoId!),
    enabled: enabled && casinoId !== null,
  });
}

export function useCasinoOffer(offerId: number | null, enabled: boolean = true) {
  return useQuery<CasinoOffer>({
    queryKey: ["casino-offer", offerId],
    queryFn: () => fetchCasinoOffer(offerId!),
    enabled: enabled && offerId !== null,
  });
}

export function useCasinoForOffer(offerId: number | null, enabled: boolean = true) {
  return useQuery<Casino>({
    queryKey: ["casino-for-offer", offerId],
    queryFn: () => fetchCasinoForOffer(offerId!),
    enabled: enabled && offerId !== null,
  });
}

