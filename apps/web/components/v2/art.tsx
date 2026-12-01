'use client';
/**
 * Fine honeycomb line art: the brand shape used as a quiet luxury finish. Decorative only.
 * A client component on purpose (performance): as a server component its ~50 polygons were serialised twice per page
 * (once as HTML, once in the RSC payload). Now the payload carries only the four props; the HTML is still
 * server-rendered and identical. Stroke attributes sit on one <g> (inherited by each polygon, which is still stroked
 * separately, so the look is unchanged) instead of being repeated on every polygon.
 */
export function HexLattice({ className, rows = 6, cols = 8, r = 34, opacity = 0.5 }: { className?: string; rows?: number; cols?: number; r?: number; opacity?: number }) {
  const w = Math.sqrt(3) * r;
  const pts = (cx: number, cy: number) => Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 90);
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  const width = (cols + 0.5) * w, height = rows * r * 1.5 + r * 0.5;
  return (
    <svg aria-hidden focusable="false" className={className} width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill="none"
      style={{ maskImage: 'radial-gradient(closest-side, #000 25%, transparent)', WebkitMaskImage: 'radial-gradient(closest-side, #000 25%, transparent)' }}>
      <g stroke="rgb(var(--champagne))" strokeOpacity={opacity} strokeWidth="1">
        {Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => (
          <polygon key={`${x}-${y}`} points={pts(w / 2 + x * w + (y % 2 ? w / 2 : 0), r + y * r * 1.5)} />
        )))}
      </g>
    </svg>
  );
}
