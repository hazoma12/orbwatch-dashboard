import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  Bell,
  Bug,
  ChartLine,
  ChevronDown,
  Clock,
  GitFork,
  Globe,
  LayoutGrid,
  MapPin,
  MonitorDot,
  Network,
  Pause,
  Play,
  Search,
  Settings,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { Alert } from '../data/types';
import { fmtAgo } from '../lib/util';

export const NAV = [
  { id: 'overview', label: 'Overview', Icon: LayoutGrid },
  { id: 'map', label: 'Global threat map', Icon: Globe },
  { id: 'incidents', label: 'Incidents', Icon: TriangleAlert },
  { id: 'endpoints', label: 'Endpoints', Icon: MonitorDot },
  { id: 'network', label: 'Network', Icon: Network },
  { id: 'malware', label: 'Malware', Icon: Bug },
  { id: 'reports', label: 'Reports', Icon: ChartLine },
] as const;

/** Own mark: a gradient tile holding an orbit ring around a core. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id="ow-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7ff8ef" />
          <stop offset="0.55" stopColor="#2ee2d6" />
          <stop offset="1" stopColor="#139a96" />
        </linearGradient>
        <linearGradient id="ow-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#ow-tile)" />
      <rect x="1" y="1" width="38" height="20" rx="10" fill="url(#ow-shine)" />
      <circle cx="20" cy="20" r="7.4" fill="none" stroke="#04211f" strokeWidth="3" />
      <ellipse cx="20" cy="20" rx="14" ry="5" fill="none" stroke="#04211f" strokeWidth="2" transform="rotate(-30 20 20)" />
      <circle cx="31.2" cy="13.6" r="2.4" fill="#04211f" />
    </svg>
  );
}

export function Sidebar({
  active,
  incidentCount,
  onNavigate,
}: {
  active: string;
  incidentCount: number;
  onNavigate: (id: string, label: string) => void;
}) {
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="sidebar-logo" title="Orbwatch">
        <Logo />
      </div>
      <span className="sidebar-sep" aria-hidden="true" />
      <ul>
        {NAV.map(({ id, label, Icon }) => (
          <li key={id}>
            <button
              className={id === active ? 'nav-btn active' : 'nav-btn'}
              aria-label={id === 'incidents' && incidentCount ? `${label}, ${incidentCount} open` : label}
              aria-current={id === active ? 'page' : undefined}
              data-tip={label}
              onClick={() => onNavigate(id, label)}
            >
              <Icon size={18} strokeWidth={1.6} />
              {id === 'incidents' && incidentCount > 0 && <i className="nav-badge" aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
      <div className="sidebar-foot">
        <button className="nav-btn" aria-label="Settings" data-tip="Settings" onClick={() => onNavigate('settings', 'Settings')}>
          <Settings size={18} strokeWidth={1.6} />
        </button>
        <button className="avatar" aria-label="Signed in as SOC analyst" data-tip="SOC analyst · Tier 2" onClick={() => onNavigate('profile', 'Profile')}>
          SA
          <i className="presence" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

/** Searches the events log. Ctrl/Cmd+K focuses it, Escape clears it. */
export function SearchBox({ value, onChange, inputRef }: { value: string; onChange: (v: string) => void; inputRef?: Ref<HTMLInputElement> }) {
  const local = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        local.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <label className="search">
      <Search size={14} strokeWidth={1.8} />
      <input
        ref={(el) => {
          local.current = el;
          if (typeof inputRef === 'function') inputRef(el);
          else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
        }}
        type="search"
        placeholder="Search IP, host, ATT&CK…"
        aria-label="Search security events"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            onChange('');
            e.currentTarget.blur();
          }
        }}
      />
      {value ? (
        <button className="search-clear" aria-label="Clear search" onClick={() => onChange('')}>
          <X size={13} />
        </button>
      ) : (
        <kbd>⌘K</kbd>
      )}
    </label>
  );
}

/** Notification bell: unread count, and a panel with the open alerts. */
export function AlertBell({ alerts }: { alerts: Alert[] }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const openAlerts = alerts.filter((a) => a.state === 'open');
  const unread = openAlerts.filter((a) => !seen.has(a.id)).length;
  const now = Date.now();
  return (
    <div className="bell-wrap" ref={ref}>
      <button
        className={unread ? 'icon-btn has-unread' : 'icon-btn'}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={16} strokeWidth={1.7} />
        {unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <header>
            <b>Notifications</b>
            <button className="link-btn" disabled={!unread} onClick={() => setSeen(new Set(openAlerts.map((a) => a.id)))}>
              Mark all read
            </button>
          </header>
          {openAlerts.length === 0 && <p className="muted bell-empty">No open alerts. The queue is clear.</p>}
          <ul>
            {openAlerts.slice(0, 6).map((a) => (
              <li key={a.id} className={seen.has(a.id) ? 'read' : undefined}>
                <span className={`sev-dot sev-${a.severity}`} />
                <div>
                  <b>{a.title}</b>
                  <small className="muted">
                    {a.incident} · {a.technique.id}
                  </small>
                </div>
                <time className="muted">{fmtAgo(a.at, now)}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface Option<T extends string> {
  value: T;
  label: string;
}

export function Select<T extends string>({
  icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: ReactNode;
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const current = options.find((o) => o.value === value);
  return (
    <div className="select" ref={ref}>
      <button className="select-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}
        <span className="muted">{label}:</span>
        <span>{current?.label}</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <ul className="select-menu" role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={o.value}>
              <button
                role="option"
                aria-selected={o.value === value}
                className={o.value === value ? 'selected' : undefined}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
              >
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const FilterIcons = {
  region: <MapPin size={14} strokeWidth={1.6} />,
  env: <GitFork size={14} strokeWidth={1.6} />,
  range: <Clock size={14} strokeWidth={1.6} />,
};

function utcClock(ms: number) {
  return new Date(ms).toISOString().slice(11, 19);
}

export function LiveToggle({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <button
      className={paused ? 'live-btn paused' : 'live-btn'}
      onClick={onToggle}
      aria-pressed={paused}
      aria-label={paused ? 'Feed paused. Resume live feed' : 'Live feed. Pause it'}
    >
      <span className="live-dot" />
      <span className="live-label">{paused ? 'Paused' : 'Live'}</span>
      <span className="live-clock">{utcClock(now)} UTC</span>
      {paused ? <Play size={12} /> : <Pause size={12} />}
    </button>
  );
}
