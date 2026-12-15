import { useEffect, useRef, useState } from 'react';
import { ChartLine, Check, Globe, LayoutGrid, ListTree, Pause, Play, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import type { Alert, Filters, TimeRange } from '../data/types';
import { REGIONS } from '../data/places';
import { AlertBell, Logo, SearchBox } from './Chrome';

const ENVS = ['Production', 'Staging', 'Development'] as const;
const RANGES: Array<{ value: TimeRange; label: string }> = [
  { value: '1h', label: '1 hour' },
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
];

function hhmm(ms: number) {
  return new Date(ms).toISOString().slice(11, 16);
}

/** Phone header: a slim sticky bar (brand, live state, bell) over a search + filters row. */
export function MobileTopBar({
  paused,
  onTogglePaused,
  query,
  onQuery,
  onOpenFilters,
  filters,
  alerts,
}: {
  paused: boolean;
  onTogglePaused: () => void;
  query: string;
  onQuery: (q: string) => void;
  onOpenFilters: () => void;
  filters: Filters;
  alerts: Alert[];
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(t);
  }, []);
  const region = REGIONS.find((r) => r.id === filters.regionId) ?? REGIONS[0];
  return (
    <>
      <header className="m-top">
        <span className="m-brand">
          <Logo size={28} />
          <b>Orbwatch</b>
        </span>
        <button
          className={paused ? 'm-live paused' : 'm-live'}
          onClick={onTogglePaused}
          aria-pressed={paused}
          aria-label={paused ? 'Feed paused. Resume live feed' : 'Live feed. Pause it'}
        >
          <span className="live-dot" />
          {paused ? 'Paused' : 'Live'}
          <span className="m-live-clock">{hhmm(now)} UTC</span>
          {paused ? <Play size={11} /> : <Pause size={11} />}
        </button>
        <AlertBell alerts={alerts} />
      </header>
      <div className="m-tools">
        <SearchBox value={query} onChange={onQuery} />
        <button className="m-filter-btn" onClick={onOpenFilters} aria-label="Filters" aria-haspopup="dialog">
          <SlidersHorizontal size={16} strokeWidth={1.8} />
        </button>
      </div>
      <button className="m-scope" onClick={onOpenFilters}>
        <span>{region.label}</span>
        <i aria-hidden="true">·</i>
        <span>{filters.environment}</span>
        <i aria-hidden="true">·</i>
        <span>Last {filters.range}</span>
        <span className="m-scope-edit">Change</span>
      </button>
    </>
  );
}

/** Bottom sheet holding the region, environment and time range filters. */
export function FilterSheet({
  open,
  filters,
  onChange,
  onClose,
}: {
  open: boolean;
  filters: Filters;
  onChange: (f: Filters) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(filters);
  useEffect(() => {
    if (!open) return;
    setDraft(filters);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    panel.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', esc);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  const apply = () => {
    onChange(draft);
    onClose();
  };
  return (
    <div className="sheet-wrap">
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Filters" tabIndex={-1} ref={panel}>
        <span className="sheet-handle" aria-hidden="true" />
        <header className="sheet-head">
          <h2>Filters</h2>
          <button className="icon-btn" aria-label="Close filters" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div className="sheet-body">
          <fieldset>
            <legend>Region</legend>
            <div className="opt-list" role="radiogroup" aria-label="Region">
              {REGIONS.map((r) => (
                <button
                  key={r.id}
                  role="radio"
                  aria-checked={draft.regionId === r.id}
                  className={draft.regionId === r.id ? 'opt on' : 'opt'}
                  onClick={() => setDraft((d) => ({ ...d, regionId: r.id }))}
                >
                  <span>
                    {r.label}
                    <small>
                      {r.site.city}, {r.site.country}
                    </small>
                  </span>
                  {draft.regionId === r.id && <Check size={16} />}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Environment</legend>
            <div className="seg seg-lg" role="radiogroup" aria-label="Environment">
              {ENVS.map((v) => (
                <button key={v} role="radio" aria-checked={draft.environment === v} className={draft.environment === v ? 'on' : undefined} onClick={() => setDraft((d) => ({ ...d, environment: v }))}>
                  {v}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Time range</legend>
            <div className="seg seg-lg" role="radiogroup" aria-label="Time range">
              {RANGES.map((r) => (
                <button key={r.value} role="radio" aria-checked={draft.range === r.value} className={draft.range === r.value ? 'on' : undefined} onClick={() => setDraft((d) => ({ ...d, range: r.value }))}>
                  {r.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <footer className="sheet-foot">
          <button className="btn primary" onClick={apply}>
            Show results
          </button>
        </footer>
      </div>
    </div>
  );
}

export const MOBILE_TABS = [
  { id: 'sec-globe', label: 'Overview', Icon: LayoutGrid },
  { id: 'sec-alerts', label: 'Alerts', Icon: TriangleAlert },
  { id: 'sec-traffic', label: 'Traffic', Icon: ChartLine },
  { id: 'sec-map', label: 'Map', Icon: Globe },
  { id: 'sec-events', label: 'Events', Icon: ListTree },
] as const;

/** Bottom tab bar: jumps between sections and follows the scroll position. */
export function MobileTabs({ alertCount }: { alertCount: number }) {
  const [active, setActive] = useState<string>(MOBILE_TABS[0].id);
  useEffect(() => {
    // Scrollspy: the active tab is the last section whose top has passed under the header.
    let raf = 0;
    const update = () => {
      raf = 0;
      let current: string = MOBILE_TABS[0].id;
      for (const t of MOBILE_TABS) {
        const el = document.getElementById(t.id);
        if (el && el.getBoundingClientRect().top <= 140) current = t.id;
      }
      // At the very bottom, the last section is the one in view.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = MOBILE_TABS[MOBILE_TABS.length - 1].id;
      setActive(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  const go = (id: string) => {
    setActive(id);
    const el = document.getElementById(id);
    if (!el) return;
    if (id === MOBILE_TABS[0].id) window.scrollTo({ top: 0, behavior: 'smooth' });
    else el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <nav className="m-tabs" aria-label="Sections">
      {MOBILE_TABS.map(({ id, label, Icon }) => (
        <button key={id} className={id === active ? 'm-tab on' : 'm-tab'} aria-current={id === active ? 'true' : undefined} onClick={() => go(id)}>
          <span className="m-tab-icon">
            <Icon size={19} strokeWidth={1.7} />
            {id === 'sec-alerts' && alertCount > 0 && <span className="badge">{alertCount > 9 ? '9+' : alertCount}</span>}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}

