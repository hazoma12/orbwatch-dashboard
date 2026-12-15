import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MockDataSource } from './data/mockSource';
import { REGIONS } from './data/places';
import type { DashboardSource, Filters, TimeRange } from './data/types';
import { useDashboard } from './data/useDashboard';
import { AlertBell, FilterIcons, LiveToggle, Logo, SearchBox, Select, Sidebar } from './components/Chrome';
import { Globe } from './components/Globe';
import { AlertCard, EventsLog, KpiCard, LiveAttackCard, LogStorage, Toasts, type Toast } from './components/Panels';
import { ThreatMap } from './components/ThreatMap';
import { TrafficChart } from './components/TrafficChart';
import { FilterSheet, MobileTabs, MobileTopBar } from './components/Mobile';
import { MOBILE_QUERY, useMediaQuery } from './lib/useMedia';

const STORAGE_KEY = 'orbwatch.filters.v1';
const DEFAULT_FILTERS: Filters = { regionId: REGIONS[0].id, environment: 'Production', range: '24h' };

function loadFilters(): Filters {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const f = { ...DEFAULT_FILTERS, ...JSON.parse(raw) } as Filters;
      if (REGIONS.some((r) => r.id === f.regionId)) return f;
    }
  } catch {
    /* storage may be unavailable in sandboxed frames */
  }
  return DEFAULT_FILTERS;
}

