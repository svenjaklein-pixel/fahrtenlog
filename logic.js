// Reine Rechenlogik ohne Oberfläche (getestet in tests/logic.test.mjs)
export const RATE = 0.30;
export const round1 = n => Math.round((n + Number.EPSILON) * 10) / 10;
export const cents = n => Math.round((n + 1e-9) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
export const dayStr = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const monthStr = ms => dayStr(ms).slice(0, 7);
export const localInput = ms => { const d = new Date(ms); return `${dayStr(ms)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayNo = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export const daysBetween = (a, b) => dayNo(b) - dayNo(a);
export const shiftMonth = (m, n) => { let [y, k] = m.split('-').map(Number); const t = y * 12 + k - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };

export function meters(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Verarbeitet eine Position. Lücken (App war zu, Handy gesperrt) werden gemerkt
// und beim Beenden über die Straßenroute aufgefüllt.
export function addFix(a, p) {
  if (!p || p.acc > 100) return a;
  if (!a.first) { a.first = a.last = p; a.seen = p.t; return a; }
  if (p.t <= a.seen) return a;
  const d = meters(a.last, p), silent = (p.t - a.seen) / 1000;
  if (silent > 90 && d > 400) { a.gaps.push([a.last, p]); a.last = p; a.seen = p.t; return a; }
  const secs = (p.t - a.last.t) / 1000;
  if (d / Math.max(secs, 1) > 75) return a; // GPS-Sprung
  a.seen = p.t;
  if (d > Math.max(12, p.acc * 0.6)) { a.m += d; a.last = p; }
  return a;
}

export function tripAmount(trip, v) { return v?.owner === 'privat' ? cents(trip.km * (v.rate ?? RATE)) : 0; }

export function readingsOf(state, vid) { return state.readings.filter(r => r.vid === vid).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.km - b.km); }

// Abschnitte zwischen zwei Kilometerständen: gesamt, geschäftlich, privat, Rest = nicht getrackt
export function periods(state, vid) {
  const rs = readingsOf(state, vid), out = [];
  for (let i = 1; i < rs.length; i++) {
    const from = rs[i - 1], to = rs[i];
    if (from.date === to.date) continue;
    const ts = state.trips.filter(t => t.vid === vid && dayStr(t.start) >= from.date && dayStr(t.start) < to.date);
    const sum = k => round1(ts.filter(t => t.type === k).reduce((s, t) => s + t.km, 0));
    const total = to.km - from.km, biz = sum('g'), long = sum('l');
    out.push({ from: from.date, to: to.date, total, biz, long, rest: Math.max(0, round1(total - biz - long)), over: biz + long > total + 5 });
  }
  return out;
}

export function lease(state, v) {
  const rs = readingsOf(state, v.id); if (rs.length < 2) return null;
  const a = rs[0], b = rs.at(-1), days = daysBetween(a.date, b.date); if (days < 1) return null;
  const driven = b.km - a.km, perDay = driven / days;
  const r = { days, driven, perMonth: perDay * 365 / 12, perYear: perDay * 365, since: a.date, until: b.date };
  if (v.kmYear && v.leaseStart && v.leaseStartKm != null) {
    const startKm = v.leaseStartKm, used = b.km - startKm, d = Math.max(0, daysBetween(v.leaseStart, b.date));
    r.used = used; r.allowed = v.kmYear * d / 365; r.diff = used - r.allowed;
    if (v.leaseEnd) {
      const all = daysBetween(v.leaseStart, v.leaseEnd) + 1, left = Math.max(0, all - d);
      r.total = v.kmYear * Math.round(all / 365 * 12) / 12; r.forecast = used + perDay * left; r.end = r.forecast - r.total;
    }
  }
  return r;
}

export function csv(trips, vehicles) {
  const q = s => { s = String(s ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const de = n => n.toFixed(2).replace('.', ',');
  const rows = [['Datum', 'Start', 'Ende', 'Art', 'Von', 'Nach', 'Zweck', 'km', 'Betrag EUR', 'Fahrzeug']];
  for (const t of trips) {
    const v = vehicles.find(x => x.id === t.vid);
    rows.push([dayStr(t.start).split('-').reverse().join('.'), localInput(t.start).slice(11), localInput(t.end).slice(11), t.type === 'g' ? 'geschäftlich' : 'privat',
      t.from, t.to, t.purpose, t.km.toFixed(1).replace('.', ','), t.type === 'g' ? de(tripAmount(t, v)) : '', v?.name]);
  }
  return '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
}

export function stats(trips) {
  const sum = k => round1(trips.filter(t => t.type === k).reduce((s, t) => s + t.km, 0)), g = sum('g'), p = sum('l');
  return { g, p, km: round1(g + p), n: trips.length, min: Math.round(trips.reduce((s, t) => s + Math.max(0, t.end - t.start), 0) / 6e4) };
}
