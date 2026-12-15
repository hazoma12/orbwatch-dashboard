/**
 * WebGL2 globe body: an orthographic ray-cast sphere drawn in one full-screen
 * fragment shader. Continents come from an equirectangular texture (land mask,
 * coastal glow, country borders) built once from Natural Earth data; the dot
 * pattern, graticule, lighting, rim and atmosphere are procedural.
 *
 * The 2D overlay canvas (arcs, markers) uses the same lam/phi rotation, so both
 * layers stay aligned. Returns null when WebGL2 isn't available, and the
 * caller falls back to the 2D dot globe.
 */
import { buildEarthTexture } from '../lib/geo';

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;      // canvas size, device px
uniform vec2 uCenter;   // globe centre, device px, y down
uniform float uR;       // radius, device px
uniform float uLam;     // centre longitude (rad)
uniform float uPhi;     // centre latitude (rad)
uniform float uTime;
uniform sampler2D uTex; // r: land, g: coastal glow, b: borders
out vec4 outColor;

const float PI = 3.141592653589793;
const vec3 CYAN = vec3(0.18, 0.89, 0.84);

float gridLine(float deg, float every) {
  float d = abs(fract(deg / every + 0.5) - 0.5) * every;
  float w = fwidth(deg) * 0.75;
  return 1.0 - smoothstep(0.0, w, d);
}

