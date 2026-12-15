"use client";

import { RunsOverTime, StatusDonut } from "@/components/dashboard-charts";

export function DashboardCharts({ kind, days, distribution }: { kind: "bars" | "donut"; days: Parameters<typeof RunsOverTime>[0]["days"]; distribution: Record<string, number> }) {
  return kind === "bars" ? <RunsOverTime days={days} /> : <StatusDonut distribution={distribution} />;
}
