import { ORIGIN_ASNS, ORIGINS, REGIONS } from './places';
import type {
  Alert,
  AlertAction,
  Asn,
  Attack,
  AttackType,
  DashboardSnapshot,
  DashboardSource,
  Detector,
  EventStatus,
  Filters,
  Hotspot,
  Kpi,
  LiveUpdate,
  Place,
  Region,
  SecurityEvent,
  Severity,
  StorageStats,
  Technique,
  TimeRange,
  TrafficPoint,
} from './types';
import { between, hashString, intBetween, mulberry32, pick, uid, type Rng } from '../lib/util';

/* ------------------------------------------------------------------ catalogue */

interface Variant {
  title: string;
  detector: Detector;
  rule: string;
  /** Default disposition for this detector: a WAF blocks, UEBA opens a case. */
  status: EventStatus;
}

interface Playbook {
  type: AttackType;
  technique: Technique;
  services: string[];
  weight: number; // relative frequency
  severity: Severity[];
  variants: Variant[];
}

const PLAYBOOKS: Playbook[] = [
  {
    type: 'Brute force',
    technique: { id: 'T1110.001', name: 'Password Guessing' },
    services: ['SSH :22', 'RDP :3389', 'admin-portal :443', 'VPN :443'],
    weight: 18,
    severity: ['high', 'medium', 'medium'],
    variants: [
      { title: 'SSH password guessing', detector: 'Firewall', rule: 'FW-SSH-RATE', status: 'blocked' },
      { title: 'RDP brute force', detector: 'NDR', rule: 'NDR-2001219', status: 'blocked' },
      { title: 'Admin portal login flood', detector: 'WAF', rule: 'WAF-RL-LOGIN', status: 'blocked' },
    ],
  },
  {
    type: 'Credential stuffing',
    technique: { id: 'T1110.004', name: 'Credential Stuffing' },
    services: ['SSO :443', 'customer-login :443'],
    weight: 12,
    severity: ['high', 'medium'],
    variants: [
      { title: 'Credential stuffing on SSO', detector: 'IdP', rule: 'IDP-LEAKED-CRED', status: 'blocked' },
      { title: 'Bot login wave', detector: 'WAF', rule: 'WAF-BOT-SCORE', status: 'blocked' },
    ],
  },
  {
    type: 'Port scan',
    technique: { id: 'T1046', name: 'Network Service Discovery' },
    services: ['TCP 1-65535', 'TCP 22,80,443,3389'],
    weight: 20,
    severity: ['low', 'low', 'medium'],
    variants: [
      { title: 'SYN port sweep', detector: 'Firewall', rule: 'FW-SCAN-SYN', status: 'blocked' },
      { title: 'Masscan fingerprint', detector: 'NDR', rule: 'ET-SCAN-2024364', status: 'resolved' },
    ],
  },
  {
    type: 'SQL injection',
    technique: { id: 'T1190', name: 'Exploit Public-Facing Application' },
    services: ['api-gw :443', 'billing-api :443'],
    weight: 10,
    severity: ['high', 'critical', 'medium'],
    variants: [
      { title: 'SQLi in query string', detector: 'WAF', rule: 'CRS 942100', status: 'blocked' },
      { title: 'UNION-based SQLi', detector: 'WAF', rule: 'CRS 942190', status: 'blocked' },
      { title: 'Path traversal probe', detector: 'WAF', rule: 'CRS 930120', status: 'blocked' },
    ],
  },
  {
    type: 'DDoS',
    technique: { id: 'T1498.001', name: 'Direct Network Flood' },
    services: ['edge :443', 'dns :53'],
    weight: 4,
    severity: ['high', 'critical'],
    variants: [
      { title: 'UDP flood on edge', detector: 'DDoS shield', rule: 'DDOS-UDP-VOL', status: 'resolved' },
      { title: 'HTTP/2 rapid reset', detector: 'DDoS shield', rule: 'DDOS-H2-RST', status: 'resolved' },
    ],
  },
  {
    type: 'Malware C2',
    technique: { id: 'T1071.001', name: 'Web Protocols' },
    services: ['egress :443', 'egress :8080'],
    weight: 5,
    severity: ['critical', 'high'],
    variants: [
      { title: 'Cobalt Strike beacon', detector: 'EDR', rule: 'EDR-CS-BEACON', status: 'resolved' },
      { title: 'Known C2 domain lookup', detector: 'NDR', rule: 'TI-C2-DOMAIN', status: 'blocked' },
    ],
  },
  {
    type: 'Phishing',
    technique: { id: 'T1566.002', name: 'Spearphishing Link' },
    services: ['mail :25'],
    weight: 8,
    severity: ['medium', 'low'],
    variants: [
      { title: 'Credential phishing link', detector: 'Email gateway', rule: 'MAIL-URL-PHISH', status: 'resolved' },
      { title: 'Lookalike domain sender', detector: 'Email gateway', rule: 'MAIL-SPOOF-LD', status: 'blocked' },
    ],
  },
  {
    type: 'Login anomaly',
    technique: { id: 'T1078.004', name: 'Cloud Accounts' },
    services: ['SSO :443', 'cloud-console :443'],
    weight: 8,
    severity: ['medium', 'high'],
    variants: [
      { title: 'Impossible travel sign-in', detector: 'IdP', rule: 'IDP-IMPOSSIBLE-TRAVEL', status: 'investigating' },
      { title: 'MFA fatigue pattern', detector: 'IdP', rule: 'IDP-MFA-PUSH-SPAM', status: 'investigating' },
    ],
  },
  {
    type: 'Privilege abuse',
    technique: { id: 'T1078', name: 'Valid Accounts' },
    services: ['AD :389', 'k8s-api :6443'],
    weight: 3,
    severity: ['high', 'critical'],
    variants: [
      { title: 'Off-hours admin activity', detector: 'UEBA', rule: 'UEBA-ADMIN-OFFHOURS', status: 'investigating' },
      { title: 'New cluster-admin binding', detector: 'UEBA', rule: 'K8S-RBAC-ESCALATE', status: 'investigating' },
    ],
  },
  {
    type: 'Data exfiltration',
    technique: { id: 'T1048', name: 'Exfiltration Over Alternative Protocol' },
    services: ['egress :53', 'egress :443'],
    weight: 2,
    severity: ['critical'],
    variants: [
      { title: 'DNS tunnelling', detector: 'NDR', rule: 'NDR-DNS-TUNNEL', status: 'blocked' },
      { title: 'Bulk upload to new host', detector: 'DLP', rule: 'DLP-VOLUME-ANOM', status: 'investigating' },
    ],
  },
];

