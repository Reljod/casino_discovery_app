"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp } from "lucide-react";

interface StatsWidgetProps {
  title: string;
  value: string;
  change: string;
  description: string;
  variant?: "default" | "red";
}

export function StatsWidget({
  title,
  value,
  change,
  description,
  variant = "default",
}: StatsWidgetProps) {
  const valueColorClass = variant === "red" ? "text-red-600" : "";
  
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <TrendingUp className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${valueColorClass}`}>{value}</div>
        <p className="text-xs text-muted-foreground mt-1">
          <span className="text-green-600">{change}</span> {description}
        </p>
      </CardContent>
    </Card>
  );
}