void main() {
  vec2 p = (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) - uCenter) / uR;
  p.y = -p.y;
  float r2 = dot(p, p);
  vec2 litDir = normalize(vec2(-0.6, 0.55));

  if (r2 > 1.0) {
    // Atmosphere: a tight bright limb plus a wide soft haze, strongest on the lit side.
    float d = sqrt(r2) - 1.0;
    float side = 0.55 + 0.45 * dot(normalize(p), litDir);
    float glow = (exp(-d * 4.0) * 0.36 + exp(-d * 22.0) * 0.6 + exp(-d * 90.0) * 0.5) * side;
    vec3 c = mix(vec3(0.1, 0.55, 0.75), CYAN, exp(-d * 10.0));
    outColor = vec4(c * glow, glow * 0.9);
    return;
  }

  float z = sqrt(1.0 - r2);
  vec3 v = vec3(p, z);
  float sP = sin(uPhi), cP = cos(uPhi);
  vec3 w = vec3(v.x, cP * v.y + sP * v.z, -sP * v.y + cP * v.z);
  float lat = asin(clamp(w.y, -1.0, 1.0));
  float lon = atan(w.x, w.z) + uLam;
  float lonN = mod(lon + PI, 2.0 * PI) - PI;
  vec2 uv = vec2((lonN + PI) / (2.0 * PI), (PI * 0.5 - lat) / PI);
  vec4 t = texture(uTex, uv);

  // Sharp coastline from the spread of four nearby land-mask taps.
  vec2 tx = vec2(1.0 / 2048.0, 1.0 / 1024.0) * 1.4;
  float l1 = texture(uTex, uv + vec2(tx.x, 0.0)).r;
  float l2 = texture(uTex, uv - vec2(tx.x, 0.0)).r;
  float l3 = texture(uTex, uv + vec2(0.0, tx.y)).r;
  float l4 = texture(uTex, uv - vec2(0.0, tx.y)).r;
  float coast = clamp((max(max(l1, l2), max(l3, l4)) - min(min(l1, l2), min(l3, l4))) * 1.8, 0.0, 1.0);

  vec3 L = normalize(vec3(-0.55, 0.5, 0.67));
  float diff = max(dot(v, L), 0.0);
  float light = 0.16 + 1.0 * diff;
  float latD = degrees(lat), lonD = degrees(lonN);

  // A slow scan band sweeping pole to pole: the "live" hologram cue.
  float scanLat = 72.0 * sin(uTime * 0.22);
  float scan = exp(-pow((latD - scanLat) / 3.5, 2.0));

  // Ocean: deep glassy teal, faint graticule, specular and shelf glow.
  vec3 ocean = mix(vec3(0.004, 0.025, 0.034), vec3(0.02, 0.15, 0.19), pow(diff, 1.3));
  float grat = max(gridLine(latD, 15.0), gridLine(lonD, 15.0));
  ocean += CYAN * grat * (0.05 + 0.1 * scan) * light;
  vec3 R = reflect(-L, v);
  ocean += vec3(0.55, 1.0, 0.98) * pow(max(R.z, 0.0), 36.0) * 0.16;
  ocean += CYAN * t.g * 0.3 * light;
  ocean += CYAN * scan * 0.035;

  // Land: holographic stipple. A fine dot matrix over a lit fill, bright coastlines.
  float step = 0.55;
  float row = floor(latD / step);
  float latc = (row + 0.5) * step;
  float col = lonD * cos(radians(latc)) / step;
  vec2 cell = vec2(fract(col) - 0.5, fract(latD / step) - 0.5);
  // Anti-alias on both axes: near the limb the longitude direction compresses first.
  float aa = max(max(fwidth(latD / step), min(fwidth(col), 1.0)), 0.02) * 1.2;
  float dotm = 1.0 - smoothstep(0.32 - aa, 0.32 + aa, length(cell));
  // Fade the stipple to a flat tint where dots get smaller than a pixel, to avoid shimmer.
  float tiny = smoothstep(0.35, 0.7, aa);
  dotm = mix(dotm, 0.45, tiny);
  vec3 land = vec3(0.03, 0.24, 0.26) * light;
  land += vec3(0.38, 1.0, 0.95) * dotm * (0.24 + 1.05 * diff);
  land += CYAN * t.b * 0.6 * light;
  land += vec3(0.6, 1.0, 0.97) * scan * dotm * 0.55;

  vec3 col3 = mix(ocean, land, t.r);
  col3 += vec3(0.55, 1.0, 0.96) * coast * (0.35 + 0.9 * diff);

  // Rim light: strong on the upper-left, a thin bright limb all round.
  float rim = pow(1.0 - z, 2.4);
  float rimSide = 0.35 + 0.65 * max(dot(normalize(p + 1e-5), litDir), 0.0);
  col3 += CYAN * rim * (0.25 + 1.1 * rimSide);
  col3 += vec3(0.7, 1.0, 1.0) * pow(1.0 - z, 9.0) * 0.6 * rimSide;
  // Night side falls off to near black for depth.
  col3 *= 0.55 + 0.45 * smoothstep(-0.25, 0.45, dot(v, L));
  // Gentle pulse on the dots.
  col3 += CYAN * dotm * t.r * 0.05 * (0.5 + 0.5 * sin(uTime * 1.3 + lonD * 0.08));

  float edge = 1.0 - smoothstep(1.0 - 2.0 / uR, 1.0, sqrt(r2));
  outColor = vec4(col3 * edge, edge);
}`;

export interface GlobeGL {
  render(o: { W: number; H: number; dpr: number; cx: number; cy: number; R: number; lam: number; phi: number; time: number }): void;
  dispose(): void;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
  return s;
}

export function createGlobeGL(canvas: HTMLCanvasElement): GlobeGL | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
  } catch {
    gl = null;
  }
  if (!gl || typeof gl.createProgram !== 'function') return null;
  try {
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link error');
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildEarthTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const u = (n: string) => gl!.getUniformLocation(prog, n);
    const U = { res: u('uRes'), center: u('uCenter'), R: u('uR'), lam: u('uLam'), phi: u('uPhi'), time: u('uTime'), tex: u('uTex') };
    gl.uniform1i(U.tex, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    return {
      render({ W, H, dpr, cx, cy, R, lam, phi, time }) {
        const g = gl!;
        const w = Math.round(W * dpr);
        const h = Math.round(H * dpr);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        g.viewport(0, 0, w, h);
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        g.uniform2f(U.res, w, h);
        g.uniform2f(U.center, cx * dpr, cy * dpr);
        g.uniform1f(U.R, R * dpr);
        g.uniform1f(U.lam, lam);
        g.uniform1f(U.phi, phi);
        g.uniform1f(U.time, time);
        g.drawArrays(g.TRIANGLES, 0, 6);
      },
      dispose() {
        gl!.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  } catch (e) {
    console.warn('WebGL globe unavailable, using 2D fallback:', e);
    return null;
  }
}
