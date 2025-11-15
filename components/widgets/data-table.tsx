"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const mockTableData = [
  {
    id: 1,
    casino: "Casino Royal",
    games: 450,
    players: 12500,
    revenue: "$125,000",
    status: "Active",
  },
  {
    id: 2,
    casino: "Lucky Stars",
    games: 320,
    players: 8900,
    revenue: "$98,500",
    status: "Active",
  },
  {
    id: 3,
    casino: "Golden Palace",
    games: 280,
    players: 6700,
    revenue: "$76,200",
    status: "Active",
  },
  {
    id: 4,
    casino: "Diamond Casino",
    games: 520,
    players: 15200,
    revenue: "$145,800",
    status: "Active",
  },
  {
    id: 5,
    casino: "Vegas Dreams",
    games: 380,
    players: 10300,
    revenue: "$112,400",
    status: "Active",
  },
];

export function DataTable() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Top Casinos</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b">
                <th className="text-left p-4 font-medium">Casino</th>
                <th className="text-left p-4 font-medium">Games</th>
                <th className="text-left p-4 font-medium">Players</th>
                <th className="text-left p-4 font-medium">Revenue</th>
                <th className="text-left p-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {mockTableData.map((row) => (
                <tr key={row.id} className="border-b hover:bg-muted/50">
                  <td className="p-4">{row.casino}</td>
                  <td className="p-4">{row.games}</td>
                  <td className="p-4">{row.players.toLocaleString()}</td>
                  <td className="p-4">{row.revenue}</td>
                  <td className="p-4">
                    <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-800">
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