const BY_TYPE = new Map(PLAYBOOKS.map((p) => [p.type, p]));
const TOTAL_WEIGHT = PLAYBOOKS.reduce((s, p) => s + p.weight, 0);

function pickPlaybook(rng: Rng): Playbook {
  let r = rng() * TOTAL_WEIGHT;
  for (const p of PLAYBOOKS) if ((r -= p.weight) < 0) return p;
  return PLAYBOOKS[0];
}

const MALWARE = ['Trojan.GenericKD.71', 'Emotet.B', 'Qakbot.Loader', 'AgentTesla.Stealer', 'CobaltStrike.Beacon'];

const ENV_FACTOR: Record<Filters['environment'], number> = { Production: 1, Staging: 0.32, Development: 0.11 };
const ENV_PREFIX: Record<Filters['environment'], string> = { Production: 'prd', Staging: 'stg', Development: 'dev' };
const RANGE_FACTOR: Record<TimeRange, number> = { '1h': 1 / 24, '24h': 1, '7d': 7 };

/** Points and spacing of the traffic series for each range. */
export const TRAFFIC_WINDOW: Record<TimeRange, { points: number; stepMs: number }> = {
  '1h': { points: 60, stepMs: 60_000 },
  '24h': { points: 96, stepMs: 15 * 60_000 },
  '7d': { points: 84, stepMs: 2 * 3600_000 },
};

/* ------------------------------------------------------------------- helpers */

const maskIp = (rng: Rng) => `${intBetween(rng, 23, 223)}.${intBetween(rng, 1, 254)}.${intBetween(rng, 0, 255)}.x`;
const asnFor = (rng: Rng, place: Place): Asn => pick(rng, ORIGIN_ASNS[place.city] ?? [{ num: 0, org: 'Unknown' }]);

