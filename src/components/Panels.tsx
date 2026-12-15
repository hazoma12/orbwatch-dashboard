import { useEffect, useRef, useState, type Ref } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  FileWarning,
  Lock,
  Radar,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  TriangleAlert,
  UserCog,
  X,
} from 'lucide-react';
import type { Alert, Attack, EventStatus, Kpi, SecurityEvent, StorageStats, TimeRange } from '../data/types';
import { placeLabel } from '../data/places';
import { fmtAgo, fmtClock, fmtDuration, fmtInt, prefersReducedMotion } from '../lib/util';

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

export function AnimatedNumber({ value, format = fmtInt }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 650);
      const v = a + (value - a) * (1 - (1 - k) ** 3);
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

/* ---------------------------------------------------------------- live attack */

export function LiveAttackCard({
  ref,
  attacks,
  featured,
  onCycle,
}: {
  ref: Ref<HTMLDivElement>;
  attacks: Attack[];
  featured: Attack | undefined;
  onCycle: (dir: 1 | -1) => void;
}) {
  const now = useNow(1000);
  if (!featured) {
    return (
      <div className="live-attack card" ref={ref}>
        <div className="la-head">
          <span className="dot ok" /> No active attacks
        </div>
        <p className="muted small">The edge is quiet. New attacks appear here as they start.</p>
      </div>
    );
  }
  const idx = attacks.indexOf(featured);
  const pct = Math.min(100, (featured.attempts / featured.expectedAttempts) * 100);
  return (
    <div className="live-attack card" ref={ref} aria-live="polite">
      <div className="la-head">
        <span className="dot danger pulse" /> Live attack
        <span className="la-time">{fmtDuration(now - featured.startedAt)}</span>
      </div>
      <div className="la-route">
        {placeLabel(featured.source)} <span className="arrow">→</span> {placeLabel(featured.target)}
      </div>
      <div className="la-meta">
        {featured.type} <span className="sep">·</span> {featured.sourceIp}
        <span className={`sev sev-${featured.severity}`}>{featured.severity}</span>
      </div>
      <dl className="la-facts">
        <div>
          <dt>Target</dt>
          <dd>{featured.service}</dd>
        </div>
        <div>
          <dt>Network</dt>
          <dd title={featured.asn.org}>AS{featured.asn.num} {featured.asn.org}</dd>
        </div>
        <div>
          <dt>Rate</dt>
          <dd>{fmtInt(featured.ratePerMin)}/min</dd>
        </div>
        <div>
          <dt>ATT&amp;CK</dt>
          <dd title={featured.technique.name}>{featured.technique.id}</dd>
        </div>
      </dl>
      <div className="la-progress">
        <div className="bar">
          <span style={{ width: `${pct}%` }} />
        </div>
        <b>{fmtInt(featured.attempts)}</b>
      </div>
      {attacks.length > 1 && (
        <div className="la-pager">
          <button onClick={() => onCycle(-1)} aria-label="Previous attack">
            ‹
          </button>
          <span>
            {idx + 1} / {attacks.length}
          </span>
          <button onClick={() => onCycle(1)} aria-label="Next attack">
            ›
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- KPIs */

const KPI_ICON = { bypassed: ShieldOff, incidents: TriangleAlert, detected: Radar, failedLogins: Lock } as const;
const PERIOD: Record<TimeRange, string> = { '1h': 'vs last hour', '24h': 'vs yesterday', '7d': 'vs last week' };

export function KpiCard({ kpi, range }: { kpi: Kpi; range: TimeRange }) {
  const Icon = KPI_ICON[kpi.id];
  const good = kpi.lowerIsBetter ? kpi.deltaPct <= 0 : kpi.deltaPct >= 0;
  const Arrow = kpi.deltaPct >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="kpi card">
      <div className="kpi-head">
        <span className="icon-chip">
          <Icon size={13} strokeWidth={1.7} />
        </span>
        {kpi.label}
      </div>
      <div className="kpi-value">
        <AnimatedNumber value={kpi.value} />
      </div>
      <div className={good ? 'kpi-delta good' : 'kpi-delta bad'}>
        <Arrow size={13} /> {Math.abs(kpi.deltaPct)}% <span className="muted">{PERIOD[range]}</span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- alerts */

const ALERT_ICON = { 'brute-force': TriangleAlert, malware: ShieldCheck, exfiltration: FileWarning, privilege: UserCog } as const;

export function AlertCard({
  alert,
  busy,
  onBlock,
  onDismiss,
  compact = false,
  defaultOpen = true,
}: {
  alert: Alert;
  busy: boolean;
  onBlock: () => void;
  onDismiss: () => void;
  /** Phone layout: the card collapses to one tappable row. */
  compact?: boolean;
  defaultOpen?: boolean;
}) {
  const now = useNow(5000);
  const [expanded, setExpanded] = useState(defaultOpen);
  const Icon = ALERT_ICON[alert.kind];
  const critical = alert.severity === 'critical' && alert.state === 'open';
  const open = !compact || expanded;
  const head = (
    <>
      <Icon size={15} strokeWidth={1.7} className={critical ? 'danger' : undefined} />
      <h3>{alert.title}</h3>
      <time dateTime={new Date(alert.at).toISOString()}>{fmtAgo(alert.at, now)}</time>
      {compact && <ChevronDown size={15} className={expanded ? 'chev up' : 'chev'} aria-hidden="true" />}
    </>
  );
  const cls = ['alert', 'card', critical && 'critical', compact && 'compact', compact && !expanded && 'collapsed'].filter(Boolean).join(' ');
  return (
    <article className={cls}>
      {compact ? (
        <header>
          <button className="alert-toggle" aria-expanded={expanded} onClick={() => setExpanded((x) => !x)}>
            {head}
          </button>
        </header>
      ) : (
        <header>{head}</header>
      )}
      {!open ? (
        <div className="alert-meta">
          <span className={`sev-text sev-${alert.severity}`}>{alert.severity}</span>
          <span>{alert.incident}</span>
          {alert.state === 'blocked' && <span className="good">Blocked</span>}
        </div>
      ) : (
        <>
      <div className="alert-meta">
        <span>{alert.incident}</span>
        <span className="tech" title={alert.technique.name}>
          {alert.technique.id} · {alert.technique.name}
        </span>
      </div>
      <p>
        {alert.summary.map((s, i) => (typeof s === 'string' ? <span key={i}>{s}</span> : <strong key={i}>{s.strong}</strong>))}
      </p>
      {alert.state === 'open' && alert.blockableIps && (
        <div className="alert-actions">
          <button className="btn danger" disabled={busy} onClick={onBlock}>
            {busy ? 'Blocking…' : `Block ${alert.blockableIps.length > 1 ? 'IPs' : 'IP'}`}
          </button>
          <button className="btn ghost" disabled={busy} onClick={onDismiss}>
            Ignore
          </button>
        </div>
      )}
      {alert.state === 'blocked' && (
        <div className="alert-done">
          <Check size={13} /> {alert.blockableIps?.length} {alert.blockableIps?.length === 1 ? 'IP' : 'IPs'} blocked at the edge
        </div>
      )}
        </>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------- storage */

const TICKS = 64;

function tickColor(f: number) {
  // teal → lime → amber → orange, matching the reference's heat bar.
  const stops = [
    [46, 226, 214],
    [163, 230, 53],
    [250, 204, 21],
    [249, 115, 22],
  ];
  const x = f * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const k = x - i;
  const c = stops[i].map((v, j) => Math.round(v + (stops[i + 1][j] - v) * k));
  return `rgb(${c.join(',')})`;
}

export function LogStorage({ storage }: { storage: StorageStats }) {
  const [open, setOpen] = useState(false);
  const used = storage.usedTB / storage.totalTB;
  const usedTicks = Math.round(used * TICKS);
  return (
    <section className="card storage">
      <header className="card-head">
        <h2>Log storage</h2>
        <button className="pill-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          Details <ChevronDown size={12} className={open ? 'flip' : undefined} />
        </button>
      </header>
      <div className="storage-labels">
        <span>{Math.round(used * 100)}% used</span>
        <span style={{ left: `${Math.min(used, 0.8) * 100}%` }} className="free">
          {100 - Math.round(used * 100)}% free
        </span>
      </div>
      <div className="ticks" role="meter" aria-valuemin={0} aria-valuemax={storage.totalTB} aria-valuenow={storage.usedTB} aria-label="Log storage used">
        {Array.from({ length: TICKS }, (_, i) => (
          <span key={i} style={i < usedTicks ? { background: tickColor(i / TICKS) } : undefined} />
        ))}
      </div>
      <div className="storage-foot">
        <span>
          <b>{storage.usedTB.toFixed(2)}</b> of {storage.totalTB} TB
        </span>
        <span>
          Compression <span className="good">+{storage.compressionGainPct}%</span>
        </span>
      </div>
      {open && (
        <ul className="breakdown">
          {storage.breakdown.map((b) => (
            <li key={b.source}>
              <span>{b.source}</span>
              <span className="bd-bar">
                <i style={{ width: `${(b.tb / storage.usedTB) * 100}%` }} />
              </span>
              <b>{b.tb.toFixed(2)} TB</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* -------------------------------------------------------------- events table */

const STATUS_LABEL: Record<EventStatus, string> = { resolved: 'Resolved', blocked: 'Blocked', investigating: 'Investigating' };
const FILTERS: Array<EventStatus | 'all'> = ['all', 'blocked', 'resolved', 'investigating'];

function matches(e: SecurityEvent, q: string) {
  const hay = [e.title, e.type, e.sourceIp, e.host, e.rule, e.detector, e.technique.id, e.technique.name, `AS${e.asn.num}`, e.asn.org, e.origin.city, e.origin.country]
    .join(' ')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => hay.includes(t));
}

export function EventsLog({
  events,
  query = '',
  onClearQuery,
  compact = false,
  id,
}: {
  events: SecurityEvent[];
  query?: string;
  onClearQuery?: () => void;
  /** Phone layout: a tappable list in place of the table. */
  compact?: boolean;
  id?: string;
}) {
  const [filter, setFilter] = useState<EventStatus | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const q = query.trim();
  const searched = q ? events.filter((e) => matches(e, q)) : events;
  const rows = filter === 'all' ? searched : searched.filter((e) => e.status === filter);
  return (
    <section className="card events" id={id}>
      <header className="card-head">
        <h2>Security events log</h2>
        <span className="count">{q ? `${searched.length} of ${events.length}` : events.length}</span>
      </header>
      {q && (
        <div className="search-note">
          Matching <b>“{q}”</b>
          <button className="link-btn" onClick={onClearQuery}>
            Clear
          </button>
        </div>
      )}
      <div className="chips" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button key={f} className={f === filter ? 'chip on' : 'chip'} aria-pressed={f === filter} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : STATUS_LABEL[f]}
          </button>
        ))}
      </div>
      {compact ? (
        <>
          <ul className="ev-list">
            {rows.slice(0, limit).map((e) => (
              <EventItem key={e.id} e={e} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} />
            ))}
            {rows.length === 0 && <li className="muted empty">{q ? 'No events match this search.' : 'No events with this status yet.'}</li>}
          </ul>
          {rows.length > limit && (
            <button className="btn ghost more-btn" onClick={() => setLimit((n) => n + 10)}>
              Show {Math.min(10, rows.length - limit)} more
            </button>
          )}
        </>
      ) : (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Security event</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <EventRow key={e.id} e={e} open={openId === e.id} onToggle={() => setOpenId(openId === e.id ? null : e.id)} />
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="muted empty">
                  {q ? 'No events match this search.' : 'No events with this status yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}
    </section>
  );
}

function EventDetail({ e }: { e: SecurityEvent }) {
  return (
    <dl>
      <dt>ATT&amp;CK</dt>
      <dd>
        {e.technique.id} {e.technique.name}
      </dd>
      <dt>Detector</dt>
      <dd>
        {e.detector} · {e.rule}
      </dd>
      <dt>Host</dt>
      <dd>{e.host}</dd>
      <dt>Source</dt>
      <dd>
        {e.sourceIp} · AS{e.asn.num} {e.asn.org}
      </dd>
      <dt>Origin</dt>
      <dd>{placeLabel(e.origin)}</dd>
      <dt>Severity</dt>
      <dd className={`sev-text sev-${e.severity}`}>{e.severity}</dd>
    </dl>
  );
}

function EventItem({ e, open, onToggle }: { e: SecurityEvent; open: boolean; onToggle: () => void }) {
  return (
    <li className={open ? 'ev-item open' : 'ev-item'}>
      <button className="ev-btn" aria-expanded={open} onClick={onToggle}>
        <span className={`sev-dot sev-${e.severity}`} />
        <span className="ev-main">
          <b>{e.title}</b>
          <small>
            <span className="mono">{fmtClock(e.at)}</span> · {e.sourceIp} · {e.host}
          </small>
        </span>
        <span className={`status ${e.status}`}>{STATUS_LABEL[e.status]}</span>
      </button>
      {open && (
        <div className="ev-detail">
          <EventDetail e={e} />
        </div>
      )}
    </li>
  );
}

function EventRow({ e, open, onToggle }: { e: SecurityEvent; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className={open ? 'row open' : 'row'} onClick={onToggle} tabIndex={0} onKeyDown={(k) => (k.key === 'Enter' || k.key === ' ') && (k.preventDefault(), onToggle())} aria-expanded={open}>
        <td className="mono">{fmtClock(e.at)}</td>
        <td className="ev-title">
          <span className={`sev-dot sev-${e.severity}`} />
          {e.title}
        </td>
        <td>
          <span className={`status ${e.status}`}>{STATUS_LABEL[e.status]}</span>
        </td>
      </tr>
      {open && (
        <tr className="detail">
          <td colSpan={3}>
            <EventDetail e={e} />
          </td>
        </tr>
      )}
    </>
  );
}

/* -------------------------------------------------------------------- toasts */

export interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'info' | 'danger';
}

export function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.tone === 'danger' ? <ShieldAlert size={15} /> : <ShieldCheck size={15} />}
          <span>{t.text}</span>
          <button aria-label="Close" onClick={() => onClose(t.id)}>
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
