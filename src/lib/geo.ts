import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry, MultiPolygon } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import landTopo from 'world-atlas/land-110m.json';
import land50Topo from 'world-atlas/land-50m.json';
import countriesTopo from 'world-atlas/countries-110m.json';

let landCache: Feature<MultiPolygon> | FeatureCollection<Geometry> | null = null;

export function land() {
  if (!landCache) {
    const topo = landTopo as unknown as Topology<{ land: GeometryCollection }>;
    landCache = feature(topo, topo.objects.land) as FeatureCollection<Geometry>;
  }
  return landCache;
}

/**
 * Evenly spaced dots on land, as [lat, lon] in radians, with trig cached for
 * the globe renderer. Built by rasterising the land polygons once.
 */
export interface LandDots {
  count: number;
  sinLat: Float32Array;
  cosLat: Float32Array;
  lon: Float32Array;
}

export function buildLandDots(stepDeg = 1.25): LandDots {
  const W = 1440;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const projection = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  geoPath(projection, ctx)(land() as never);
  ctx.fill();
  const pixels = ctx.getImageData(0, 0, W, H).data;

  const lat: number[] = [];
  const lon: number[] = [];
  for (let la = -58; la <= 82; la += stepDeg) {
    const step = stepDeg / Math.max(Math.cos((la * Math.PI) / 180), 0.18);
    // Offset alternate rows for a hex-like pattern.
    const offset = (Math.round(la / stepDeg) % 2) * step * 0.5;
    for (let lo = -180 + offset; lo < 180; lo += step) {
      const x = Math.floor(((lo + 180) / 360) * W);
      const y = Math.floor(((90 - la) / 180) * H);
      if (pixels[(y * W + x) * 4 + 3] > 128) {
        lat.push((la * Math.PI) / 180);
        lon.push((lo * Math.PI) / 180);
      }
    }
  }
  return {
    count: lat.length,
    sinLat: Float32Array.from(lat, Math.sin),
    cosLat: Float32Array.from(lat, Math.cos),
    lon: Float32Array.from(lon),
  };
}

export const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle interpolation between two lon/lat points (degrees). */
export function interpolator(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const φ1 = toRad(a.lat);
  const λ1 = toRad(a.lon);
  const φ2 = toRad(b.lat);
  const λ2 = toRad(b.lon);
  const d =
    2 *
    Math.asin(
      Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2),
    );
  const fn = (t: number): [number, number] => {
    if (d === 0) return [φ1, λ1];
    const A = Math.sin((1 - t) * d) / Math.sin(d);
    const B = Math.sin(t * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    return [Math.atan2(z, Math.sqrt(x * x + y * y)), Math.atan2(y, x)];
  };
  return { at: fn, distance: d };
}

/**
 * Equirectangular RGBA texture for the WebGL globe:
 * R = land mask (50m coastlines), G = blurred land (coastal glow), B = country borders.
 */
export function buildEarthTexture(W = 2048, H = 1024): HTMLCanvasElement {
  const projection = geoEquirectangular().scale(W / (2 * Math.PI)).translate([W / 2, H / 2]);
  const layer = (paint: (ctx: CanvasRenderingContext2D, path: ReturnType<typeof geoPath>) => void) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    paint(ctx, geoPath(projection, ctx));
    return ctx.getImageData(0, 0, W, H).data;
  };
  const topo50 = land50Topo as unknown as Topology<{ land: GeometryCollection }>;
  const land50 = feature(topo50, topo50.objects.land);
  const ctopo = countriesTopo as unknown as Topology<{ countries: GeometryCollection }>;
  const borders = mesh(ctopo, ctopo.objects.countries, (a, b) => a !== b);

  const landPx = layer((ctx, path) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    path(land50 as never);
    ctx.fill();
  });
  const glowPx = layer((ctx, path) => {
    // Draw the land far off-canvas and keep only its blurred shadow.
    ctx.translate(0, -H * 2);
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = H * 2;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    path(land50 as never);
    ctx.fill();
  });
  const borderPx = layer((ctx, path) => {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    path(borders as never);
    ctx.stroke();
  });

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = landPx[i + 3];
    img.data[i + 1] = glowPx[i + 3];
    img.data[i + 2] = borderPx[i + 3];
    img.data[i + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return out;
}
