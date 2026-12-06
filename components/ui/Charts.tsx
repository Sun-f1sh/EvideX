"use client";

import { useMemo, useState } from "react";
import { cx } from "@/lib/format";

const GRID = "#DED5C5";
const TEXT = "#817D73";

export interface Point {
  label: string;
  values: Record<string, number>;
}

export interface Series {
  key: string;
  label: string;
  color: string;
}

function niceMax(value: number): number {
  if (value <= 4) return Math.max(1, value);
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalised = value / magnitude;
  const step = normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10;
  return step * magnitude;
}

export function LineChart({
  points,
  series,
  height = 220,
  ariaLabel,
  yUnit = "verifications",
}: {
  points: Point[];
  series: Series[];
  height?: number;
  ariaLabel: string;
  yUnit?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const width = 640;
  const padding = { top: 12, right: 12, bottom: 26, left: 30 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = useMemo(() => {
    const all = points.flatMap((point) => series.map((entry) => point.values[entry.key] ?? 0));
    return niceMax(Math.max(1, ...all));
  }, [points, series]);
  const stepX = points.length > 1 ? plotWidth / (points.length - 1) : plotWidth;
  const tickCount = 4;
  const labelEvery = Math.max(1, Math.ceil(points.length / 7));

  const total = points.reduce((sum, point) => sum + series.reduce((inner, entry) => inner + (point.values[entry.key] ?? 0), 0), 0);

  if (!points.length) {
    return <p className="py-12 text-center text-xs text-warm-grey">No data in this range.</p>;
  }

  return (
    <div className="relative">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {series.map((entry) => (
          <span key={entry.key} className="inline-flex items-center gap-1.5 text-[11px] text-warm-grey">
            <span className="h-[2px] w-3" style={{ backgroundColor: entry.color }} aria-hidden="true" />
            {entry.label}
          </span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={`${ariaLabel}. ${total} total ${yUnit}.`}
        preserveAspectRatio="xMidYMid meet"
      >
        {Array.from({ length: tickCount + 1 }).map((_, index) => {
          const value = (maxValue / tickCount) * index;
          const y = padding.top + plotHeight - (value / maxValue) * plotHeight;
          return (
            <g key={index}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke={GRID} strokeWidth="0.6" />
              <text x={padding.left - 6} y={y + 3.5} textAnchor="end" fontSize="9" fill={TEXT} className="tnum">
                {Math.round(value)}
              </text>
            </g>
          );
        })}

        {series.map((entry) => {
          const path = points
            .map((point, index) => {
              const x = padding.left + index * stepX;
              const y = padding.top + plotHeight - ((point.values[entry.key] ?? 0) / maxValue) * plotHeight;
              return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(" ");
          return (
            <g key={entry.key}>
              {points.length === 1 ? null : <path d={path} fill="none" stroke={entry.color} strokeWidth="1.8" strokeLinejoin="round" />}
              {points.map((point, index) => {
                const x = padding.left + index * stepX;
                const y = padding.top + plotHeight - ((point.values[entry.key] ?? 0) / maxValue) * plotHeight;
                return (
                  <circle
                    key={index}
                    cx={x}
                    cy={y}
                    r={active === index ? 3.4 : 2}
                    fill={entry.color}
                    onMouseEnter={() => setActive(index)}
                    onMouseLeave={() => setActive(null)}
                  >
                    <title>{`${point.label}: ${point.values[entry.key] ?? 0} ${entry.label}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}

        {points.map((point, index) =>
          index % labelEvery === 0 || index === points.length - 1 ? (
            <text
              key={point.label}
              x={padding.left + index * stepX}
              y={height - 8}
              textAnchor="middle"
              fontSize="8.5"
              fill={TEXT}
            >
              {point.label.slice(5)}
            </text>
          ) : null
        )}
      </svg>
      <p className="mt-1 min-h-[18px] text-[11px] text-warm-grey">
        {active !== null ? (
          <span className="tnum">
            {points[active].label} · {series.map((entry) => `${entry.label}: ${points[active].values[entry.key] ?? 0}`).join(" · ")}
          </span>
        ) : (
          `Hover a point for the daily figure · ${total} total`
        )}
      </p>
    </div>
  );
}

export function BarChart({
  bars,
  height = 200,
  color = "#B49353",
  ariaLabel,
}: {
  bars: Array<{ label: string; value: number }>;
  height?: number;
  color?: string;
  ariaLabel: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const width = 640;
  const padding = { top: 12, right: 8, bottom: 28, left: 30 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const max = niceMax(Math.max(1, ...bars.map((bar) => bar.value)));
  const slot = plotWidth / Math.max(1, bars.length);
  const barWidth = Math.min(38, slot * 0.6);
  const labelEvery = Math.max(1, Math.ceil(bars.length / 8));
  const total = bars.reduce((sum, bar) => sum + bar.value, 0);

  if (!bars.length) return <p className="py-12 text-center text-xs text-warm-grey">No data in this range.</p>;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`${ariaLabel}. ${total} total records.`}>
        {Array.from({ length: 4 }).map((_, index) => {
          const value = (max / 4) * index;
          const y = padding.top + plotHeight - (value / max) * plotHeight;
          return (
            <g key={index}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke={GRID} strokeWidth="0.6" />
              <text x={padding.left - 6} y={y + 3.5} textAnchor="end" fontSize="9" fill={TEXT} className="tnum">
                {Math.round(value)}
              </text>
            </g>
          );
        })}
        {bars.map((bar, index) => {
          const barHeight = (bar.value / max) * plotHeight;
          const x = padding.left + slot * index + (slot - barWidth) / 2;
          const y = padding.top + plotHeight - barHeight;
          return (
            <g key={`${bar.label}-${index}`} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(1, barHeight)}
                fill={active === index ? "#171714" : color}
                rx="1.5"
              >
                <title>{`${bar.label}: ${bar.value}`}</title>
              </rect>
              {index % labelEvery === 0 || index === bars.length - 1 ? (
                <text x={x + barWidth / 2} y={height - 9} textAnchor="middle" fontSize="8.5" fill={TEXT}>
                  {bar.label.length > 12 ? bar.label.slice(0, 11) + "…" : bar.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <p className="mt-1 min-h-[18px] text-[11px] text-warm-grey">
        {active !== null ? (
          <span className="tnum">
            {bars[active].label} · {bars[active].value}
          </span>
        ) : (
          `Hover a bar for the exact count · ${total} total`
        )}
      </p>
    </div>
  );
}

export function DonutChart({
  segments,
  centerLabel,
  centerValue,
  size = 168,
  ariaLabel,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  centerLabel?: string;
  centerValue?: string | number;
  size?: number;
  ariaLabel: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 60;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 160 160" className="h-full w-full" role="img" aria-label={`${ariaLabel}. ${total} total.`}>
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#F3EBDD" strokeWidth="16" />
          {total > 0
            ? segments.map((segment) => {
                const length = (segment.value / total) * circumference;
                const dash = `${length} ${circumference - length}`;
                const element = (
                  <circle
                    key={segment.label}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={segment.color}
                    strokeWidth="16"
                    strokeDasharray={dash}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 80 80)"
                  >
                    <title>{`${segment.label}: ${segment.value}`}</title>
                  </circle>
                );
                offset += length;
                return element;
              })
            : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="tnum font-serif text-2xl leading-none text-ink">{centerValue ?? total}</span>
          {centerLabel ? <span className="mt-1 text-[10px] uppercase tracking-[0.12em] text-warm-grey">{centerLabel}</span> : null}
        </div>
      </div>
      <ul className="min-w-[150px] flex-1 space-y-2">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2 text-ink-deep">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: segment.color }} aria-hidden="true" />
              {segment.label}
            </span>
            <span className="tnum text-warm-grey">{segment.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HorizonBars({
  rows,
  color = "#B49353",
  emptyLabel = "No records",
}: {
  rows: Array<{ label: string; value: number; note?: string }>;
  color?: string;
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (!rows.length) return <p className="py-8 text-center text-xs text-warm-grey">{emptyLabel}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-xs text-ink-deep" title={row.label}>
              {row.label}
            </span>
            <span className="tnum shrink-0 text-xs text-warm-grey">
              {row.value}
              {row.note ? <span className="ml-1.5 text-[10px] text-warm-grey/80">{row.note}</span> : null}
            </span>
          </div>
          <div className="mt-1 h-[5px] w-full overflow-hidden rounded-full bg-parchment">
            <div
              className={cx("h-full rounded-full transition-[width] duration-300")}
              style={{ width: `${Math.max(2, (row.value / max) * 100)}%`, backgroundColor: color }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
