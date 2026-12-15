"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { STATUS_COLORS } from "@/components/status";

interface Day {
  label: string;
  success: number;
  partial: number;
  failed: number;
  other: number;
}

export function RunsOverTime({ days }: { days: Day[] }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className="h-64" />;
  return (
    <div className="h-64" role="img" aria-label="Stacked bar chart of runs per day by status">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={days} margin={{ left: -20, right: 4, top: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" strokeOpacity={0.1} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
          <Tooltip cursor={{ fill: "currentColor", fillOpacity: 0.05 }} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="success" name="Success" stackId="a" fill={STATUS_COLORS.success} radius={[0, 0, 0, 0]} />
          <Bar dataKey="partial" name="Partial" stackId="a" fill={STATUS_COLORS.partial} />
          <Bar dataKey="failed" name="Failed" stackId="a" fill={STATUS_COLORS.failed} />
          <Bar dataKey="other" name="Other" stackId="a" fill={STATUS_COLORS.cancelled} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusDonut({ distribution }: { distribution: Record<string, number> }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const data = Object.entries(distribution).map(([name, value]) => ({ name, value }));
  const total = data.reduce((a, b) => a + b.value, 0);
  if (!mounted) return <div className="h-64" />;
  if (!total) return <p className="py-20 text-center text-sm text-muted-foreground">No runs in the last 7 days</p>;
  return (
    <div className="relative h-64" role="img" aria-label="Donut chart of run status distribution">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={3} stroke="none">
            {data.map((d) => (
              <Cell key={d.name} fill={STATUS_COLORS[d.name] ?? "#94a3b8"} />
            ))}
          </Pie>
          <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 -mt-6 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold">{total}</span>
        <span className="text-xs text-muted-foreground">runs</span>
      </div>
    </div>
  );
}
