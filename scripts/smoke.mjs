// Headless smoke test: loads the single-file build in jsdom with a stubbed
// canvas, drives the main interactions, and fails on any runtime error.
// Usage: npm run test:smoke
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';
const raw = fs.readFileSync(process.argv[2], 'utf8');
const m = raw.match(/<script type="module"[^>]*>([\s\S]*?)<\/script>/);
const html = raw.replace(m[0], '').replace('</body>', () => '<script>' + m[1] + '</script></body>');
const errors = [];
const vc = new VirtualConsole();
vc.on('error', (...a) => errors.push(a.map(String).join(' ')));
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e.stack || e.message)));
let frames = 0, ctxCalls = 0;
const dom = new JSDOM(html, {
  runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'https://example.test/',
  beforeParse(w) {
    const grad = { addColorStop() {} };
    w.HTMLCanvasElement.prototype.getContext = function () {
      const target = {
        createRadialGradient: () => grad, createLinearGradient: () => grad,
        getImageData: (x, y, W, H) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 3; i < d.length; i += 4) d[i] = ((i >> 2) % W) < W / 2 ? 255 : 0; return { data: d }; },
        setLineDash() {}, measureText: () => ({ width: 10 }),
      };
      return new Proxy(target, { get(t, k) { if (k in t) return t[k]; ctxCalls++; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
    };
    w.Element.prototype.getBoundingClientRect = function () { return { width: 900, height: 500, left: 0, top: 0, right: 900, bottom: 500, x: 0, y: 0 }; };
    w.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() { setTimeout(() => this.cb([]), 0); } disconnect() {} };
    w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    const raf = w.requestAnimationFrame.bind(w);
    w.requestAnimationFrame = (cb) => raf((t) => { frames++; cb(t); });
    w.HTMLElement.prototype.setPointerCapture = () => {};
  },
});
const w = dom.window, d = w.document;
const failures = [];
const check = (ok, what) => { console.log(ok ? '  ok  ' : '  FAIL', what); if (!ok) failures.push(what); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const txt = (sel) => [...d.querySelectorAll(sel)].map((e) => e.textContent.trim());
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
await sleep(1500);
console.log('title:', txt('h1'), txt('.hero-title p'));
console.log('kpis t0:', txt('.kpi-value'));
console.log('alerts:', txt('.alert h3'));
console.log('live attack:', txt('.la-route'), txt('.la-meta'));
console.log('events rows t0:', d.querySelectorAll('tr.row').length);
console.log('traffic path len:', d.querySelector('.ln.in')?.getAttribute('d')?.length);
console.log('map land path len:', d.querySelector('.threat-map path')?.getAttribute('d')?.length, 'hotspots', d.querySelectorAll('.hs').length);
await sleep(9000);
console.log('kpis t9:', txt('.kpi-value'));
console.log('events rows t9:', d.querySelectorAll('tr.row').length, 'storage:', txt('.storage-foot span')[0]);
console.log('legend:', txt('.legend b'));
// block IPs
const block = [...d.querySelectorAll('.btn.danger')][0];
if (block) { click(block); await sleep(800); console.log('after block:', txt('.alert-done'), 'toasts:', txt('.toast span')); }
// filter events by blocked
const chip = [...d.querySelectorAll('.chip')].find((b) => b.textContent === 'Blocked'); click(chip); await sleep(100);
console.log('blocked filter statuses:', [...new Set(txt('tr.row .status'))]);
// expand row
click(d.querySelector('tr.row')); await sleep(100); console.log('detail:', txt('tr.detail dd'));
// pause
click(d.querySelector('.live-btn')); await sleep(50); const kp = txt('.kpi-value').join(); const ev = d.querySelectorAll('tr.row').length;
await sleep(5000); console.log('paused stable:', kp === txt('.kpi-value').join(), ev === d.querySelectorAll('tr.row').length, txt('.live-btn'));
click(d.querySelector('.live-btn')); await sleep(300); console.log('resumed kpis:', txt('.kpi-value'));
// range via segmented control
click([...d.querySelectorAll('.seg button')].find((b) => b.textContent === '7d')); await sleep(900);
console.log('7d kpis:', txt('.kpi-value'), 'ticks:', txt('.tick').slice(0, 3), 'delta:', txt('.kpi-delta')[0]);
// region via select
click(d.querySelector('.select-btn')); await sleep(50); click([...d.querySelectorAll('.select-menu button')].find((b) => b.textContent.includes('Frankfurt'))); await sleep(900);
console.log('region:', txt('.hero-title p'), txt('.la-route'));
// cycle attacks
const next = d.querySelector('.la-pager button[aria-label="Next attack"]'); if (next) { const before = txt('.la-route')[0]; click(next); await sleep(50); console.log('cycle:', before, '=>', txt('.la-route')[0]); }
// nav toast
click(d.querySelectorAll('.nav-btn')[3]); await sleep(50); console.log('nav toast:', txt('.toast span').slice(-1));
// search box filters the events log
click([...d.querySelectorAll('.chip')].find((b) => b.textContent === 'All')); await sleep(50);
const allRows = d.querySelectorAll('tr.row').length;
const firstIp = d.querySelector('tr.row')?.textContent ?? '';
const input = d.querySelector('.search input');
const setVal = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
const typeIn = (v) => { setVal.call(input, v); input.dispatchEvent(new w.Event('input', { bubbles: true })); };
typeIn('zzzz-no-match'); await sleep(50);
const noMatch = d.querySelectorAll('tr.row').length;
console.log('search none:', noMatch, txt('.events .count'), txt('td.empty'));
typeIn('T1'); await sleep(50);
const someMatch = d.querySelectorAll('tr.row').length;
console.log('search T1:', someMatch, 'of', allRows, txt('.events .count'));
typeIn(''); await sleep(50);
// bell panel
click(d.querySelector('.bell-wrap .icon-btn')); await sleep(50);
console.log('bell:', txt('.bell-wrap .badge'), txt('.bell-panel li b'));
console.log('frames:', frames, 'ctxCalls:', ctxCalls);
check(d.querySelectorAll('.kpi-value').length === 4, 'four KPI tiles render');
check(d.querySelectorAll('tr.row').length > 0, 'events log has rows');
check((d.querySelector('.ln.in')?.getAttribute('d') ?? '').length > 50, 'traffic chart draws');
check(frames > 50, 'globe animation loop runs');
check(noMatch === 0 && someMatch > 0, 'search filters the events log');
check(!!d.querySelector('.bell-panel'), 'notification panel opens');
check(d.querySelectorAll('.sidebar .nav-btn').length === 8 && !!d.querySelector('.avatar'), 'sidebar renders nav, settings and profile');
check(errors.length === 0, 'no runtime errors' + (errors.length ? ': ' + errors[0].slice(0, 300) : ''));
w.close();
process.exit(failures.length ? 1 : 0);