export default function App({ source: injected }: { source?: DashboardSource }) {
  const source = useMemo(() => injected ?? new MockDataSource(), [injected]);
  const [filters, setFilters] = useState<Filters>(loadFilters);
  const [paused, setPaused] = useState(false);
  const { status, data, error, setAlertState } = useDashboard(source, filters, paused);
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const [busyAlert, setBusyAlert] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [query, setQuery] = useState('');
  const cardRef = useRef<HTMLDivElement>(null);
  const mobile = useMediaQuery(MOBILE_QUERY);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
    } catch {
      /* ignore */
    }
  }, [filters]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const region = REGIONS.find((r) => r.id === filters.regionId) ?? REGIONS[0];
  const attacks = data?.attacks ?? [];
  const featured = attacks.find((a) => a.id === featuredId) ?? attacks[0];

  const cycle = (dir: 1 | -1) => {
    if (!attacks.length) return;
    const i = featured ? attacks.indexOf(featured) : 0;
    setFeaturedId(attacks[(i + dir + attacks.length) % attacks.length].id);
  };

  const act = async (alertId: string, action: 'block' | 'dismiss') => {
    setBusyAlert(alertId);
    try {
      const res = await source.act({ alertId, action });
      setAlertState(alertId, action === 'block' ? 'blocked' : 'dismissed');
      toast(res.message, action === 'block' ? 'ok' : 'info');
    } catch {
      toast('That action failed. Try again.', 'danger');
    } finally {
      setBusyAlert(null);
    }
  };

  const setRange = (range: TimeRange) => setFilters((f) => ({ ...f, range }));
  const allAlerts = data?.alerts ?? [];
  const openCount = allAlerts.filter((a) => a.state === 'open').length;
  const alerts = allAlerts.filter((a) => a.state !== 'dismissed').slice(0, mobile ? 4 : 2);

  return (
    <div className={mobile ? 'app is-mobile' : 'app'}>
      {!mobile && (
      <Sidebar
        active="overview"
        incidentCount={(data?.alerts ?? []).filter((a) => a.state === 'open').length}
        onNavigate={(id, label) => id !== 'overview' && toast(`${label} isn't part of this preview yet.`)}
      />
      )}
      <div className="main">
        {mobile ? (
          <MobileTopBar
            paused={paused}
            onTogglePaused={() => setPaused((p) => !p)}
            query={query}
            onQuery={setQuery}
            onOpenFilters={() => setSheetOpen(true)}
            filters={filters}
            alerts={allAlerts}
          />
        ) : (
        <header className="topbar">
          <div className="tb-left">
            <span className="brand-mobile">
              <Logo size={30} />
              <b>Orbwatch</b>
            </span>
            <nav className="crumbs" aria-label="Breadcrumb">
              <span className="muted">Overview</span>
              <span className="crumb-sep">/</span>
              <span aria-current="page">Live Monitoring</span>
            </nav>
          </div>
          <div className="tb-right">
            <SearchBox value={query} onChange={setQuery} />
            <div className="filters">
            <Select
              icon={FilterIcons.region}
              label="Region"
              value={filters.regionId}
              options={REGIONS.map((r) => ({ value: r.id, label: r.label }))}
              onChange={(regionId) => setFilters((f) => ({ ...f, regionId }))}
            />
            <Select
              icon={FilterIcons.env}
              label="Environment"
              value={filters.environment}
              options={(['Production', 'Staging', 'Development'] as const).map((v) => ({ value: v, label: v }))}
              onChange={(environment) => setFilters((f) => ({ ...f, environment }))}
            />
            <Select
              icon={FilterIcons.range}
              label="Range"
              value={filters.range}
              options={[
                { value: '1h', label: 'Last 1h' },
                { value: '24h', label: 'Last 24h' },
                { value: '7d', label: 'Last 7d' },
              ]}
              onChange={setRange}
            />
            </div>
            <LiveToggle paused={paused} onToggle={() => setPaused((p) => !p)} />
            <AlertBell alerts={data?.alerts ?? []} />
          </div>
        </header>
        )}

        {error && <div className="error card">Couldn't load the dashboard: {error}</div>}

        <div className={status === 'loading' ? 'grid loading' : 'grid'}>
          <section className="hero" id="sec-globe">
            <div className="hero-title">
              <h1>Cyber Threat Monitor</h1>
              <p>
                Live attacks against {region.label}, {filters.environment.toLowerCase()}.
              </p>
            </div>
            <Globe attacks={attacks} featuredId={featured?.id ?? null} onSelect={setFeaturedId} cardRef={cardRef} />
            <LiveAttackCard ref={cardRef} attacks={attacks} featured={featured} onCycle={cycle} />
          </section>

          <div className="kpis" id="sec-overview">
            {(data?.kpis ?? []).map((k) => (
              <KpiCard key={k.id} kpi={k} range={filters.range} />
            ))}
            {!data && Array.from({ length: 4 }, (_, i) => <div key={i} className="kpi card skeleton" />)}
          </div>

          <TrafficChart id="sec-traffic" data={data?.traffic ?? []} range={filters.range} onRange={setRange} />

          <aside className="rail">
            <div className="alerts" id="sec-alerts">
              {mobile && (
                <h2 className="m-section">
                  Active alerts <span className="count">{openCount}</span>
                </h2>
              )}
              {alerts.map((a, i) => (
                <AlertCard
                  key={a.id}
                  alert={a}
                  busy={busyAlert === a.id}
                  onBlock={() => act(a.id, 'block')}
                  onDismiss={() => act(a.id, 'dismiss')}
                  compact={mobile}
                  defaultOpen={i === 0}
                />
              ))}
            </div>
            {data && <LogStorage storage={data.storage} />}
            {data && <ThreatMap id="sec-map" hotspots={data.hotspots} />}
            <EventsLog id="sec-events" compact={mobile} events={data?.events ?? []} query={query} onClearQuery={() => setQuery('')} />
          </aside>
        </div>
        <footer className="foot muted">
          Simulated data from a mock feed. Swap <code>MockDataSource</code> for your own API to go live.
        </footer>
      </div>
      {mobile && <MobileTabs alertCount={openCount} />}
      <FilterSheet open={sheetOpen} filters={filters} onChange={setFilters} onClose={() => setSheetOpen(false)} />
      <Toasts toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </div>
  );
}