function hostsFor(region: Region, env: Filters['environment']) {
  const p = `${ENV_PREFIX[env]}-${region.code}`;
  return [`${p}-web-01`, `${p}-web-02`, `${p}-api-gw`, `${p}-db-03`, `${p}-k8s-node-14`, `vpn-${region.code}-edge`, `mail-${region.code}-relay`, 'WS-FIN-022', 'WS-HR-117', 'LT-ENG-341'];
}

/** A recently seen attacker, so events cluster into campaigns the way real feeds do. */
interface Actor {
  place: Place;
  ip: string;
  asn: Asn;
  playbook: Playbook;
}

function newActor(rng: Rng): Actor {
  const place = pick(rng, ORIGINS);
  return { place, ip: maskIp(rng), asn: asnFor(rng, place), playbook: pickPlaybook(rng) };
}

function makeEvent(rng: Rng, at: number, hosts: string[], actors: Actor[]): SecurityEvent {
  // 45% of the time, the same actor keeps going.
  let actor = actors.length && rng() < 0.45 ? pick(rng, actors) : newActor(rng);
  if (!actors.includes(actor)) {
    actors.unshift(actor);
    actors.length = Math.min(actors.length, 8);
  }
  if (rng() < 0.15) actor = { ...actor, playbook: pickPlaybook(rng) };
  const pb = actor.playbook;
  const v = pick(rng, pb.variants);
  const internal = pb.type === 'Malware C2' || pb.type === 'Data exfiltration' || pb.type === 'Privilege abuse';
  const host = internal ? pick(rng, hosts.slice(3)) : pick(rng, hosts.slice(0, 7));
  return {
    id: uid('evt'),
    at,
    type: pb.type,
    title: v.title,
    technique: pb.technique,
    detector: v.detector,
    rule: v.rule,
    host,
    sourceIp: actor.ip,
    asn: actor.asn,
    origin: actor.place,
    status: rng() < 0.88 ? v.status : pick(rng, ['blocked', 'resolved', 'investigating'] as EventStatus[]),
    severity: pick(rng, pb.severity),
  };
}

function makeAttack(rng: Rng, target: Place, now: number, forced?: { type?: AttackType; source?: Place; severity?: Severity; fresh?: boolean }): Attack {
  const pb = forced?.type ? BY_TYPE.get(forced.type)! : pickPlaybook(rng);
  let source = forced?.source ?? pick(rng, ORIGINS);
  for (let i = 0; !forced?.source && i < 6 && Math.abs(source.lon - target.lon) + Math.abs(source.lat - target.lat) < 40; i++) {
    source = pick(rng, ORIGINS);
  }
  const ratePerMin = Math.round(pb.type === 'DDoS' ? between(rng, 40_000, 220_000) : pb.type === 'Port scan' ? between(rng, 600, 4000) : between(rng, 60, 420));
  const expectedAttempts = pb.type === 'DDoS' ? intBetween(rng, 400_000, 2_000_000) : intBetween(rng, 120, 480);
  const startedAt = forced?.fresh ? now : now - intBetween(rng, 20, 240) * 1000;
  return {
    id: uid('atk'),
    type: pb.type,
    source,
    target,
    sourceIp: maskIp(rng),
    asn: asnFor(rng, source),
    technique: pb.technique,
    service: pick(rng, pb.services),
    ratePerMin,
    startedAt,
    attempts: forced?.fresh ? 0 : Math.floor(expectedAttempts * between(rng, 0.15, 0.5)),
    expectedAttempts,
    severity: forced?.severity ?? pick(rng, pb.severity),
  };
}

let incidentSeq = 1040;
const nextIncident = () => `INC-${++incidentSeq}`;

function bruteForceAlert(rng: Rng, at: number, hosts: string[]): Alert {
  const n = intBetween(rng, 2, 4);
  const ips = Array.from({ length: n }, () => maskIp(rng));
  const host = pick(rng, [hosts[5], hosts[2], `${hosts[0].split('-web')[0]}-admin-portal`]);
  return {
    id: uid('alr'),
    kind: 'brute-force',
    title: 'Brute force detected',
    incident: nextIncident(),
    technique: BY_TYPE.get('Brute force')!.technique,
    summary: [`${intBetween(rng, 120, 420)} failed logins on `, { strong: host }, ` from ${n} IPs in 5 min.`],
    at,
    severity: 'critical',
    blockableIps: ips,
    state: 'open',
  };
}

