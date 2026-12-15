import { useMemo, useState } from 'react';
import { geoEquirectangular, geoPath } from 'd3-geo';
import type { Hotspot } from '../data/types';
import { land } from '../lib/geo';
import { fmtInt } from '../lib/util';
import { placeLabel } from '../data/places';

// Equirectangular, cropped to 84°N … 58°S so Antarctica doesn't waste space.
const VW = 360;
const VH = 142;
const projection = geoEquirectangular()
  .scale(VW / (2 * Math.PI))
  .translate([VW / 2, 84]);

const SEV_COLOR = { critical: '#ff5d5d', high: '#fb8a4a', medium: '#f5b83d', low: '#9ff0d6' } as const;

export function ThreatMap({ hotspots, id }: { hotspots: Hotspot[]; id?: string }) {
  const d = useMemo(() => geoPath(projection)(land() as never) ?? '', []);
  const [hover, setHover] = useState<Hotspot | null>(null);
  const max = Math.max(1, ...hotspots.map((h) => h.count));
  const top = [...hotspots].sort((a, b) => b.count - a.count).slice(0, 3);
  return (
    <section className="card threat-map" id={id}>
      <header className="card-head">
        <h2>Threat distribution</h2>
        <span className="muted small">{hover ? `${placeLabel(hover.place)} · ${fmtInt(hover.count)} hits` : 'Origins, this range'}</span>
      </header>
      <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label="World map of attack origins">
        <defs>
          <linearGradient id="landG" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#34e3d6" />
            <stop offset="1" stopColor="#1a8f8c" />
          </linearGradient>
          <filter id="landGlow">
            <feGaussianBlur stdDeviation="1.6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path d={d} fill="url(#landG)" opacity={0.85} filter="url(#landGlow)" />
        {hotspots.map((h) => {
          const p = projection([h.place.lon, h.place.lat]);
          if (!p) return null;
          const r = 1.6 + 3.2 * Math.sqrt(h.count / max);
          return (
            <g key={h.place.city} onPointerEnter={() => setHover(h)} onPointerLeave={() => setHover(null)} className="hs">
              <circle cx={p[0]} cy={p[1]} r={r * 2.2} fill={SEV_COLOR[h.severity]} opacity={0.18} className="hs-pulse" />
              <circle cx={p[0]} cy={p[1]} r={r} fill={SEV_COLOR[h.severity]} stroke="#05080a" strokeWidth={0.6} />
            </g>
          );
        })}
      </svg>
      <ol className="top-origins">
        {top.map((h) => (
          <li key={h.place.city}>
            <span className="sev-dot" style={{ background: SEV_COLOR[h.severity] }} />
            {placeLabel(h.place)}
            <b>{fmtInt(h.count)}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}
