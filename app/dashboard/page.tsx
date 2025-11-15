"use client";

import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/widgets/data-table";
import { RecentActivitiesWidget } from "@/components/widgets/recent-activities";
import { USMapWidget } from "@/components/widgets/us-map";
import { BarChartWidget } from "@/components/widgets/bar-chart";
import { StatsWidget } from "@/components/widgets/stats";
import { TopOffersWidget } from "@/components/widgets/top-offers";

interface DashboardResponse {
  version: number;
  totalCasinos: number;
  totalStates: number;
  totalPromotions: number;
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
  };

  return (
    <div className="min-h-screen bg-background p-8">
      <div className="mb-8">
        <h1 className="text-4xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground mt-2">
          Overview of your casino discovery analytics
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Stats Widgets */}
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
          title="Total States"
          value={formatNumber(stats.totalStates)}
          change={calculatePercentageChange(
            stats.totalStates,
            stats.previous?.totalStates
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

        {/* Charts */}
        <div className="lg:col-span-2">
          <USMapWidget />
        </div>
        <div className="space-y-6">
          <TopOffersWidget />
          <RecentActivitiesWidget type="casinos" />
          <RecentActivitiesWidget type="offers" />
        </div>

        <div className="lg:col-span-3">
          <BarChartWidget />
        </div>

        {/* Table */}
        <div className="lg:col-span-3">
          <DataTable />
        </div>
      </div>
    </div>
  );
}

