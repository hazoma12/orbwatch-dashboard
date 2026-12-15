import { useEffect, useMemo, useRef, useState } from 'react';
import type { TimeRange, TrafficPoint } from '../data/types';

const RANGES: TimeRange[] = ['1h', '24h', '7d'];
const H = 168;
const PAD = { l: 8, r: 8, t: 10, b: 22 };

function fmtTick(t: number, range: TimeRange) {
  const d = new Date(t);
  if (range === '7d') return d.toLocaleDateString('en-US', { weekday: 'short' });
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function TrafficChart({
  data,
  range,
  onRange,
  id,
}: {
  id?: string;
  data: TrafficPoint[];
  range: TimeRange;
  onRange: (r: TimeRange) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(480);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geom = useMemo(() => {
    if (data.length < 2) return null;
    const max = Math.max(...data.map((d) => Math.max(d.inbound, d.outbound))) * 1.15;
    const x = (i: number) => PAD.l + (i / (data.length - 1)) * (w - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
    const line = (k: 'inbound' | 'outbound') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join('');
    const inbound = line('inbound');
    const area = `${inbound}L${x(data.length - 1)},${H - PAD.b}L${x(0)},${H - PAD.b}Z`;
    const outArea = `${line('outbound')}L${x(data.length - 1)},${H - PAD.b}L${x(0)},${H - PAD.b}Z`;
    const n = w < 360 ? 4 : w < 520 ? 5 : 6;
    const ticks = Array.from({ length: n }, (_, k) => Math.round((k / (n - 1)) * (data.length - 1)));
    return { x, y, inbound, outbound: line('outbound'), area, outArea, ticks };
  }, [data, w]);

  const last = data[data.length - 1];
  const shown = hover != null ? data[hover] : last;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geom) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = Math.round(((px - PAD.l) / (w - PAD.l - PAD.r)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };

  return (
    <section className="card traffic" id={id}>
      <header className="card-head">
        <h2>Network traffic</h2>
        <div className="seg" role="group" aria-label="Time range">
          {RANGES.map((r) => (
            <button key={r} className={r === range ? 'on' : undefined} aria-pressed={r === range} onClick={() => onRange(r)}>
              {r}
            </button>
          ))}
        </div>
      </header>
      <div className="legend">
        <div>
          <span className="lg-label">
            <i className="sw in" /> Inbound
          </span>
          <b>{shown ? shown.inbound.toFixed(2) : '–'}</b> <small>Gbps</small>
        </div>
        <div>
          <span className="lg-label">
            <i className="sw out" /> Outbound
          </span>
          <b>{shown ? shown.outbound.toFixed(2) : '–'}</b> <small>Gbps</small>
        </div>
        {hover != null && shown && <span className="lg-at">at {fmtTick(shown.t, range)}</span>}
      </div>
      <div className="chart" ref={wrap}>
        {geom && (
          <svg width={w} height={H} onPointerDown={onMove} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Inbound and outbound network traffic over the selected range">
            <defs>
              <linearGradient id="gIn" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#17ada3" stopOpacity="0.32" />
                <stop offset="1" stopColor="#17ada3" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="gOut" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#8b5cf6" stopOpacity="0.2" />
                <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
              </linearGradient>
              <filter id="glow" x="-10%" y="-30%" width="120%" height="160%">
                <feGaussianBlur stdDeviation="2.4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1={PAD.l} x2={w - PAD.r} y1={PAD.t + f * (H - PAD.t - PAD.b)} y2={PAD.t + f * (H - PAD.t - PAD.b)} className="gl" />
            ))}
            <path d={geom.outArea} fill="url(#gOut)" />
            <path d={geom.area} fill="url(#gIn)" />
            <path d={geom.outbound} className="ln out" filter="url(#glow)" />
            <path d={geom.inbound} className="ln in" filter="url(#glow)" />
            {geom.ticks.map((i) => (
              <text key={i} x={geom.x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} className="tick">
                {fmtTick(data[i].t, range)}
              </text>
            ))}
            {hover != null && (
              <g>
                <line x1={geom.x(hover)} x2={geom.x(hover)} y1={PAD.t} y2={H - PAD.b} className="cross" />
                <circle cx={geom.x(hover)} cy={geom.y(data[hover].inbound)} r={3.5} className="pt in" />
                <circle cx={geom.x(hover)} cy={geom.y(data[hover].outbound)} r={3.5} className="pt out" />
              </g>
            )}
            {hover == null && last && (
              <circle cx={geom.x(data.length - 1)} cy={geom.y(last.inbound)} r={3} className="pt in live" />
            )}
          </svg>
        )}
      </div>
    </section>
  );
}
