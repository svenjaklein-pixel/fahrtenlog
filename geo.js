// Ortung, Adressen und Straßenrouten
import { meters } from './logic.js';
const conv = p => ({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() });
let id = null;
export function watch(on, fail) { unwatch(); if (navigator.geolocation) id = navigator.geolocation.watchPosition(p => on(conv(p)), fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }); }
export function unwatch() { if (id !== null) navigator.geolocation.clearWatch(id); id = null; }
export const here = () => new Promise(r => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => r(conv(p)), () => r(null), { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }) : r(null));

async function json(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); }
}
export async function route(a, b) {
  const q = `${a.lon.toFixed(5)},${a.lat.toFixed(5)};${b.lon.toFixed(5)},${b.lat.toFixed(5)}?overview=false`;
  for (const base of ['https://routing.openstreetmap.de/routed-car/route/v1/driving/', 'https://router.project-osrm.org/route/v1/driving/']) {
    try { const j = await json(base + q); if (j.routes?.[0]) return { m: j.routes[0].distance, ok: true }; } catch { /* nächster Dienst */ }
  }
  return { m: meters(a, b) * 1.3, ok: false };
}
// Nominatim erlaubt höchstens eine Anfrage pro Sekunde
let next = 0;
async function nominatim(path) {
  const now = Date.now(), at = Math.max(now, next); next = at + 1100;
  if (at > now) await new Promise(r => setTimeout(r, at - now));
  return json('https://nominatim.openstreetmap.org/' + path);
}
export async function address(p) {
  try {
    const { address: a } = await nominatim(`reverse?format=jsonv2&zoom=18&accept-language=de&lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}`);
    const street = [a.road || a.pedestrian || a.hamlet, a.house_number].filter(Boolean).join(' ');
    const city = [a.postcode, a.city || a.town || a.village || a.municipality].filter(Boolean).join(' ');
    return [street, city].filter(Boolean).join(', ');
  } catch { return ''; }
}
export async function find(text) {
  const r = await nominatim(`search?format=jsonv2&limit=1&accept-language=de&q=${encodeURIComponent(text)}`);
  return r[0] ? { lat: +r[0].lat, lon: +r[0].lon } : null;
}
