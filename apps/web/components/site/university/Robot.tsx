/**
 * The Agent University student: a friendly white robot with a dark visor and cyan eyes, drawn in SVG so it stays sharp
 * at every size. Used by the home hero scene and the entry intro. Returns a <g> to place inside a parent <svg>; its own
 * coordinate box is 0 0 360 330 (head on top, hands on a holographic keyboard at the bottom).
 *
 * Motion hooks (CSS in site.css, all motion-safe): .rb-blink (eyes), .rb-type-l / .rb-type-r (hands), .rb-bob (whole body).
 */
import { HIVE_SPECTRUM, hexPoints, honeycomb } from '@/components/brand/hex';

const CELLS = honeycomb(0, 0, 8.6);

export function RobotFigure({ id, glow = 1 }: { id: string; /** eye brightness, 0–1 */ glow?: number }) {
  const g = (n: string) => `${id}-${n}`;
  return (
    <g className="rb-bob">
      <defs>
        <linearGradient id={g('shell')} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#f1f4f9" /><stop offset="1" stopColor="#cfd8e6" />
        </linearGradient>
        <linearGradient id={g('visor')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c2950" /><stop offset="1" stopColor="#070c1d" />
        </linearGradient>
        <linearGradient id={g('dark')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3757" /><stop offset="1" stopColor="#141c33" />
        </linearGradient>
        <linearGradient id={g('hue')} x1="-12" y1="-12" x2="12" y2="12" gradientUnits="userSpaceOnUse">
          {HIVE_SPECTRUM.map((c, i) => <stop key={c} offset={i / (HIVE_SPECTRUM.length - 1)} stopColor={c} />)}
        </linearGradient>
        <linearGradient id={g('holo')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7fe9ff" stopOpacity="0.55" /><stop offset="1" stopColor="#38c8f0" stopOpacity="0.12" />
        </linearGradient>
        <filter id={g('blur')} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" /></filter>
      </defs>

      {/* headphones band (behind the head) */}
      <path d="M68 92 Q180 -14 292 92" fill="none" stroke={`url(#${g('dark')})`} strokeWidth="9" strokeLinecap="round" />

      {/* arms */}
      <path d="M112 196 Q86 236 118 270" fill="none" stroke="#c4cedd" strokeWidth="25" strokeLinecap="round" />
      <path d="M112 196 Q86 236 118 270" fill="none" stroke={`url(#${g('shell')})`} strokeWidth="21" strokeLinecap="round" />
      <path d="M248 196 Q274 236 242 270" fill="none" stroke="#c4cedd" strokeWidth="25" strokeLinecap="round" />
      <path d="M248 196 Q274 236 242 270" fill="none" stroke={`url(#${g('shell')})`} strokeWidth="21" strokeLinecap="round" />

      {/* torso */}
      <path d="M118 196 Q118 176 140 174 L220 174 Q242 176 242 196 L235 268 Q232 292 206 294 L154 294 Q128 292 125 268 Z"
        fill={`url(#${g('shell')})`} stroke="#c4cedd" strokeWidth="1.5" />
      <path d="M134 186 Q180 180 226 186" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
      {/* Neuralease mark on the chest */}
      <g transform="translate(180 232)">
        <polygon points={hexPoints(0, 0, 21)} fill="#ffffff" stroke="#dbe2ee" strokeWidth="1.2" />
        {CELLS.map(([x, y], i) => <polygon key={i} points={hexPoints(x, y, 4.5)} fill={`url(#${g('hue')})`} />)}
      </g>

      {/* neck */}
      <rect x="160" y="158" width="40" height="22" rx="8" fill={`url(#${g('dark')})`} />

      {/* head */}
      <rect x="82" y="40" width="196" height="130" rx="62" fill={`url(#${g('shell')})`} stroke="#c4cedd" strokeWidth="1.5" />
      <path d="M112 58 Q150 44 196 46" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.95" />
      {/* visor */}
      <rect x="100" y="64" width="160" height="86" rx="40" fill={`url(#${g('visor')})`} />
      <path d="M116 80 Q140 70 170 70" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.18" />
      {/* eyes + smile */}
      <g opacity={0.35 + 0.65 * glow}>
        <g filter={`url(#${g('blur')})`} opacity="0.9">
          <rect x="138" y="90" width="22" height="30" rx="11" fill="#45dcff" />
          <rect x="200" y="90" width="22" height="30" rx="11" fill="#45dcff" />
        </g>
        <g className="rb-blink">
          <rect x="138" y="90" width="22" height="30" rx="11" fill="#7ff0ff" />
          <rect x="200" y="90" width="22" height="30" rx="11" fill="#7ff0ff" />
        </g>
        <path d="M166 132 Q180 141 194 132" fill="none" stroke="#7ff0ff" strokeWidth="3.5" strokeLinecap="round" />
      </g>

      {/* ear cups */}
      {[72, 288].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy="106" rx="20" ry="32" fill={`url(#${g('dark')})`} />
          <ellipse cx={cx} cy="106" rx="11" ry="19" fill="none" stroke="#45dcff" strokeWidth="2.5" opacity="0.85" />
          <ellipse cx={cx} cy="106" rx="11" ry="19" fill="none" stroke="#45dcff" strokeWidth="6" opacity="0.25" filter={`url(#${g('blur')})`} />
        </g>
      ))}

      {/* holographic keyboard */}
      <path d="M96 276 L264 276 L284 312 L76 312 Z" fill={`url(#${g('holo')})`} stroke="#7fe9ff" strokeOpacity="0.8" strokeWidth="1.5" />
      {[288, 300].map((y) => <line key={y} x1={86 + (y - 288) * -0.4} y1={y} x2={274 + (y - 288) * 0.4} y2={y} stroke="#bff6ff" strokeOpacity="0.45" strokeWidth="1" />)}
      {[130, 165, 200, 235].map((x) => <line key={x} x1={x} y1="278" x2={x + (x - 180) * 0.12} y2="310" stroke="#bff6ff" strokeOpacity="0.3" strokeWidth="1" />)}

      {/* hands */}
      <g className="rb-type-l"><circle cx="120" cy="274" r="13" fill={`url(#${g('shell')})`} stroke="#c4cedd" strokeWidth="1.5" /></g>
      <g className="rb-type-r"><circle cx="240" cy="274" r="13" fill={`url(#${g('shell')})`} stroke="#c4cedd" strokeWidth="1.5" /></g>
    </g>
  );
}
