import { DataTable } from "@/components/widgets/data-table";
import { PieChartWidget } from "@/components/widgets/pie-chart";
import { LineChartWidget } from "@/components/widgets/line-chart";
import { BarChartWidget } from "@/components/widgets/bar-chart";
import { StatsWidget } from "@/components/widgets/stats";

export default function DashboardPage() {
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
          value="1,234"
          change="+12.5%"
          description="from last month"
        />
        <StatsWidget
          title="Active Users"
          value="8,901"
          change="+5.2%"
          description="from last week"
        />
        <StatsWidget
          title="Revenue"
          value="$45.2K"
          change="+18.3%"
          description="from last month"
        />

        {/* Charts */}
        <div className="lg:col-span-2">
          <LineChartWidget />
        </div>
        <PieChartWidget />

        <div className="lg:col-span-2">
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