function malwareAlert(rng: Rng, at: number, hosts: string[]): Alert {
  return {
    id: uid('alr'),
    kind: 'malware',
    title: 'Malware quarantined',
    incident: nextIncident(),
    technique: { id: 'T1204.002', name: 'Malicious File' },
    summary: [{ strong: pick(rng, MALWARE) }, ' isolated on ', { strong: pick(rng, hosts.slice(7)) }, ' by EDR.'],
    at,
    severity: 'high',
    state: 'open',
  };
}

function otherAlert(rng: Rng, at: number, hosts: string[]): Alert {
  const r = rng();
  if (r < 0.35) return malwareAlert(rng, at, hosts);
  if (r < 0.65) {
    return {
      id: uid('alr'),
      kind: 'exfiltration',
      title: 'Unusual outbound transfer',
      incident: nextIncident(),
      technique: BY_TYPE.get('Data exfiltration')!.technique,
      summary: [{ strong: `${between(rng, 1.2, 9.8).toFixed(1)} GB` }, ' sent from ', { strong: pick(rng, [hosts[3], hosts[4]]) }, ' to a first-seen host.'],
      at,
      severity: 'critical',
      blockableIps: [maskIp(rng)],
      state: 'open',
    };
  }
  return {
    id: uid('alr'),
    kind: 'privilege',
    title: 'Privilege escalation',
    incident: nextIncident(),
    technique: { id: 'T1098', name: 'Account Manipulation' },
    summary: ['Service account ', { strong: pick(rng, ['svc-backup', 'svc-ci-runner', 'svc-reporting']) }, ' added to ', { strong: 'Domain Admins' }, '.'],
    at,
    severity: 'high',
    state: 'open',
  };
}

/** Smooth traffic: diurnal curve times a slow random walk, with rare bursts. */
function trafficModel(rng: Rng, env: number) {
  let walkIn = 1;
  let walkOut = 1;
  const diurnal = (t: number) => {
    const d = new Date(t);
    const h = d.getHours() + d.getMinutes() / 60;
    const weekday = d.getDay() === 0 || d.getDay() === 6 ? 0.78 : 1;
    return weekday * (0.62 + 0.38 * Math.max(0, Math.sin(((h - 6) / 24) * Math.PI * 2)) + 0.12 * Math.sin(((h - 13) / 12) * Math.PI * 2));
  };
  return (t: number, damp = 1): TrafficPoint => {
    walkIn = Math.min(1.35, Math.max(0.7, walkIn + (rng() - 0.5) * 0.09 * damp));
    walkOut = Math.min(1.35, Math.max(0.7, walkOut + (rng() - 0.5) * 0.07 * damp));
    const burst = rng() < 0.03 * damp ? between(rng, 1.15, 1.35) : 1;
    const base = diurnal(t);
    return { t, inbound: 4.8 * env * base * walkIn * burst, outbound: 1.45 * env * base * walkOut * (0.97 + rng() * 0.06) };
  };
}

function baseline(filters: Filters) {
  const seed = hashString(`${filters.regionId}|${filters.environment}|${filters.range}`);
  const rng = mulberry32(seed);
  const env = ENV_FACTOR[filters.environment];
  const range = RANGE_FACTOR[filters.range];
  const region = REGIONS.find((r) => r.id === filters.regionId) ?? REGIONS[0];
  const hosts = hostsFor(region, filters.environment);
  const usedTB = Number(between(rng, 1.7, 2.35).toFixed(2));
  const parts = [
    ['Firewall & WAF', 0.34],
    ['Endpoint (EDR)', 0.27],
    ['Identity & SSO', 0.18],
    ['DNS & proxy', 0.13],
    ['Cloud audit', 0.08],
  ] as const;
  const storage: StorageStats = {
    totalTB: 3,
    usedTB,
    compressionGainPct: intBetween(rng, 6, 14),
    breakdown: parts.map(([source, share]) => ({ source, tb: Number((usedTB * share).toFixed(2)) })),
  };
  return { rng, env, range, region, hosts, storage };
}

