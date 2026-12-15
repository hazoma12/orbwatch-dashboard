import type { Asn, Place, Region } from './types';

export const REGIONS: Region[] = [
  { id: 'aws-ap-jakarta', code: 'jkt', label: 'AWS-Asia-Jakarta', site: { city: 'Jakarta', country: 'ID', lat: -6.2, lon: 106.85 } },
  { id: 'aws-us-virginia', code: 'iad', label: 'AWS-US-Virginia', site: { city: 'Ashburn', country: 'US', lat: 39.04, lon: -77.49 } },
  { id: 'aws-eu-frankfurt', code: 'fra', label: 'AWS-EU-Frankfurt', site: { city: 'Frankfurt', country: 'DE', lat: 50.11, lon: 8.68 } },
  { id: 'azure-me-uae', code: 'dxb', label: 'Azure-ME-UAE', site: { city: 'Dubai', country: 'AE', lat: 25.2, lon: 55.27 } },
  { id: 'onprem-cairo', code: 'cai', label: 'On-prem-Cairo-DC', site: { city: 'Cairo', country: 'EG', lat: 30.04, lon: 31.24 } },
];

/** Cities that show up as attack origins. */
export const ORIGINS: Place[] = [
  { city: 'São Paulo', country: 'BR', lat: -23.55, lon: -46.63 },
  { city: 'Moscow', country: 'RU', lat: 55.75, lon: 37.62 },
  { city: 'Beijing', country: 'CN', lat: 39.9, lon: 116.4 },
  { city: 'Lagos', country: 'NG', lat: 6.52, lon: 3.38 },
  { city: 'Bucharest', country: 'RO', lat: 44.43, lon: 26.1 },
  { city: 'Tehran', country: 'IR', lat: 35.69, lon: 51.39 },
  { city: 'Pyongyang', country: 'KP', lat: 39.04, lon: 125.76 },
  { city: 'Kyiv', country: 'UA', lat: 50.45, lon: 30.52 },
  { city: 'Hanoi', country: 'VN', lat: 21.03, lon: 105.85 },
  { city: 'Mumbai', country: 'IN', lat: 19.08, lon: 72.88 },
  { city: 'Amsterdam', country: 'NL', lat: 52.37, lon: 4.9 },
  { city: 'Dallas', country: 'US', lat: 32.78, lon: -96.8 },
  { city: 'Seoul', country: 'KR', lat: 37.57, lon: 126.98 },
  { city: 'Istanbul', country: 'TR', lat: 41.01, lon: 28.98 },
  { city: 'Buenos Aires', country: 'AR', lat: -34.6, lon: -58.38 },
  { city: 'Mexico City', country: 'MX', lat: 19.43, lon: -99.13 },
  { city: 'Johannesburg', country: 'ZA', lat: -26.2, lon: 28.05 },
  { city: 'Singapore', country: 'SG', lat: 1.35, lon: 103.82 },
  { city: 'Sydney', country: 'AU', lat: -33.87, lon: 151.21 },
  { city: 'Toronto', country: 'CA', lat: 43.65, lon: -79.38 },
];

export const placeLabel = (p: Place) => `${p.city}, ${p.country}`;

/** Typical networks seen for each origin city (mock attribution). */
export const ORIGIN_ASNS: Record<string, Asn[]> = {
  'São Paulo': [{ num: 28573, org: 'Claro NXT' }, { num: 16509, org: 'Amazon' }],
  Moscow: [{ num: 49505, org: 'Selectel' }, { num: 8359, org: 'MTS' }],
  Beijing: [{ num: 4134, org: 'Chinanet' }, { num: 45090, org: 'Tencent Cloud' }],
  Lagos: [{ num: 37148, org: 'Globacom' }],
  Bucharest: [{ num: 9009, org: 'M247' }],
  Tehran: [{ num: 58224, org: 'TCI' }],
  Pyongyang: [{ num: 131279, org: 'Star JV' }],
  Kyiv: [{ num: 15895, org: 'Kyivstar' }],
  Hanoi: [{ num: 45899, org: 'VNPT' }],
  Mumbai: [{ num: 9829, org: 'BSNL' }, { num: 14061, org: 'DigitalOcean' }],
  Amsterdam: [{ num: 60781, org: 'LeaseWeb' }, { num: 208091, org: 'XHOST' }],
  Dallas: [{ num: 14061, org: 'DigitalOcean' }, { num: 20473, org: 'Vultr' }],
  Seoul: [{ num: 4766, org: 'Korea Telecom' }],
  Istanbul: [{ num: 9121, org: 'Turk Telekom' }],
  'Buenos Aires': [{ num: 7303, org: 'Telecom Argentina' }],
  'Mexico City': [{ num: 8151, org: 'Uninet' }],
  Johannesburg: [{ num: 37611, org: 'Afrihost' }],
  Singapore: [{ num: 16509, org: 'Amazon' }, { num: 63949, org: 'Akamai (Linode)' }],
  Sydney: [{ num: 1221, org: 'Telstra' }],
  Toronto: [{ num: 577, org: 'Bell Canada' }, { num: 16276, org: 'OVH' }],
};
