"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

const mockData = [
  { name: "Monday", visits: 4000, signups: 2400 },
  { name: "Tuesday", visits: 3000, signups: 1398 },
  { name: "Wednesday", visits: 2000, signups: 9800 },
  { name: "Thursday", visits: 2780, signups: 3908 },
  { name: "Friday", visits: 1890, signups: 4800 },
  { name: "Saturday", visits: 2390, signups: 3800 },
  { name: "Sunday", visits: 3490, signups: 4300 },
];

export function BarChartWidget() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Weekly Activity</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={mockData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Bar dataKey="visits" fill="#8884d8" name="Visits" />
            <Bar dataKey="signups" fill="#82ca9d" name="Signups" />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

