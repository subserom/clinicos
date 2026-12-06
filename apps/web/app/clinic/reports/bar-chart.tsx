import type { ReactNode } from 'react';

type Bar = { id: string; label: string; value: number; marker?: string; valueLabel?: string };

export default function ReportBarChart({
  label,
  bars,
  caption,
  comparison = false,
}: {
  label: string;
  bars: Bar[];
  caption?: ReactNode;
  comparison?: boolean;
}) {
  const width = comparison ? Math.max(320, bars.length * 32) : 500;
  const signed = bars.some((bar) => bar.value < 0);
  const baseline = signed ? 77 : 125;
  const scale = (signed ? 65 : 110) / Math.max(1, ...bars.map((bar) => Math.abs(bar.value)));
  const step = width / Math.max(1, bars.length);
  const barWidth = comparison ? step / 2 : Math.max(0.5, step - 2);

  return (
    <figure className={comparison ? 'clinic-chart portfolio-chart' : 'clinic-chart'}>
      <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${comparison ? 160 : 150}`}>
        {comparison && (
          <line x1="0" x2={width} y1={baseline} y2={baseline} stroke="var(--border)" />
        )}
        {bars.map((bar, index) => {
          const height = Math.abs(bar.value) * scale;
          const center = step * (index + 0.5);
          const position = bar.value >= 0 ? Math.max(10, baseline - height - 4) : baseline + 12;
          return (
            <g key={bar.id}>
              <title>{bar.label}</title>
              <rect
                x={center - barWidth / 2}
                y={bar.value >= 0 ? baseline - height : baseline}
                height={height}
                width={barWidth}
                rx={3}
                fill="var(--mint)"
              />
              {bar.valueLabel && bars.length <= 6 && (
                <text
                  x={center}
                  y={position}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--ink)"
                  direction="rtl"
                >
                  {bar.valueLabel}
                </text>
              )}
              {bar.marker && (
                <text x={center} y={155} textAnchor="middle" fill="var(--ink)">
                  {bar.marker}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
