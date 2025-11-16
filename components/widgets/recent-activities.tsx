"use client";

import { useEffect, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useModal } from "@/components/modals/modal-context";

interface RecentCasino {
  id: number;
  name: string;
  state: string;
  createdAt: string | null;
}

interface RecentCasinoOffer {
  id: number;
  offerName: string;
  casinoId: number;
  casinoName: string;
  createdAt: string | null;
}

interface RecentActivitiesResponse {
  items: RecentCasino[] | RecentCasinoOffer[];
  nextCursor: string | null;
}

interface RecentActivitiesWidgetProps {
  type: "casinos" | "offers";
}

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

function formatDate(dateString: string | null): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  return `${month}/${day}/${year}`;
}

function getStateFullName(abbrev: string): string {
  return STATE_ABBREV_TO_NAME[abbrev] || abbrev;
}

async function fetchRecentActivities(
  type: "casinos" | "offers",
  pageParam: string | null
): Promise<RecentActivitiesResponse> {
  const params = new URLSearchParams({
    type,
    limit: "20",
  });
  if (pageParam) {
    params.append("cursor", pageParam);
  }

  const response = await fetch(`/api/recent-activities?${params.toString()}`);
  if (!response.ok) {
    throw new Error("Failed to fetch recent activities");
  }
  return response.json();
}

export function RecentActivitiesWidget({ type }: RecentActivitiesWidgetProps) {
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const { openCasinoModal, openOfferModal } = useModal();

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    error,
  } = useInfiniteQuery({
    queryKey: ["recent-activities", type],
    queryFn: ({ pageParam }) => fetchRecentActivities(type, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: null as string | null,
  });

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { threshold: 0.1 }
    );

    const currentRef = loadMoreRef.current;
    if (currentRef) {
      observer.observe(currentRef);
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef);
      }
    };
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const title = type === "casinos" ? "Recently Added Casinos" : "Recently Added Promotional Offers";

  if (isLoading) {
    return (
      <Card className="h-[267px] flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-muted-foreground">Loading...</p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="h-[267px] flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-destructive">Error loading activities</p>
        </CardContent>
      </Card>
    );
  }

  const pages = data?.pages ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allItems: any = pages.flatMap((page: any) => page.items);

  if (allItems.length === 0) {
    return (
      <Card className="h-[267px] flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <p className="text-xs text-muted-foreground">No activities found</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="h-[267px] flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 overflow-hidden">
        <div className="space-y-2 h-full overflow-y-auto">
          {type === "casinos" ? (
            <>
              {(allItems as RecentCasino[]).map((casino) => (
                <div
                  key={casino.id}
                  onClick={() => openCasinoModal(casino.id)}
                  className="border-b pb-2 last:border-b-0 last:pb-0 cursor-pointer hover:bg-muted/50 transition-colors rounded px-2 py-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-xs font-medium">
                        Added new casino "{casino.name}" in "{getStateFullName(casino.state)}"
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(casino.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              {(allItems as RecentCasinoOffer[]).map((offer) => (
                <div
                  key={offer.id}
                  onClick={() => openOfferModal(offer.id)}
                  className="border-b pb-2 last:border-b-0 last:pb-0 cursor-pointer hover:bg-muted/50 transition-colors rounded px-2 py-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-xs font-medium">
                        {offer.offerName} at {offer.casinoName}
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(offer.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
          <div ref={loadMoreRef} className="h-4">
            {isFetchingNextPage && (
              <p className="text-xs text-muted-foreground text-center py-2">
                Loading more...
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

