'use client';

import { LineChart as LineChartIcon } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/shared/empty-state';
import type { HealthTrendPoint } from '@/types/dashboard';

export function HealthTrendChart({
  points,
}: {
  points: Array<HealthTrendPoint | { date: string; score: number }>;
}) {
  if (points.length === 0) {
    return (
      <EmptyState
        icon={LineChartIcon}
        title="No health trend data yet"
        description="Historical website health scores will appear here once completed audits are recorded."
      />
    );
  }

  const normalized = points.map((p) => ({
    date: p.date,
    score: 'averageScore' in p ? p.averageScore : p.score,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={normalized} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 12, fill: '#64748B' }}
            tickLine={false}
            axisLine={{ stroke: '#E2E8F0' }}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fontSize: 12, fill: '#64748B' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '0.5rem',
              fontSize: '12px',
              color: '#0F172A',
            }}
          />
          <Line
            type="monotone"
            dataKey="score"
            name="Health score"
            stroke="#4F46E5"
            strokeWidth={2}
            dot={{ r: 3, fill: '#4F46E5' }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