const filterKey = (f: Filters) => `${f.regionId}|${f.environment}|${f.range}`;

/* -------------------------------------------------------------------- source */

export class MockDataSource implements DashboardSource {
  /** Attacks and actors handed out in the last snapshot, so the live stream carries on from them. */
  private seeded = new Map<string, { attacks: Attack[]; actors: Actor[] }>();

  async snapshot(filters: Filters): Promise<DashboardSnapshot> {
    const { rng, env, range, region, hosts, storage } = baseline(filters);
    const now = Date.now();
    await new Promise((r) => setTimeout(r, 250)); // feel like a network call

    const detected = Math.round(13102 * env * range * between(rng, 0.85, 1.15));
    const kpis: Kpi[] = [
      { id: 'bypassed', label: 'Threats bypassed', value: Math.round(detected * between(rng, 0.016, 0.022)), deltaPct: intBetween(rng, -25, 30), lowerIsBetter: true },
      { id: 'incidents', label: 'Open incidents', value: Math.max(1, Math.round(12 * env * between(rng, 0.7, 1.3))), deltaPct: intBetween(rng, -30, 15), lowerIsBetter: true },
      { id: 'detected', label: 'Attacks detected', value: detected, deltaPct: intBetween(rng, -5, 18), lowerIsBetter: false },
      { id: 'failedLogins', label: 'Failed logins', value: Math.round(3416 * env * range * between(rng, 0.85, 1.15)), deltaPct: intBetween(rng, 5, 30), lowerIsBetter: true },
    ];

    const { points, stepMs } = TRAFFIC_WINDOW[filters.range];
    const model = trafficModel(rng, env);
    const traffic = Array.from({ length: points }, (_, i) => model(now - (points - 1 - i) * stepMs));

    const actors: Actor[] = [];
    const spanMs = Math.min(points * stepMs, 2 * 3600_000);
    const events = Array.from({ length: 40 }, () => Math.floor(rng() * spanMs))
      .sort((a, b) => b - a)
      .map((ago) => makeEvent(rng, now - ago, hosts, actors))
      .sort((a, b) => b.at - a.at);

    const alerts: Alert[] = [bruteForceAlert(rng, now - 2 * 60_000, hosts), malwareAlert(rng, now - 11 * 60_000, hosts)];

    const hotspots: Hotspot[] = ORIGINS.slice()
      .sort(() => rng() - 0.5)
      .slice(0, 12)
      .map((place) => ({ place, count: Math.round(between(rng, 20, 900) * env * Math.max(range, 0.2)), severity: pick(rng, pickPlaybook(rng).severity) }));

    const featured = makeAttack(rng, region.site, now, { type: 'Brute force', source: ORIGINS[0], severity: 'critical' });
    const attacks = [featured, makeAttack(rng, region.site, now), makeAttack(rng, region.site, now)];
    this.seeded.set(filterKey(filters), { attacks: attacks.map((a) => ({ ...a })), actors: actors.slice() });

    return { kpis, traffic, events, alerts, storage, hotspots, attacks };
  }

