import { useEffect, useRef, type RefObject } from 'react';
import type { Attack } from '../data/types';
import { placeLabel } from '../data/places';
import { buildLandDots, interpolator, toRad, type LandDots } from '../lib/geo';
import { createGlobeGL } from './globeGL';
import { mulberry32, prefersReducedMotion } from '../lib/util';

interface Props {
  attacks: Attack[];
  featuredId: string | null;
  onSelect: (id: string) => void;
  /** The floating "Live attack" card; a leader line is drawn from it to the source marker. */
  cardRef: RefObject<HTMLElement | null>;
}

interface Proj {
  x: number;
  y: number;
  z: number;
  visible: boolean;
}

const TEAL = [46, 226, 214] as const;
const ARC_SAMPLES = 56;

export function Globe({ attacks, featuredId, onSelect, cardRef }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const live = useRef({ attacks, featuredId, onSelect });
  live.current = { attacks, featuredId, onSelect };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext('2d')!;
    const reduced = prefersReducedMotion();
    const bg = bgRef.current!;
    const globeGL = createGlobeGL(glRef.current!);
    // 2D dot globe only when WebGL2 is missing.
    const dots: LandDots | null = globeGL ? null : buildLandDots();

    // Plexus network: nodes on the surface and floating just above it, each tied to
    // its nearest neighbours. Floating nodes reach past the limb, like the reference.
    const rng = mulberry32(7);
    type Node = { lat: number; lon: number; k: number; s: number };
    const nodes: Node[] = [];
    for (let i = 0; i < 170; i++) {
      const lat = Math.asin(rng() * 1.7 - 0.85);
      nodes.push({ lat, lon: rng() * Math.PI * 2 - Math.PI, k: 1.004, s: rng() });
    }
    for (let i = 0; i < 70; i++) {
      const lat = Math.asin(rng() * 1.8 - 0.9);
      nodes.push({ lat, lon: rng() * Math.PI * 2 - Math.PI, k: 1.06 + rng() * 0.32, s: rng() });
    }
    const vec = nodes.map((n) => [Math.cos(n.lat) * Math.cos(n.lon) * n.k, Math.sin(n.lat) * n.k, Math.cos(n.lat) * Math.sin(n.lon) * n.k]);
    const links: Array<[number, number]> = [];
    const degree = new Array(nodes.length).fill(0);
    for (let i = 0; i < nodes.length; i++) {
      const near: Array<[number, number]> = [];
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(vec[i][0] - vec[j][0], vec[i][1] - vec[j][1], vec[i][2] - vec[j][2]);
        if (d < 0.36) near.push([d, j]);
      }
      near.sort((x, y) => x[0] - y[0]);
      for (const [, j] of near.slice(0, 3)) {
        if (j > i && degree[i] < 4 && degree[j] < 4) {
          links.push([i, j]);
          degree[i]++;
          degree[j]++;
        }
      }
    }
    const nodeProj: Proj[] = new Array(nodes.length);

    let W = 0;
    let H = 0;
    let dpr = 1;
    let R = 100;
    let cx = 0;
    let cy = 0;

    // View rotation (radians): centre longitude and latitude.
    let lam = toRad(-30);
    let phi = toRad(12);
    let dragging = false;
    let lastPointer = { x: 0, y: 0 };
    let manualUntil = 0;
    let markers: Array<{ id: string; x: number; y: number; label: string }> = [];

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      W = Math.max(1, r.width);
      H = Math.max(1, r.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      R = Math.min(W * (W < 640 ? 0.42 : 0.36), H * (W < 640 ? 0.44 : 0.5));
      cx = W < 640 ? W * 0.5 : W * 0.55;
      cy = H * 0.56;
      paintBackdrop();
    };

    const paintBackdrop = () => {
      bg.width = canvas.width;
      bg.height = canvas.height;
      bg.style.width = `${W}px`;
      bg.style.height = `${H}px`;
      const g = bg.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r2 = mulberry32(11);
      // Soft bloom behind the globe.
      const bloom = g.createRadialGradient(cx - R * 0.2, cy - R * 0.2, R * 0.6, cx, cy, R * 2.1);
      bloom.addColorStop(0, 'rgba(46,226,214,0.16)');
      bloom.addColorStop(0.45, 'rgba(32,163,161,0.06)');
      bloom.addColorStop(1, 'rgba(32,163,161,0)');
      g.fillStyle = bloom;
      g.fillRect(0, 0, W, H);
      // Light streaks radiating from the limb, brightest toward the upper left.
      for (let i = 0; i < 190; i++) {
        const a = r2() * Math.PI * 2;
        const lit = 0.5 + 0.5 * Math.cos(a - Math.atan2(-0.55, -0.6));
        const len = R * (1.2 + r2() * (0.8 + lit * 1.1));
        const x0 = cx + Math.cos(a) * R * 1.01;
        const y0 = cy + Math.sin(a) * R * 1.01;
        const x1 = cx + Math.cos(a) * len;
        const y1 = cy + Math.sin(a) * len;
        const grad = g.createLinearGradient(x0, y0, x1, y1);
        const alpha = (0.03 + r2() * 0.09) * (0.45 + lit);
        grad.addColorStop(0, `rgba(${TEAL.join(',')},${alpha})`);
        grad.addColorStop(1, `rgba(${TEAL.join(',')},0)`);
        g.strokeStyle = grad;
        g.lineWidth = r2() < 0.15 ? 1.2 : 0.6;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
      // Stars.
      for (let i = 0; i < 220; i++) {
        const x = r2() * W;
        const y = r2() * H;
        g.fillStyle = `rgba(200,240,240,${0.05 + r2() * 0.35})`;
        const s = r2() < 0.9 ? 0.8 : 1.6;
        g.fillRect(x, y, s, s);
      }
    };

    const project = (sinLat: number, cosLat: number, lon: number, k = 1): Proj => {
      const dl = lon - lam;
      const cdl = Math.cos(dl);
      const sPhi = Math.sin(phi);
      const cPhi = Math.cos(phi);
      const x = cosLat * Math.sin(dl) * k;
      const y = (cPhi * sinLat - sPhi * cosLat * cdl) * k;
      const z = (sPhi * sinLat + cPhi * cosLat * cdl) * k;
      return { x: cx + R * x, y: cy - R * y, z, visible: z > 0 || x * x + y * y > 1 };
    };
    const projectLatLon = (lat: number, lon: number, k = 1) => project(Math.sin(lat), Math.cos(lat), lon, k);

    const ease = (cur: number, target: number, f: number) => {
      let d = target - cur;
      d = Math.atan2(Math.sin(d), Math.cos(d)); // shortest way round
      return cur + d * f;
    };

    let raf = 0;
    let t0 = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(64, now - t0);
      t0 = now;
      const time = now / 1000;
      const { attacks: list, featuredId: fid } = live.current;
      const featured = list.find((a) => a.id === fid) ?? list[list.length - 1];

      // Auto-orient so the featured attack stays in view, with a gentle drift.
      if (!dragging && now > manualUntil && featured) {
        const mid = interpolator(featured.source, featured.target).at(0.5);
        const drift = reduced ? 0 : Math.sin(time * 0.12) * 0.22;
        lam = ease(lam, mid[1] + drift, 0.012 * (dt / 16));
        phi = ease(phi, Math.max(-0.35, Math.min(0.5, mid[0] * 0.7)), 0.012 * (dt / 16));
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (globeGL) {
        globeGL.render({ W, H, dpr, cx, cy, R, lam, phi, time });
      } else {
      // Atmosphere halo.
      const halo = ctx.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.45);
      halo.addColorStop(0, 'rgba(46,226,214,0.35)');
      halo.addColorStop(0.25, 'rgba(32,163,161,0.16)');
      halo.addColorStop(1, 'rgba(32,163,161,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Ocean body, lit from the upper left.
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      body.addColorStop(0, '#0f5560');
      body.addColorStop(0.55, '#08303a');
      body.addColorStop(1, '#03141a');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      }

      // Plexus links, split into front (brighter) and floating/limb (dimmer) strokes.
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        nodeProj[i] = projectLatLon(n.lat, n.lon, n.k);
      }
      ctx.lineWidth = 0.6;
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass === 0 ? 'rgba(150,250,244,0.26)' : 'rgba(110,230,225,0.12)';
        ctx.beginPath();
        for (const [i, j] of links) {
          const a = nodeProj[i];
          const b = nodeProj[j];
          if (!a.visible || !b.visible) continue;
          const front = a.z > 0.15 && b.z > 0.15 && nodes[i].k < 1.05 && nodes[j].k < 1.05;
          if ((pass === 0) !== front) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }

      // Land dots (2D fallback), bucketed by brightness to limit fillStyle changes.
      const buckets: number[][] = [[], [], [], []];
      for (let i = 0; dots && i < dots.count; i++) {
        const p = project(dots.sinLat[i], dots.cosLat[i], dots.lon[i]);
        if (p.z <= 0.02) continue;
        const b = Math.min(3, Math.floor(p.z * 4));
        buckets[b].push(p.x, p.y);
      }
      const size = Math.max(1.1, R / 210);
      buckets.forEach((pts, b) => {
        ctx.fillStyle = `rgba(${TEAL.join(',')},${0.22 + b * 0.22})`;
        for (let i = 0; i < pts.length; i += 2) ctx.fillRect(pts[i], pts[i + 1], size, size);
      });

      // Plexus nodes, twinkling.
      for (let i = 0; i < nodes.length; i++) {
        const p = nodeProj[i];
        if (!p.visible) continue;
        const s = nodes[i].s;
        const depth = nodes[i].k > 1.05 ? 0.55 : Math.max(0, p.z);
        if (depth <= 0.05) continue;
        const tw = reduced ? 0.7 : 0.45 + 0.55 * Math.abs(Math.sin(time * (0.5 + s) + s * 10));
        ctx.fillStyle = `rgba(215,255,252,${tw * depth})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.7 + s * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rim light (2D fallback).
      if (!globeGL) {
      const rim = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.02);
      rim.addColorStop(0, 'rgba(46,226,214,0)');
      rim.addColorStop(1, 'rgba(120,255,245,0.35)');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.02, 0, Math.PI * 2);
      ctx.fill();
      }

      // Attack arcs.
      markers = [];
      let featuredSource: Proj | null = null;
      for (const a of list) {
        const isF = a === featured;
        const path = interpolator(a.source, a.target);
        const h = 0.06 + 0.25 * (path.distance / Math.PI);
        const pts: Proj[] = [];
        for (let i = 0; i <= ARC_SAMPLES; i++) {
          const t = i / ARC_SAMPLES;
          const [la, lo] = path.at(t);
          pts.push(projectLatLon(la, lo, 1 + h * Math.sin(Math.PI * t)));
        }
        const progress = Math.min(1, a.attempts / a.expectedAttempts);
        ctx.save();
        if (isF) {
          ctx.setLineDash([3, 4.5]);
          ctx.lineDashOffset = reduced ? 0 : -time * 18;
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.lineWidth = 1.8;
          ctx.shadowColor = 'rgba(255,255,255,0.6)';
          ctx.shadowBlur = 6;
        } else {
          ctx.strokeStyle = 'rgba(46,226,214,0.5)';
          ctx.lineWidth = 1;
          ctx.shadowColor = 'rgba(46,226,214,0.6)';
          ctx.shadowBlur = 4;
        }
        ctx.beginPath();
        let pen = false;
        for (const p of pts) {
          if (p.visible) {
            if (pen) ctx.lineTo(p.x, p.y);
            else ctx.moveTo(p.x, p.y);
            pen = true;
          } else pen = false;
        }
        ctx.stroke();
        ctx.restore();

        // Travelling packet.
        if (!reduced) {
          const pt = pts[Math.floor(((time * 0.35 + a.startedAt / 997) % 1) * ARC_SAMPLES)];
          if (pt?.visible) {
            ctx.fillStyle = isF ? '#ffffff' : 'rgba(160,255,248,0.95)';
            ctx.shadowColor = '#2ee2d6';
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, isF ? 2.4 : 1.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }

        const src = pts[0];
        const dst = pts[pts.length - 1];
        const pulse = reduced ? 0.5 : (time * 0.8 + a.startedAt / 1000) % 1;
        if (src.visible) {
          ctx.strokeStyle = `rgba(255,93,93,${(1 - pulse) * (isF ? 0.9 : 0.5)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(src.x, src.y, (isF ? 7 : 4) + pulse * 16, 0, Math.PI * 2);
          ctx.stroke();
          // White core inside a thick red ring, glowing.
          ctx.save();
          ctx.shadowColor = 'rgba(255,93,93,0.9)';
          ctx.shadowBlur = isF ? 14 : 8;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(src.x, src.y, isF ? 4.6 : 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = '#ff5d5d';
          ctx.lineWidth = isF ? 2.6 : 1.6;
          ctx.beginPath();
          ctx.arc(src.x, src.y, isF ? 5.8 : 3.4, 0, Math.PI * 2);
          ctx.stroke();
          markers.push({
            id: a.id,
            x: src.x,
            y: src.y,
            label: `${a.type} · ${placeLabel(a.source)} → ${placeLabel(a.target)} · ${Math.round(progress * 100)}%`,
          });
          if (isF) featuredSource = src;
        }
        if (dst.visible) {
          ctx.save();
          ctx.shadowColor = 'rgba(167,139,250,0.95)';
          ctx.shadowBlur = 16;
          ctx.fillStyle = 'rgba(139,92,246,0.25)';
          ctx.beginPath();
          ctx.arc(dst.x, dst.y, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(dst.x, dst.y, 3.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = '#a78bfa';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(dst.x, dst.y, 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Leader line from the live attack card to the featured source.
      const card = cardRef.current;
      if (card && featuredSource) {
        const cr = card.getBoundingClientRect();
        const wr = canvas.getBoundingClientRect();
        const ax = cr.left - wr.left + Math.min(70, cr.width * 0.3);
        const ay = cr.top - wr.top;
        const src = featuredSource as Proj;
        if (ay > src.y + 8) {
          const kneeY = Math.max(src.y, ay - 30);
          ctx.strokeStyle = 'rgba(46,226,214,0.6)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + (kneeY - ay) * -0.6, kneeY);
          ctx.lineTo(src.x - 10, src.y);
          ctx.stroke();
        }
      }

      raf = requestAnimationFrame(draw);
    };

    const hit = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      return { x, y, m: markers.find((m) => (m.x - x) ** 2 + (m.y - y) ** 2 < 14 ** 2) };
    };

    const onDown = (e: PointerEvent) => {
      const { m } = hit(e);
      if (m) {
        live.current.onSelect(m.id);
        return;
      }
      dragging = true;
      lastPointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        lam -= ((e.clientX - lastPointer.x) / R) * 0.9;
        phi = Math.max(-1.1, Math.min(1.1, phi + ((e.clientY - lastPointer.y) / R) * 0.9));
        lastPointer = { x: e.clientX, y: e.clientY };
        manualUntil = performance.now() + 6000;
        return;
      }
      const { x, y, m } = hit(e);
      canvas.style.cursor = m ? 'pointer' : 'grab';
      const tip = tipRef.current!;
      if (m) {
        tip.textContent = m.label;
        tip.style.transform = `translate(${Math.max(4, Math.min(x + 14, W - tip.offsetWidth - 6))}px, ${Math.max(4, y - 34)}px)`;
        tip.style.opacity = '1';
      } else tip.style.opacity = '0';
    };
    const onUp = () => {
      dragging = false;
    };
    const onLeave = () => {
      if (tipRef.current) tipRef.current.style.opacity = '0';
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      globeGL?.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [cardRef]);

  return (
    <div className="globe" ref={wrapRef}>
      <canvas ref={bgRef} className="globe-layer" aria-hidden="true" />
      <canvas ref={glRef} className="globe-layer" aria-hidden="true" />
      <canvas ref={canvasRef} className="globe-layer top" aria-label="Globe showing live attack paths. Drag to rotate, click a red marker to inspect an attack." role="img" />
      <div className="globe-tip" ref={tipRef} />
    </div>
  );
}
