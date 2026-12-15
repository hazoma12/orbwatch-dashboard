import { useEffect, useReducer, useRef } from 'react';
import { TRAFFIC_WINDOW } from './mockSource';
import type { Alert, DashboardSnapshot, DashboardSource, Filters, LiveUpdate } from './types';

const MAX_EVENTS = 60;
const MAX_ALERTS = 6;

type State =
  | { status: 'loading'; data: DashboardSnapshot | null; error?: undefined }
  | { status: 'ready'; data: DashboardSnapshot; error?: undefined }
  | { status: 'error'; data: DashboardSnapshot | null; error: string };

type Action =
  | { type: 'load' }
  | { type: 'loaded'; data: DashboardSnapshot }
  | { type: 'failed'; error: string }
  | { type: 'updates'; updates: LiveUpdate[]; filters: Filters }
  | { type: 'alert-state'; id: string; state: Alert['state'] };

function apply(d: DashboardSnapshot, u: LiveUpdate, filters: Filters): DashboardSnapshot {
  switch (u.type) {
    case 'event':
      return { ...d, events: [u.event, ...d.events].slice(0, MAX_EVENTS) };
    case 'attack':
      return { ...d, attacks: [...d.attacks, u.attack].slice(-6) };
    case 'attack-progress':
      return { ...d, attacks: d.attacks.map((a) => (a.id === u.id ? { ...a, attempts: u.attempts } : a)) };
    case 'attack-end':
      return { ...d, attacks: d.attacks.filter((a) => a.id !== u.id) };
    case 'traffic': {
      const traffic = u.replaceLast
        ? [...d.traffic.slice(0, -1), { ...u.point, t: d.traffic[d.traffic.length - 1]?.t ?? u.point.t }]
        : [...d.traffic, u.point].slice(-TRAFFIC_WINDOW[filters.range].points);
      return { ...d, traffic };
    }
    case 'kpi':
      return { ...d, kpis: d.kpis.map((k) => (k.id === u.id ? { ...k, value: k.value + u.delta } : k)) };
    case 'alert':
      return { ...d, alerts: [u.alert, ...d.alerts].slice(0, MAX_ALERTS) };
    case 'storage':
      return { ...d, storage: u.storage };
    case 'hotspot': {
      const i = d.hotspots.findIndex((h) => h.place.city === u.place.city);
      if (i === -1) return { ...d, hotspots: [...d.hotspots, { place: u.place, count: 1, severity: 'low' }] };
      const hotspots = d.hotspots.slice();
      hotspots[i] = { ...hotspots[i], count: hotspots[i].count + 1 };
      return { ...d, hotspots };
    }
  }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'load':
      return { status: 'loading', data: state.data };
    case 'loaded':
      return { status: 'ready', data: action.data };
    case 'failed':
      return { status: 'error', data: state.data, error: action.error };
    case 'updates': {
      if (!state.data) return state;
      let data = state.data;
      for (const u of action.updates) data = apply(data, u, action.filters);
      return { ...state, data } as State;
    }
    case 'alert-state': {
      if (!state.data) return state;
      const alerts = state.data.alerts.map((a) => (a.id === action.id ? { ...a, state: action.state } : a));
      return { ...state, data: { ...state.data, alerts } } as State;
    }
  }
}

/**
 * Loads a snapshot for the current filters, then applies the live stream.
 * While paused, updates are queued and applied in one batch on resume, so
 * nothing is lost and attack lifecycles stay consistent.
 */
export function useDashboard(source: DashboardSource, filters: Filters, paused: boolean) {
  const [state, dispatch] = useReducer(reducer, { status: 'loading', data: null });
  const pausedRef = useRef(paused);
  const queue = useRef<LiveUpdate[]>([]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused && queue.current.length) {
      dispatch({ type: 'updates', updates: queue.current.splice(0), filters });
    }
  }, [paused, filters]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    queue.current = [];
    dispatch({ type: 'load' });
    source
      .snapshot(filters)
      .then((data) => {
        if (cancelled) return;
        dispatch({ type: 'loaded', data });
        // Batch updates per animation frame to keep renders cheap.
        let pending: LiveUpdate[] = [];
        let frame = 0;
        unsubscribe = source.subscribe(filters, (u) => {
          if (pausedRef.current) {
            if (queue.current.length < 2000) queue.current.push(u);
            return;
          }
          pending.push(u);
          if (!frame) {
            frame = requestAnimationFrame(() => {
              frame = 0;
              const updates = pending;
              pending = [];
              dispatch({ type: 'updates', updates, filters });
            });
          }
        });
      })
      .catch((e: unknown) => !cancelled && dispatch({ type: 'failed', error: String(e) }));
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [source, filters]);

  const setAlertState = (id: string, s: Alert['state']) => dispatch({ type: 'alert-state', id, state: s });
  return { ...state, setAlertState };
}
