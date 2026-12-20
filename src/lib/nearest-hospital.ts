/** Nearest-hospital rules, browser-safe. Hospitals come from OpenStreetMap; distance is straight-line, so it is a guide
 * and the map link gives the real route. Nothing here stores the caregiver's location. */
export type Point = { lat: number; lng: number };
export type Hospital = { name: string; phone: string; address: string; lat: number; lng: number; distanceKm: number; mapsLink: string };

export const validPoint = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

export function distanceKm(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Google Maps directions from wherever the caregiver is to the hospital; needs no key. */
export const directionsLink = (p: Point) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
/** First dialable number from a listing that may hold several. */
export function dialable(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const first = raw.split(/[;,/]/)[0]?.trim() ?? '', digits = first.replace(/[^\d+]/g, '');
  return digits.replace(/\D/g, '').length >= 6 ? digits : '';
}
export const distanceLabel = (km: number) => (km < 1 ? `${Math.max(50, Math.round(km * 100) * 10)} m away` : `${km.toFixed(km < 10 ? 1 : 0)} km away`);

/** Places that are listed as hospitals but cannot take a sick newborn. */
const NOT_GENERAL = /\b(eye|dental|dentist|skin|cosmetic|hair|ayur|homeo|unani|veterinary|animal|fertility|ivf|piles|ortho|psychiatr|de-?addiction|physio)/i;

/** The search to send to OpenStreetMap (Overpass). */
export const hospitalQuery = (p: Point, metres: number) => `[out:json][timeout:8];nwr["amenity"="hospital"]["name"](around:${Math.round(metres)},${p.lat.toFixed(4)},${p.lng.toFixed(4)});out center tags 60;`;

/** Reads an OpenStreetMap reply into hospitals, nearest first. Those that say they have no emergency department, or
 * are clearly a speciality clinic, are left out. */
export function nearestHospitals(reply: unknown, from: Point, max = 3): Hospital[] {
  const elements = reply && typeof reply === 'object' && Array.isArray((reply as Record<string, unknown>)['elements']) ? ((reply as Record<string, unknown>)['elements'] as unknown[]) : [];
  const out: Hospital[] = [], seen = new Set<string>();
  for (const raw of elements) {
    if (!raw || typeof raw !== 'object') continue;
    const e = raw as Record<string, unknown>, tags = (e['tags'] && typeof e['tags'] === 'object' ? e['tags'] : {}) as Record<string, unknown>, center = (e['center'] && typeof e['center'] === 'object' ? e['center'] : e) as Record<string, unknown>;
    const at = { lat: Number(center['lat']), lng: Number(center['lon']) }, name = typeof tags['name:en'] === 'string' && tags['name:en'] ? tags['name:en'] : tags['name'];
    if (typeof name !== 'string' || !name.trim() || !validPoint(at) || tags['emergency'] === 'no') continue;
    if (tags['emergency'] !== 'yes' && NOT_GENERAL.test(name)) continue;
    const key = name.trim().toLowerCase(); if (seen.has(key)) continue; seen.add(key);
    const text = (k: string) => (typeof tags[k] === 'string' ? (tags[k] as string).trim() : '');
    const address = text('addr:full') || [text('addr:housenumber'), text('addr:street'), text('addr:suburb') || text('addr:neighbourhood'), text('addr:city') || text('addr:district'), text('addr:postcode')].filter(Boolean).join(', ');
    out.push({ name: name.trim().slice(0, 120), phone: dialable(tags['emergency:phone']) || dialable(tags['phone']) || dialable(tags['contact:phone']) || dialable(tags['contact:mobile']), address: address.slice(0, 200), lat: at.lat, lng: at.lng, distanceKm: Math.round(distanceKm(from, at) * 100) / 100, mapsLink: directionsLink(at) });
  }
  return out.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, max);
}

/** Reads a place-search reply (Photon) into hospitals, nearest first. Only places within 40 km count, because this
 * search ranks by name as well as distance. */
export function placeSearchHospitals(reply: unknown, from: Point, max = 3): Hospital[] {
  const features = reply && typeof reply === 'object' && Array.isArray((reply as Record<string, unknown>)['features']) ? ((reply as Record<string, unknown>)['features'] as unknown[]) : [];
  const elements = features.map((raw) => {
    const f = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, p = (f['properties'] && typeof f['properties'] === 'object' ? f['properties'] : {}) as Record<string, unknown>;
    const c = ((f['geometry'] as Record<string, unknown> | undefined)?.['coordinates'] ?? []) as unknown[];
    if (p['osm_value'] !== 'hospital' || /^hospital$/i.test(String(p['name'] ?? '').trim())) return null;
    return { lat: c[1], lon: c[0], tags: { name: p['name'], 'addr:street': p['street'], 'addr:suburb': p['locality'] ?? p['district'], 'addr:city': p['city'], 'addr:postcode': p['postcode'] } };
  });
  return nearestHospitals({ elements }, from, 60).filter((h) => h.distanceKm <= 40).slice(0, max);
}
