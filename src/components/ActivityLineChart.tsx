"use client";

import { useState } from "react";
import { TrendingUp } from "lucide-react";

export interface HourlyStatPoint {
  hour: string;
  visits: number;
  umumVisits?: number;
  actions: number;
}

interface ActivityLineChartProps {
  data: HourlyStatPoint[];
}

export function ActivityLineChart({ data }: ActivityLineChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const width = 720;
  const height = 220;
  const padLeft = 40;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    4,
    ...data.map((d) => Math.max(d.visits, d.umumVisits ?? 0, d.actions))
  );
  const yTicks = [0, Math.ceil(maxVal / 2), maxVal];

  const getX = (idx: number) => {
    if (data.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (data.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    return padTop + plotH - (val / maxVal) * plotH;
  };

  const visitsPoints = data
    .map((d, i) => `${getX(i)},${getY(d.visits)}`)
    .join(" ");
  const umumPoints = data
    .map((d, i) => `${getX(i)},${getY(d.umumVisits ?? 0)}`)
    .join(" ");
  const actionsPoints = data
    .map((d, i) => `${getX(i)},${getY(d.actions)}`)
    .join(" ");

  const visitsAreaPath =
    data.length > 0
      ? `M ${getX(0)},${padTop + plotH} ` +
        data.map((d, i) => `L ${getX(i)},${getY(d.visits)}`).join(" ") +
        ` L ${getX(data.length - 1)},${padTop + plotH} Z`
      : "";

  const activePoint =
    hoverIndex !== null && data[hoverIndex]
      ? data[hoverIndex]
      : data[data.length - 1] ?? null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Statistik Kunjungan &amp; Aktivitas Per Jam (WIB)
            </h3>
            <p className="text-[11px] text-slate-500">
              Kunjungan Landing Page &amp; Halaman Umum dipisahkan pada grafik.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3.5 text-xs font-bold">
          <span className="inline-flex items-center gap-1.5 text-emerald-700">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
            Landing Page
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-700">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Halaman Umum
          </span>
          <span className="inline-flex items-center gap-1.5 text-blue-900">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-900" />
            Aktivitas Foto &amp; Cetak
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
          Belum ada data statistik untuk ditampilkan.
        </div>
      ) : (
        <div className="relative">
          {activePoint && (
            <div className="mb-2 inline-flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <span className="font-mono font-bold text-slate-800">
                Pukul {activePoint.hour} WIB
              </span>
              <span className="font-bold text-emerald-700">
                {activePoint.visits} Landing Page
              </span>
              <span className="font-bold text-amber-700">
                {activePoint.umumVisits ?? 0} Halaman Umum
              </span>
              <span className="font-bold text-blue-900">
                {activePoint.actions} Aktivitas
              </span>
            </div>
          )}

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[460px] h-52 select-none"
              role="img"
              aria-label="Diagram garis kunjungan landing page, halaman umum, dan aktivitas per jam"
            >
              <defs>
                <linearGradient id="visitAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#059669" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#059669" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines */}
              {yTicks.map((tick) => {
                const y = getY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill="#64748B"
                      fontFamily="monospace"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Area under Landing Page Visits */}
              {data.length > 1 && (
                <path d={visitsAreaPath} fill="url(#visitAreaGrad)" />
              )}

              {/* Actions Line (Navy) */}
              {data.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#1E3A8A"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={actionsPoints}
                />
              )}

              {/* Umum Visits Line (Amber) */}
              {data.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#D97706"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={umumPoints}
                />
              )}

              {/* Landing Page Visits Line (Emerald) */}
              {data.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#059669"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={visitsPoints}
                />
              )}

              {/* Data Points + X-Axis Labels */}
              {data.map((d, i) => {
                const x = getX(i);
                const yVisit = getY(d.visits);
                const yUmum = getY(d.umumVisits ?? 0);
                const yAction = getY(d.actions);
                const isHovered = hoverIndex === i;

                return (
                  <g
                    key={`${d.hour}-${i}`}
                    onMouseEnter={() => setHoverIndex(i)}
                    onMouseLeave={() => setHoverIndex(null)}
                    onClick={() => setHoverIndex(i)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - 18}
                      y={padTop}
                      width={36}
                      height={plotH + padBottom}
                      fill="transparent"
                    />

                    {isHovered && (
                      <line
                        x1={x}
                        y1={padTop}
                        x2={x}
                        y2={padTop + plotH}
                        stroke="#CBD5E1"
                        strokeWidth="1.5"
                      />
                    )}

                    <circle
                      cx={x}
                      cy={yAction}
                      r={isHovered ? 6 : 4}
                      fill="#1E3A8A"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                    <circle
                      cx={x}
                      cy={yUmum}
                      r={isHovered ? 6 : 4}
                      fill="#D97706"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                    <circle
                      cx={x}
                      cy={yVisit}
                      r={isHovered ? 6 : 4}
                      fill="#059669"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />

                    <text
                      x={x}
                      y={height - 8}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isHovered ? "700" : "500"}
                      fill={isHovered ? "#0F172A" : "#64748B"}
                      fontFamily="monospace"
                    >
                      {d.hour}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
