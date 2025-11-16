"use client";

import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/widgets/data-table";
import { RecentActivitiesWidget } from "@/components/widgets/recent-activities";
import { USMapWidget } from "@/components/widgets/us-map";
import { BarChartWidget } from "@/components/widgets/bar-chart";
import { StatsWidget } from "@/components/widgets/stats";
import { TopOffersWidget } from "@/components/widgets/top-offers";
import { ModalProvider } from "@/components/modals/modal-context";
import { CasinoDetailModal } from "@/components/modals/casino-detail-modal";
import { CasinoOfferDetailModal } from "@/components/modals/casino-offer-detail-modal";

interface DashboardResponse {
  version: number;
  totalCasinos: number;
  totalStates: number;
  totalPromotions: number;
  missingCasinos?: number;
  missingCasinoOffers?: number;
  previous?: {
    version: number;
    totalCasinos: number;
    totalStates: number;
    totalPromotions: number;
  };
}

async function fetchDashboardData(): Promise<DashboardResponse> {
  const response = await fetch("/api/dashboard?version=latest");
  if (!response.ok) {
    throw new Error("Failed to fetch dashboard data");
  }
  return response.json();
}

function formatNumber(num: number): string {
  return num.toLocaleString("en-US");
}

function calculatePercentageChange(
  current: number,
  previous: number | undefined
): string {
  if (!previous || previous === 0) {
    return "+0%";
  }
  const change = ((current - previous) / previous) * 100;
  const sign = change >= 0 ? "+" : "";
  return `${sign}${change.toFixed(1)}%`;
}

export default function DashboardPage() {
  const { data, isLoading, error } = useQuery<DashboardResponse>({
    queryKey: ["dashboard"],
    queryFn: fetchDashboardData,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-2">
            Overview of your casino discovery analytics
          </p>
        </div>
        <div className="flex items-center justify-center min-h-[400px]">
          <p className="text-muted-foreground">Loading dashboard data...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background p-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-2">
            Overview of your casino discovery analytics
          </p>
        </div>
        <div className="flex items-center justify-center min-h-[400px]">
          <p className="text-destructive">
            Error loading dashboard data. Please try again later.
          </p>
        </div>
      </div>
    );
  }

  const stats = data || {
    version: 0,
    totalCasinos: 0,
    totalStates: 0,
    totalPromotions: 0,
    missingCasinos: 0,
    missingCasinoOffers: 0,
  };

  return (
    <ModalProvider>
      <div className="min-h-screen bg-background p-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-2">
            Overview of your casino discovery analytics
          </p>
        </div>

        <div className="space-y-6">
        {/* Top Row: Stats + Map (2/3) and Sidebar (1/3) */}
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Left Side: Stats Widgets + US Map (2/3 width) */}
          <div className="flex-1 lg:w-2/3 space-y-6">
            {/* Stats Widgets */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <StatsWidget
                title="Total Casinos"
                value={formatNumber(stats.totalCasinos)}
                change={calculatePercentageChange(
                  stats.totalCasinos,
                  stats.previous?.totalCasinos
                )}
                description="from last day"
              />
              <StatsWidget
                title="Total Promotions"
                value={formatNumber(stats.totalPromotions)}
                change={calculatePercentageChange(
                  stats.totalPromotions,
                  stats.previous?.totalPromotions
                )}
                description="from last day"
              />
              <StatsWidget
                title="Total Missing Casinos"
                value={formatNumber(stats.missingCasinos ?? 0)}
                change={calculatePercentageChange(
                  stats.totalCasinos,
                  stats.previous?.totalCasinos
                )}
                description="from last day"
                variant="red"
              />
              <StatsWidget
                title="Total Missing Offers"
                value={formatNumber(stats.missingCasinoOffers ?? 0)}
                change={calculatePercentageChange(
                  stats.totalPromotions,
                  stats.previous?.totalPromotions
                )}
                description="from last day"
                variant="red"
              />
            </div>
            {/* US State Coverage Map */}
            <USMapWidget />
          </div>

          {/* Right Side: Top Offers + Recent Activities (1/3 width) */}
          <div className="lg:w-1/3 space-y-6">
            <TopOffersWidget />
            <RecentActivitiesWidget type="casinos" />
            <RecentActivitiesWidget type="offers" />
          </div>
        </div>

        {/* Bar Chart - Full Width */}
        <div>
          <BarChartWidget />
        </div>

        {/* Table - Full Width */}
        <div>
          <DataTable />
        </div>
      </div>
      <CasinoDetailModal />
      <CasinoOfferDetailModal />
    </div>
    </ModalProvider>
  );
}


