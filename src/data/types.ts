// Domain model for the dashboard. A real backend only has to produce these
// shapes; every component consumes them and nothing else.

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type EventStatus = 'resolved' | 'blocked' | 'investigating';
export type TimeRange = '1h' | '24h' | '7d';

export type AttackType =
  | 'Brute force'
  | 'Port scan'
  | 'SQL injection'
  | 'DDoS'
  | 'Credential stuffing'
  | 'Malware C2'
  | 'Phishing'
  | 'Privilege abuse'
  | 'Login anomaly'
  | 'Data exfiltration';

export interface Place {
  city: string;
  country: string; // ISO 3166-1 alpha-2
  lat: number;
  lon: number;
}

/** Autonomous system the source IP belongs to. */
export interface Asn {
  num: number;
  org: string;
}

/** MITRE ATT&CK technique. */
export interface Technique {
  id: string; // e.g. T1110.001
  name: string;
}

export type Detector = 'WAF' | 'EDR' | 'IdP' | 'NDR' | 'Firewall' | 'Email gateway' | 'DLP' | 'DDoS shield' | 'UEBA';

export interface Region {
  id: string;
  label: string;
  /** Short site code used in hostnames, e.g. jkt. */
  code: string;
  site: Place;
}

export interface Filters {
  regionId: string;
  environment: 'Production' | 'Staging' | 'Development';
  range: TimeRange;
}

export interface Attack {
  id: string;
  type: AttackType;
  source: Place;
  target: Place;
  sourceIp: string; // masked
  asn: Asn;
  technique: Technique;
  /** Targeted service, e.g. "SSH :22". */
  service: string;
  /** Requests or attempts per minute. */
  ratePerMin: number;
  startedAt: number; // epoch ms
  attempts: number;
  expectedAttempts: number;
  severity: Severity;
}

export interface SecurityEvent {
  id: string;
  at: number;
  type: AttackType;
  /** Specific description, e.g. "SSH password spray". */
  title: string;
  technique: Technique;
  detector: Detector;
  /** Detection rule that fired, e.g. "CRS 942100". */
  rule: string;
  host: string;
  sourceIp: string;
  asn: Asn;
  origin: Place;
  status: EventStatus;
  severity: Severity;
}

export type AlertKind = 'brute-force' | 'malware' | 'exfiltration' | 'privilege';

export interface Alert {
  id: string;
  kind: AlertKind;
  title: string;
  /** Case number in the incident queue, e.g. INC-1042. */
  incident: string;
  technique: Technique;
  /** Rich summary: plain strings and emphasised tokens. */
  summary: Array<string | { strong: string }>;
  at: number;
  severity: Severity;
  /** IPs an operator can block from the card, if any. */
  blockableIps?: string[];
  state: 'open' | 'blocked' | 'dismissed';
}

export type KpiId = 'bypassed' | 'incidents' | 'detected' | 'failedLogins';

export interface Kpi {
  id: KpiId;
  label: string;
  value: number;
  /** Percentage change vs the previous period. */
  deltaPct: number;
  /** True when a falling number is good news (e.g. incidents). */
  lowerIsBetter: boolean;
}

export interface TrafficPoint {
  t: number;
  inbound: number; // Gbps
  outbound: number; // Gbps
}

export interface StorageStats {
  usedTB: number;
  totalTB: number;
  compressionGainPct: number;
  breakdown: Array<{ source: string; tb: number }>;
}

export interface Hotspot {
  place: Place;
  count: number;
  severity: Severity;
}

export interface DashboardSnapshot {
  kpis: Kpi[];
  traffic: TrafficPoint[];
  events: SecurityEvent[];
  alerts: Alert[];
  storage: StorageStats;
  hotspots: Hotspot[];
  attacks: Attack[];
}

/** Incremental updates pushed by a live source. */
export type LiveUpdate =
  | { type: 'event'; event: SecurityEvent }
  | { type: 'attack'; attack: Attack }
  | { type: 'attack-progress'; id: string; attempts: number }
  | { type: 'attack-end'; id: string }
  | { type: 'traffic'; point: TrafficPoint; replaceLast: boolean }
  | { type: 'kpi'; id: KpiId; delta: number }
  | { type: 'alert'; alert: Alert }
  | { type: 'storage'; storage: StorageStats }
  | { type: 'hotspot'; place: Place };

export type AlertAction = { alertId: string; action: 'block' | 'dismiss' };

/**
 * The only contract between UI and data. MockDataSource implements it with
 * simulated data; a production source would wrap a REST snapshot endpoint and
 * a WebSocket/SSE stream with the same signatures.
 */
export interface DashboardSource {
  snapshot(filters: Filters): Promise<DashboardSnapshot>;
  subscribe(filters: Filters, onUpdate: (u: LiveUpdate) => void): () => void;
  act(action: AlertAction): Promise<{ ok: boolean; message: string }>;
}