  subscribe(filters: Filters, onUpdate: (u: LiveUpdate) => void): () => void {
    const rng = mulberry32(hashString(`${filters.regionId}${Date.now()}`));
    const { env, region, hosts, storage: base } = baseline(filters);
    const seed = this.seeded.get(filterKey(filters));
    const timers: number[] = [];
    let alive = true;
    const active = new Map<string, Attack>((seed?.attacks ?? []).map((a) => [a.id, { ...a }]));
    const actors = seed?.actors.slice() ?? [];
    const storage = { ...base };

    // Attack lifecycle: progress at each attack's own rate, then finish into an event.
    const tick = window.setInterval(() => {
      for (const a of active.values()) {
        a.attempts += Math.max(1, Math.round((a.ratePerMin / 60) * between(rng, 0.6, 1.4)));
        if (a.attempts >= a.expectedAttempts) {
          active.delete(a.id);
          onUpdate({ type: 'attack-end', id: a.id });
          const pb = BY_TYPE.get(a.type)!;
          const v = pick(rng, pb.variants);
          onUpdate({
            type: 'event',
            event: { id: uid('evt'), at: Date.now(), type: a.type, title: `${v.title} (ended)`, technique: a.technique, detector: v.detector, rule: v.rule, host: pick(rng, hosts.slice(0, 7)), sourceIp: a.sourceIp, asn: a.asn, origin: a.source, status: v.status === 'investigating' ? 'investigating' : 'blocked', severity: a.severity },
          });
        } else {
          onUpdate({ type: 'attack-progress', id: a.id, attempts: a.attempts });
        }
      }
    }, 1000);
    timers.push(tick);

    const loop = (minMs: number, maxMs: number, fn: () => void) => {
      const run = () => {
        if (!alive) return;
        fn();
        timers.push(window.setTimeout(run, between(rng, minMs, maxMs)));
      };
      timers.push(window.setTimeout(run, between(rng, minMs, maxMs)));
    };

    // Event arrivals: exponential gaps (a Poisson process), faster in production.
    const meanGap = 2600 / Math.sqrt(env);
    const scheduleEvent = () => {
      if (!alive) return;
      const event = makeEvent(rng, Date.now(), hosts, actors);
      onUpdate({ type: 'event', event });
      onUpdate({ type: 'hotspot', place: event.origin });
      onUpdate({ type: 'kpi', id: 'detected', delta: 1 });
      if (event.type === 'Brute force' || event.type === 'Credential stuffing' || event.type === 'Login anomaly') {
        onUpdate({ type: 'kpi', id: 'failedLogins', delta: intBetween(rng, 4, 60) });
      }
      if (event.status === 'investigating' && rng() < 0.5) onUpdate({ type: 'kpi', id: 'incidents', delta: 1 });
      if (event.status === 'resolved' && rng() < 0.15) onUpdate({ type: 'kpi', id: 'incidents', delta: -1 });
      if (rng() < 0.04) onUpdate({ type: 'kpi', id: 'bypassed', delta: 1 });
      timers.push(window.setTimeout(scheduleEvent, Math.min(9000, Math.max(400, -Math.log(1 - rng()) * meanGap))));
    };
    timers.push(window.setTimeout(scheduleEvent, 1200));

    loop(6000, 12000, () => {
      if (active.size >= 4) return;
      const attack = makeAttack(rng, region.site, Date.now(), { fresh: true });
      active.set(attack.id, attack);
      onUpdate({ type: 'attack', attack });
    });

    // Traffic: the newest bucket keeps filling in; a new bucket opens every few ticks.
    const model = trafficModel(rng, env);
    let trafficTick = 0;
    loop(2000, 2000, () => {
      trafficTick++;
      const append = trafficTick % 6 === 0;
      onUpdate({ type: 'traffic', replaceLast: !append, point: model(Date.now(), append ? 1 : 0.25) });
    });

    loop(25_000, 45_000, () => {
      const alert = rng() < 0.4 ? bruteForceAlert(rng, Date.now(), hosts) : otherAlert(rng, Date.now(), hosts);
      onUpdate({ type: 'alert', alert });
      if (alert.severity === 'critical') onUpdate({ type: 'kpi', id: 'incidents', delta: 1 });
    });

    loop(6000, 6000, () => {
      storage.usedTB = Math.min(storage.totalTB * 0.97, storage.usedTB + 0.002 * env + 0.0005);
      const k = storage.usedTB / base.usedTB;
      onUpdate({ type: 'storage', storage: { ...storage, breakdown: base.breakdown.map((b) => ({ ...b, tb: Number((b.tb * k).toFixed(2)) })) } });
    });

    return () => {
      alive = false;
      timers.forEach((t) => {
        window.clearTimeout(t);
        window.clearInterval(t);
      });
    };
  }

  async act({ action }: AlertAction) {
    await new Promise((r) => setTimeout(r, 350));
    return action === 'block'
      ? { ok: true, message: 'Edge firewall rule pushed. The IPs are blocked for 24h.' }
      : { ok: true, message: 'Alert closed as benign.' };
  }
}
