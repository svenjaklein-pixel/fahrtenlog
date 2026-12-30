import * as L from './logic.js';
import * as geo from './geo.js';
import * as pdf from './pdf.js';

const $ = (s, r = document) => r.querySelector(s), KEY = 'fahrtenlog';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const km = (n, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = n => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const dd = s => s.split('-').reverse().join('.');
const mName = m => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const num = s => { s = String(s).trim().replace(/\s/g, ''); if (s === '') return null; s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : null; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const TYPE = { g: 'Geschäftlich', l: 'Privat' };
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const blank = () => ({ version: 1, vehicles: [], current: null, trips: [], readings: [], active: null, me: { name: '', firm: '', addr: '' }, awake: true, lastBackup: null });

let S; try { S = { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { S = blank(); }
let tab = 'fahren', month = L.monthStr(Date.now()), lock = null, geoErr = '', busy = false, range = 'monat', statM = month;
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Speichern fehlgeschlagen. Bitte unter „Mehr“ ein Backup sichern.'); } }
const car = (id = S.current) => S.vehicles.find(v => v.id === id);
let tt; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4000); }

/* ---------- Tracking ---------- */
function start(type) {
  if (S.active) return;
  S.active = { type, vid: S.current, start: Date.now(), m: 0, gaps: [], first: null, last: null, seen: 0, end: null };
  geoErr = ''; save(); track(); render();
}
function track() {
  if (!S.active || S.active.end) return;
  geo.watch(p => { geoErr = ''; if (!S.active || S.active.end) return; const had = S.active.first; L.addFix(S.active, p); save(); if (had) tick(); else if (tab === 'fahren') render(); },
    e => { geoErr = e.code === 1 ? 'Kein Zugriff auf den Standort. Erlaube ihn in den iPhone-Einstellungen unter Datenschutz, Ortungsdienste, Safari-Websites. Kilometer kannst du am Ende auch selbst eintragen.' : 'Gerade kein GPS-Signal. Die App versucht es weiter.'; if (tab === 'fahren') render(); });
  awake();
}
async function awake() { try { if (S.awake && S.active && !document.hidden && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch { /* nicht kritisch */ } }
async function stop() {
  if (!S.active || busy) return;
  S.active.end ??= Date.now(); save(); busy = true; render();
  const a = S.active, p = Date.now() - a.end < 120000 ? await geo.here() : null;
  if (p) L.addFix(a, p);
  geo.unwatch(); lock?.release?.().catch(() => {}); lock = null;
  let m = a.m, src = a.first ? 'gps' : 'manuell';
  for (const [x, y] of a.gaps) { const r = await geo.route(x, y); m += r.m; src = r.ok && src !== 'geschätzt' ? 'route' : 'geschätzt'; }
  const from = a.first ? await geo.address(a.first) : '', to = a.first ? await geo.address(a.last) : '';
  const t = { id: uid(), type: a.type, vid: a.vid, start: a.start, end: a.end, from, to, purpose: '', km: L.round1(m / 1000), src, round: false };
  S.trips.push(t); S.active = null; busy = false; month = L.monthStr(t.start); save(); render(); editTrip(t, true);
}
function tick() {
  const a = S.active, o = $('#odo'); if (!a || !o) return;
  o.textContent = km(a.m / 1000, 1);
  const s = Math.floor(((a.end || Date.now()) - a.start) / 60000); $('#dur').textContent = s < 60 ? `${s} Min.` : `${Math.floor(s / 60)} Std. ${s % 60} Min.`;
}
setInterval(tick, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.active && !S.active.end) track(); });

/* ---------- Ansichten ---------- */
const head = t => `<div class="head"><h1>${t}</h1>${S.vehicles.length > 1 ? `<select data-ch="car" aria-label="Fahrzeug" ${S.active ? 'disabled' : ''}>${S.vehicles.map(v => `<option value="${v.id}" ${v.id === S.current ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>` : `<span class="soft">${esc(car()?.name)}</span>`}</div>`;
const install = () => standalone ? '' : `<div class="note"><p><strong>Erst auf den Home-Bildschirm legen.</strong> In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Danach die App nur noch dort öffnen, denn Safari und Home-Bildschirm speichern getrennt.</p></div>`;
const V = {
  fahren() {
    const a = S.active;
    if (a) return `${head('Unterwegs')}<div class="sign live ${a.type}"><b>${TYPE[a.type]}</b><div class="odo"><span id="odo"></span><small>km</small></div><span id="dur"></span></div>
      ${busy ? '<p role="status">Strecke und Adressen werden berechnet, einen Moment.</p>' : geoErr ? `<div class="note warn"><p>${geoErr}</p></div>` : a.first ? '<div class="note"><p><strong>Start gespeichert.</strong> Lass die App offen, dann läuft das GPS durch. Navi und Musik bedienst du über CarPlay. Sperrst du das Handy oder öffnest eine andere App, wird die Lücke am Ende mit der schnellsten Straßenroute gefüllt.</p></div>' : '<div class="note warn"><p><strong>Startpunkt wird gesucht.</strong> Lass die App noch kurz offen, bis er gespeichert ist.</p></div>'}
      <button class="btn fill big" data-do="stop" ${busy ? 'disabled' : ''}>Fahrt beenden</button><button class="link red" data-do="discard" ${busy ? 'disabled' : ''}>Fahrt verwerfen</button>`;
    const now = L.monthStr(Date.now()), due = !S.readings.some(r => r.vid === S.current && r.date.startsWith(now));
    return `${head('Fahrt starten')}${install()}${totals()}
      ${due ? `<div class="note"><p><strong>Kilometerstand für ${mName(now)} fehlt.</strong></p><button class="btn" data-do="reading">Kilometerstand eintragen</button></div>` : ''}
      <button class="sign g" data-do="start" data-v="g"><b>Geschäftlich</b><span>Kommt in den Monatsbeleg</span></button>
      <button class="sign l" data-do="start" data-v="l"><b>Privat</b><span>Zählt nur für deine Kilometer</span></button>
      <p class="soft small">Die Art kannst du nach der Fahrt jederzeit ändern. Kurze Wege wie Einkaufen musst du nicht starten, der Tachostand am Monatsersten erfasst sie mit.</p>`;
  },
  fahrten() {
    const ts = S.trips.filter(t => t.vid === S.current && L.monthStr(t.start) === month).sort((a, b) => b.start - a.start);
    const sum = k => ts.filter(t => t.type === k).reduce((s, t) => s + t.km, 0), v = car(), money = L.cents(ts.filter(t => t.type === 'g').reduce((s, t) => s + L.tripAmount(t, v), 0));
    return `${head('Fahrten')}<div class="month"><button data-do="month" data-v="-1" aria-label="Voriger Monat">‹</button><h2 style="margin:0">${mName(month)}</h2><button data-do="month" data-v="1" aria-label="Nächster Monat">›</button></div>
      <div class="sum"><div><b>${km(sum('g'), 1)} km</b><i class="kg"></i>Geschäftlich</div><div><b>${km(sum('l'), 1)} km</b><i class="kl"></i>Privat</div>${v.owner === 'privat' ? `<div><b>${eur(money)}</b>Pauschale</div>` : ''}</div>
      ${ts.length ? `<ul class="cards">${ts.map(t => `<li class="card tc"><button class="open" data-do="edit" data-v="${t.id}"><span class="t"><b>${t.purpose ? esc(t.purpose) : t.type === 'g' ? '<span class="miss">Zweck fehlt</span>' : 'Privatfahrt'}</b><span class="soft small">${dd(L.dayStr(t.start)).slice(0, 6)}, ${L.localInput(t.start).slice(11)} Uhr<br>${esc(short(t.from))} – ${esc(short(t.to))}</span></span><span class="k">${km(t.km, 1)} km</span></button>${seg(t.type, `data-do="type" data-id="${t.id}"`)}</li>`).join('')}</ul>` : '<p class="soft">In diesem Monat gibt es noch keine Fahrten.</p>'}
      <button class="btn fill" data-do="export" ${ts.length ? '' : 'disabled'}>Monat exportieren</button><button class="btn" data-do="add">Fahrt nachtragen</button>`;
  },
  km() {
    const v = car(), rs = L.readingsOf(S, v.id), l = L.lease(S, v), ps = L.periods(S, v.id).reverse(), mine = S.trips.filter(t => t.vid === v.id);
    const ms = Array.from({ length: 6 }, (_, i) => L.shiftMonth(L.monthStr(Date.now()), i - 5)), bars = ms.map(m => ({ m, ...L.stats(mine.filter(t => L.monthStr(t.start) === m)) })), max = Math.max(1, ...bars.map(b => b.km));
    if (!ms.includes(statM)) statM = ms[5];
    const sel = range === 'monat' ? mine.filter(t => L.monthStr(t.start) === statM) : range === 'jahr' ? mine.filter(t => L.monthStr(t.start).startsWith(ms[5].slice(0, 4))) : mine;
    const x = L.stats(sel), name = range === 'monat' ? mName(statM) : range === 'jahr' ? `Jahr ${ms[5].slice(0, 4)}` : 'Alle Fahrten';
    const tile = (i, t, w) => `<div class="card tile"><span class="ic ${i}">${ICON[i]}</span><span class="soft small">${t}</span><b>${w}</b></div>`;
    return `${head('Übersicht')}${totals(true)}<button class="btn fill" data-do="reading">Kilometerstand eintragen</button>
      <div class="rng" role="group" aria-label="Zeitraum">${[['monat', 'Monat'], ['jahr', 'Jahr'], ['gesamt', 'Gesamt']].map(([k, t]) => `<button data-do="range" data-v="${k}" aria-pressed="${range === k}">${t}</button>`).join('')}</div>
      <section class="card"><span class="soft small">Getrackt, ${name}</span><p class="figure">${km(x.km, 1)} <small>km</small></p>
        <div class="chart">${bars.map(b => `<button data-do="bar" data-v="${b.m}" aria-pressed="${range === 'monat' && b.m === statM}" aria-label="${mName(b.m)}: ${km(b.km)} km, davon ${km(b.g)} geschäftlich und ${km(b.p)} privat"><span class="col"><em>${b.km ? km(b.km) : ''}</em>${b.p ? `<i class="kl" style="height:${b.p / max * 100}px"></i>` : ''}${b.g ? `<i class="kg" style="height:${b.g / max * 100}px"></i>` : ''}</span><span class="ml">${new Date(+b.m.slice(0, 4), +b.m.slice(5) - 1, 1).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}</span></button>`).join('')}</div>
        <p class="legend"><span><i class="key kg"></i>Geschäftlich</span><span><i class="key kl"></i>Privat</span></p></section>
      <div class="tiles">${tile('g', 'Geschäftlich', `${km(x.g, 1)} <small>km</small>`)}${tile('l', 'Privat', `${km(x.p, 1)} <small>km</small>`)}${tile('n', 'Fahrten', x.n)}${tile('t', 'Fahrzeit', `${Math.floor(x.min / 60)} <small>Std.</small> ${x.min % 60} <small>Min.</small>`)}</div>
      <h2>Deine echte Laufleistung</h2>${l ? `<dl><div><dt>Schnitt pro Monat</dt><dd>${km(l.perMonth)} km</dd></div><div><dt>Hochgerechnet aufs Jahr</dt><dd>${km(l.perYear)} km</dd></div><div><dt>Datenbasis</dt><dd>${l.days} Tage</dd></div></dl>${l.days < 60 ? '<p class="soft small">Ab etwa drei Monaten wird die Hochrechnung verlässlich.</p>' : ''}` : '<p class="soft">Sobald zwei Kilometerstände eingetragen sind, siehst du hier deinen Schnitt.</p>'}
      ${v.kmYear ? `<h2>Leasing</h2><dl><div><dt>Freikilometer</dt><dd>${km(v.kmYear / 12)} km im Monat</dd></div>${v.leaseStart && v.leaseEnd ? `<div><dt>Laufzeit</dt><dd>${dd(v.leaseStart)} bis ${dd(v.leaseEnd)}</dd></div>` : ''}${v.leaseRate ? `<div><dt>Rate netto</dt><dd>${eur(v.leaseRate)}</dd></div>` : ''}${l?.allowed !== undefined ? `<div><dt>Bis ${dd(l.until)} erlaubt</dt><dd>${km(l.allowed)} km</dd></div><div><dt>Tatsächlich gefahren</dt><dd>${km(l.used)} km</dd></div><div><dt>${l.diff > 0 ? 'Drüber' : 'Puffer'}</dt><dd class="${l.diff > 0 ? 'miss' : ''}">${km(Math.abs(l.diff))} km</dd></div>${l.end !== undefined ? `<div><dt>Prognose zum Vertragsende</dt><dd class="${l.end > 0 ? 'miss' : ''}">${km(Math.abs(l.end))} km ${l.end > 0 ? 'zu viel' : 'übrig'}</dd></div>` : ''}` : ''}</dl>${v.leaseStart && v.leaseStartKm == null ? `<div class="note"><p>Für die Prognose fehlt der Kilometerstand bei Übernahme.</p><button class="btn" data-do="car" data-v="${v.id}">Stand nachtragen</button></div>` : ''}` : '<button class="link" data-do="car" data-v="'+v.id+'">Leasingvertrag hinterlegen</button>'}
      ${ps.length ? `<h2>Wofür du fährst</h2><p class="legend"><span><i class="key kg"></i>Geschäftlich</span><span><i class="key kl"></i>Privat</span><span><i class="key kr"></i>Nicht getrackt</span></p>${ps.map(p => `<div class="per"><div class="top"><span>${dd(p.from)} bis ${dd(p.to)}</span><b>${km(p.total)} km</b></div><div class="bar" aria-hidden="true"><i class="kg" style="flex:${p.biz}"></i><i class="kl" style="flex:${p.long}"></i><i class="kr" style="flex:${p.rest}"></i></div><span class="soft small">${km(p.biz)} geschäftlich, ${km(p.long)} privat, ${km(p.rest)} nicht getrackt</span>${p.over ? '<p class="miss small">Getrackt ist mehr als der Tacho zeigt. Prüfe Fahrten und Kilometerstände.</p>' : ''}</div>`).join('')}` : ''}
      ${rs.length ? `<h2>Eingetragene Stände</h2><ul class="list">${rs.slice().reverse().map(r => `<li><button class="trip flat" data-do="reading" data-v="${r.id}"><i></i><span class="t">${dd(r.date)}</span><span class="k">${km(r.km)} km</span></button></li>`).join('')}</ul>` : ''}`;
  },
  mehr() {
    return `<div class="head"><h1>Mehr</h1></div><h2>Fahrzeuge</h2><ul class="list">${S.vehicles.map(v => `<li><button class="trip" data-do="car" data-v="${v.id}"><i></i><span class="t"><b>${esc(v.name)}</b><span class="soft small">${OWN[v.owner]}</span></span><span class="k"></span></button></li>`).join('')}</ul><button class="btn" data-do="car">Fahrzeug hinzufügen</button>
      <h2>Angaben für den Beleg</h2><form data-form="me"><label>Name<input name="name" autocomplete="name" value="${esc(S.me.name)}"></label><label>Firma<input name="firm" autocomplete="organization" value="${esc(S.me.firm)}"></label><label>Adresse<input name="addr" autocomplete="street-address" placeholder="Straße 1, 12345 Ort" value="${esc(S.me.addr)}"></label><button class="btn">Angaben speichern</button></form>
      <h2>Beim Einsteigen erinnern</h2><ol><li>Kurzbefehle öffnen, dann Automation, dann Plus.</li><li>CarPlay wählen, „Verbindet“ und „Sofort ausführen“.</li><li>Neuer leerer Kurzbefehl: „Mitteilung anzeigen“ mit dem Text „Fahrt starten?“.</li><li>Dasselbe mit „Trennt“ und „Fahrt beenden?“.</li></ol>
      <h2>Tracking</h2><label class="check"><input type="checkbox" data-ch="awake" ${S.awake ? 'checked' : ''}>Display während der Fahrt anlassen</label><p class="soft small">Genauer, weil das GPS durchläuft, solange die App offen ist.</p>
      <h2>Daten sichern</h2><p>Alle Fahrten liegen nur auf diesem Handy. ${S.lastBackup ? `Letztes Backup: ${dd(S.lastBackup)}.` : 'Es gibt noch kein Backup.'}</p><button class="btn" data-do="backup">Backup sichern</button><label class="btn" style="text-align:center;color:inherit;font-size:17px">Backup oder Fahrzeugdatei einspielen<input type="file" accept="application/json,.json" data-ch="restore" hidden></label>
      <p class="soft small">Für Adressen und Routen gehen die Koordinaten von Start, Ziel und Lücken an OpenStreetMap-Dienste. Karten- und Routendaten © OpenStreetMap-Mitwirkende. Kein finanzamtkonformes Fahrtenbuch.</p>`;
  },
};
const seg = (type, attr) => `<div class="seg" role="group" aria-label="Art der Fahrt"><button type="button" class="g" data-type="g" data-v="g" ${attr} aria-pressed="${type === 'g'}">Geschäftlich</button><button type="button" class="l" data-type="l" data-v="l" ${attr} aria-pressed="${type === 'l'}">Privat</button></div>`;
const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { g: svg('<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5h6v3M3 13h18"/>'), l: svg('<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>'), n: svg('<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>'), t: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') };
// Gesamtkilometer: letzter Tachostand plus alles, was seitdem getrackt wurde
function totals(detail) {
  const mine = S.trips.filter(t => t.vid === S.current), last = L.readingsOf(S, S.current).at(-1), all = L.stats(mine), since = last ? L.stats(mine.filter(t => L.dayStr(t.start) >= last.date)).km : 0;
  const sub = last ? (since ? `Tacho ${km(last.km)} km am ${dd(last.date)}, plus ${km(since)} km getrackt` : `Tachostand vom ${dd(last.date)}`) : 'Nur getrackte Fahrten, Tachostand fehlt noch';
  return `<section class="card total"><span class="soft small">Gesamtkilometer</span><p class="figure">${km(last ? last.km + since : all.km)} <small>km</small></p>${detail ? `<span class="soft small">${sub}</span>` : `<span class="soft small">Davon getrackt</span><p class="legend"><span><i class="key kg"></i>${km(all.g)} km geschäftlich</span><span><i class="key kl"></i>${km(all.p)} km privat</span></p>`}</section>`;
}
const short = s => { const p = (s || '?').split(','); return (p.at(-1).trim().replace(/^\d{5} /, '')) || '?'; };
const OWN = { privat: 'Privatauto, Kilometerpauschale', arbeitgeber: 'Firmenwagen vom Arbeitgeber', betrieb: 'Auto im eigenen Betrieb' };
function render() {
  $('#tabs').hidden = !S.vehicles.length; $('#tabs').style.display = S.vehicles.length ? '' : 'none';
  if (!S.vehicles.length) { $('#view').innerHTML = `<h1 style="margin-bottom:16px">Fahrtenlog</h1><p>Geschäftliche und private Fahrten per Knopfdruck, dazu einmal im Monat der Kilometerstand.</p>${install()}<button class="btn fill" data-do="car">Fahrzeug anlegen</button><label class="btn" style="text-align:center;color:inherit;font-size:17px">Backup oder Fahrzeugdatei einspielen<input type="file" accept="application/json,.json" data-ch="restore" hidden></label>`; return; }
  $('#view').innerHTML = V[tab](); tick();
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}

/* ---------- Formulare ---------- */
const sheet = $('#sheet');
function open(html, submit) { sheet.innerHTML = html; const f = $('form', sheet); if (f) f.onsubmit = e => { e.preventDefault(); submit(new FormData(f), f); }; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const close = () => sheet.open && sheet.close();
const cancel = '<button type="button" class="link" data-do="close">Schließen</button>';

function editTrip(t, fresh) {
  const isNew = !S.trips.includes(t), recent = [...new Set(S.trips.slice().reverse().filter(x => x.type === 'g' && x.purpose).map(x => x.purpose))].slice(0, 5);
  let type = t.type, round = t.round; const mins = (t.end - t.start) / 60000;
  const hint = fresh && t.km < 1 && mins > 10 ? 'Kaum Kilometer für diese Dauer. Warst du hin und zurück in einer Fahrt? Dann trag die Kilometer selbst ein oder berechne die Strecke aus den Adressen.' : t.src === 'geschätzt' && t.km ? 'Ohne Netz geschätzt. Tippe auf „Strecke berechnen“, sobald du wieder online bist.' : fresh && t.src === 'route' ? 'Die App war zwischendurch zu. Die Lücke wurde mit der schnellsten Straßenroute gefüllt, bitte kurz prüfen.' : '';
  open(`<h2>${isNew ? 'Fahrt nachtragen' : fresh ? 'Fahrt beendet' : 'Fahrt bearbeiten'}</h2>${hint ? `<div class="note" style="background:var(--ground)"><p>${hint}</p></div>` : ''}<form>
    ${fresh ? '<p><strong>War die Fahrt geschäftlich oder privat?</strong></p>' : ''}${seg(t.type, '')}
    <label>Zweck oder Kunde<input name="purpose" value="${esc(t.purpose)}" placeholder="z. B. Vor-Ort-Termin, Name des Kunden"></label>
    ${recent.length ? `<div class="chips">${recent.map(r => `<button type="button" data-chip="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}
    <label>Von<input name="from" value="${esc(t.from)}"></label><label>Nach<input name="to" value="${esc(t.to)}"></label>
    <button type="button" class="btn" id="calc">Strecke berechnen</button>
    <label>Kilometer<input class="kmin" name="km" inputmode="decimal" value="${t.km ? km(t.km, 1) : ''}"></label>
    <label class="check"><input type="checkbox" id="round" ${round ? 'checked' : ''}>Hin und zurück (Kilometer verdoppeln)</label>
    <label>Beginn<input type="datetime-local" name="start" required value="${L.localInput(t.start)}"></label><label>Ende<input type="datetime-local" name="end" required value="${L.localInput(t.end)}"></label>
    <button class="btn fill">Fahrt speichern</button>${isNew ? '' : '<button type="button" class="link red" id="del">Fahrt löschen</button> '}${cancel}</form>`, fd => {
    const k = num(fd.get('km')), a = +new Date(fd.get('start')), b = +new Date(fd.get('end'));
    if (k === null || k === 0) return toast('Bitte die Kilometer eintragen.');
    if (!(b >= a)) return toast('Das Ende liegt vor dem Beginn.');
    Object.assign(t, { type, purpose: fd.get('purpose').trim(), from: fd.get('from').trim(), to: fd.get('to').trim(), km: L.round1(k), start: a, end: b, round, src });
    if (isNew) S.trips.push(t); month = L.monthStr(a); save(); close(); render(); toast('Fahrt gespeichert');
  });
  let src = t.src; const f = $('form', sheet), paint = () => sheet.querySelectorAll('[data-type]').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === type)); paint();
  f.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.type) { type = b.dataset.type; paint(); } if (b?.dataset.chip) f.purpose.value = b.dataset.chip; });
  f.km.oninput = () => { src = 'manuell'; };
  $('#round').onchange = e => { round = e.target.checked; const k = num(f.km.value); if (k) f.km.value = km(L.round1(round ? k * 2 : k / 2), 1); };
  $('#calc').onclick = async e => {
    const b = e.target; if (!f.from.value.trim() || !f.to.value.trim()) return toast('Bitte Von und Nach ausfüllen.');
    b.disabled = true; b.textContent = 'Wird berechnet';
    try { const x = await geo.find(f.from.value), y = await geo.find(f.to.value); if (!x || !y) toast(`Adresse nicht gefunden: ${x ? f.to.value : f.from.value}`); else { const r = await geo.route(x, y); if (r.ok) { f.km.value = km(L.round1(r.m / 1000 * (round ? 2 : 1)), 1); src = 'route'; } else toast('Routendienst nicht erreichbar. Bitte Kilometer selbst eintragen.'); } } catch { toast('Keine Verbindung. Bitte Kilometer selbst eintragen.'); }
    b.disabled = false; b.textContent = 'Strecke berechnen';
  };
  const del = $('#del'); if (del) del.onclick = () => { if (confirm('Diese Fahrt endgültig löschen?')) { S.trips = S.trips.filter(x => x !== t); save(); close(); render(); toast('Fahrt gelöscht'); } };
}
// Der Übernahmestand ist zugleich der erste Tachostand, so stimmt der Schnitt ab Leasingbeginn
function baseline(v) { if (v.leaseStart && v.leaseStartKm != null && !S.readings.some(r => r.vid === v.id && r.date <= v.leaseStart)) S.readings.push({ id: uid(), vid: v.id, date: v.leaseStart, km: v.leaseStartKm }); }
function editReading(id) {
  const old = S.readings.find(r => r.id === id), first = L.dayStr(Date.now()).slice(0, 8) + '01', has = S.readings.some(r => r.vid === S.current && r.date === first), v = car(), none = !S.readings.some(r => r.vid === S.current), ask = !old && v.leaseStart && v.leaseStartKm == null, today = L.dayStr(Date.now());
  open(`<h2>${none ? 'Wie viel hat dein Auto runter?' : 'Kilometerstand eintragen'}</h2>${none ? `<p>${esc(v.name)}. Ab diesem Stand zählt die App deine Gesamtkilometer.</p>` : ''}<form><label>Stand laut Tacho<input class="kmin" name="km" inputmode="numeric" required value="${old ? km(old.km) : ''}"></label><label>Datum<input type="date" name="date" required value="${old?.date || (none || has ? today : new Date().getDate() <= 5 ? first : L.dayStr(Date.now()))}"></label>${ask ? `<label>Stand bei Übernahme am ${dd(v.leaseStart)}<input name="first" inputmode="numeric" placeholder="Steht im Übergabeprotokoll"></label><p class="soft small">Bei einem Neuwagen meist nur wenige Kilometer. Ohne diesen Wert gibt es keine Leasing-Prognose.</p>` : ''}<button class="btn fill">Kilometerstand speichern</button>${old ? '<button type="button" class="link red" id="del">Stand löschen</button> ' : ''}${cancel}</form>`, fd => {
    const k = num(fd.get('km')), date = fd.get('date'); if (k === null) return toast('Bitte eine Zahl eintragen.');
    const fs = ask ? fd.get('first').trim() : '', f0 = fs ? num(fs) : null; if (fs && f0 === null) return toast('Bitte beim Übernahmestand nur Ziffern eintragen.'); if (f0 !== null && f0 > k) return toast('Der Stand bei Übernahme ist höher als der heutige.');
    const rs = L.readingsOf(S, S.current).filter(r => r !== old && r.date !== date), lo = rs.filter(r => r.date < date).at(-1), hi = rs.find(r => r.date > date);
    if (lo && k < lo.km) return toast(`Am ${dd(lo.date)} waren es schon ${km(lo.km)} km.`); if (hi && k > hi.km) return toast(`Am ${dd(hi.date)} waren es erst ${km(hi.km)} km.`);
    S.readings = S.readings.filter(r => r !== old && !(r.vid === S.current && r.date === date)); S.readings.push({ id: old?.id || uid(), vid: S.current, date, km: Math.round(k) }); if (f0 !== null) { v.leaseStartKm = Math.round(f0); baseline(v); } save(); close(); render(); toast('Kilometerstand gespeichert');
  });
  const del = $('#del'); if (del) del.onclick = () => { if (confirm('Diesen Kilometerstand löschen?')) { S.readings = S.readings.filter(r => r !== old); save(); close(); render(); } };
}
function editCar(id) {
  const v = car(id), o = v?.owner || '';
  const opt = (k, t) => `<option value="${k}" ${o === k ? 'selected' : ''}>${t}</option>`;
  open(`<h2>${v ? 'Fahrzeug bearbeiten' : 'Fahrzeug anlegen'}</h2><form><label>Bezeichnung<input name="name" required value="${esc(v?.name)}" placeholder="z. B. Skoda Elroq"></label><label>Kennzeichen<input name="plate" autocapitalize="characters" value="${esc(v?.plate)}"></label>
    <label>Wem gehört das Auto?<select name="owner" required><option value="">Bitte wählen</option>${opt('privat', 'Mir privat')}${opt('arbeitgeber', 'Firmenwagen vom Arbeitgeber')}${opt('betrieb', 'Meinem eigenen Betrieb')}</select></label><div id="own"></div>
    ${v ? '' : `<label>Kilometerstand heute<input name="now" inputmode="numeric" class="kmin"></label>`}
    <h2 style="font-size:21px">Leasing (freiwillig)</h2><div class="two"><label>Freikilometer im Monat<input name="kmMonth" inputmode="numeric" value="${v?.kmYear ? km(v.kmYear / 12) : ''}" placeholder="z. B. 2.000"></label><label>Rate netto in Euro<input name="leaseRate" inputmode="decimal" value="${v?.leaseRate ? km(v.leaseRate, 2) : ''}"></label></div><div class="two"><label>Beginn<input type="date" name="leaseStart" value="${v?.leaseStart || ''}"></label><label>Ende<input type="date" name="leaseEnd" value="${v?.leaseEnd || ''}"></label></div><label>Kilometerstand bei Übernahme<input name="leaseStartKm" inputmode="numeric" value="${v?.leaseStartKm ?? ''}"></label>
    <button class="btn fill">Fahrzeug speichern</button>${v && S.vehicles.length > 1 ? '<button type="button" class="link red" id="del">Fahrzeug löschen</button> ' : ''}${cancel}</form>`, fd => {
    const g = k => fd.get(k)?.trim() || '', ls = g('leaseStart'), le = g('leaseEnd'); if (ls && le && le <= ls) return toast('Das Leasingende liegt vor dem Beginn.');
    for (const k of ['now', 'kmMonth', 'leaseRate', 'leaseStartKm', 'rate']) if (g(k) && num(g(k)) === null) return toast('Bitte bei den Zahlen nur Ziffern eintragen.');
    const n = v || { id: uid() }; Object.assign(n, { name: g('name'), plate: g('plate'), owner: g('owner'), rate: num(g('rate')) || v?.rate || L.RATE, kmYear: num(g('kmMonth')) ? Math.round(num(g('kmMonth')) * 12) : null, leaseRate: num(g('leaseRate')), leaseStart: ls || null, leaseEnd: le || null, leaseStartKm: num(g('leaseStartKm')) });
    if (!v) { S.vehicles.push(n); if (!S.active) S.current = n.id; const k = num(g('now')); if (k !== null) S.readings.push({ id: uid(), vid: n.id, date: L.dayStr(Date.now()), km: Math.round(k) }); navigator.storage?.persist?.(); }
    baseline(n); save(); close(); render(); toast('Fahrzeug gespeichert');
  });
  const sel = $('select', sheet), box = $('#own'), info = () => { box.innerHTML = sel.value === 'privat' ? `<label>Kilometerpauschale in Euro<input name="rate" inputmode="decimal" value="${km(v?.rate ?? L.RATE, 2)}"></label>` : sel.value === 'arbeitgeber' ? '<div class="note" style="background:var(--ground)"><p>Zahlt der Arbeitgeber alle Kosten, kannst du für eigene Aufträge keine Pauschale absetzen (BFH III R 33/14). Der Export ist deshalb ein Kilometernachweis ohne Betrag.</p></div>' : sel.value === 'betrieb' ? '<div class="note" style="background:var(--ground)"><p>Hier buchst du die echten Kosten wie Rate und Tanken. Der Export ist deshalb ein Kilometernachweis ohne Betrag.</p></div>' : ''; };
  sel.onchange = info; info();
  const del = $('#del'); if (del) del.onclick = () => { if (S.active?.vid === id) return toast('Erst die laufende Fahrt beenden.'); if (confirm('Fahrzeug mit allen Fahrten und Kilometerständen löschen?')) { S.vehicles = S.vehicles.filter(x => x.id !== id); S.trips = S.trips.filter(x => x.vid !== id); S.readings = S.readings.filter(x => x.vid !== id); if (S.current === id) S.current = S.vehicles[0].id; save(); close(); render(); } };
}

/* ---------- Export ---------- */
async function share(blob, name) {
  const f = new File([blob], name, { type: blob.type.split(';')[0] });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
function exportMonth() {
  const v = car(), all = S.trips.filter(t => t.vid === v.id && L.monthStr(t.start) === month).sort((a, b) => a.start - b.start), g = all.filter(t => t.type === 'g'), miss = g.filter(t => !t.purpose || !t.from || !t.to).length;
  const no = `FK-${month}${S.vehicles.length > 1 ? '-' + (S.vehicles.indexOf(v) + 1) : ''}`;
  const ready = pdf.prepare();
  open(`<h2>${mName(month)} exportieren</h2>${miss ? `<div class="note warn" style="background:var(--ground)"><p>Bei ${miss} ${miss === 1 ? 'Fahrt fehlt' : 'Fahrten fehlen'} Zweck oder Adresse. Für den Beleg brauchst du beides.</p></div>` : ''}${S.me.name ? '' : '<div class="note warn" style="background:var(--ground)"><p>Dein Name fehlt noch. Trag ihn unter „Mehr“ ein.</p></div>'}
    <p>${v.owner === 'privat' ? `${g.length} geschäftliche Fahrten, zusammen ${eur(L.cents(g.reduce((s, t) => s + L.tripAmount(t, v), 0)))}. Das PDF lädst du in Lexoffice als Ausgabe hoch.` : 'Kilometernachweis ohne Betrag, also für deine Ablage und nicht als Ausgabe in Lexoffice.'}</p>
    <button class="btn fill" id="xpdf" disabled>PDF teilen</button><button class="btn" id="xcsv">CSV für Excel teilen</button>${cancel}`);
  const b = $('#xpdf'); ready.then(() => { b.disabled = !g.length; }).catch(() => toast('PDF-Funktion konnte nicht geladen werden. Bitte mit Internet erneut öffnen.'));
  b.onclick = () => share(pdf.build(g, v, S.me, month, no), `Fahrtkosten_${month}.pdf`);
  $('#xcsv').onclick = () => share(new Blob([L.csv(all, S.vehicles)], { type: 'text/csv' }), `Fahrten_${month}.csv`);
}
function addCar(n) {
  const plate = p => String(p || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  let v = S.vehicles.find(x => plate(x.plate) && plate(x.plate) === plate(n.plate));
  if (!v && S.vehicles.length === 1 && confirm(`Angaben in dein vorhandenes Fahrzeug „${S.vehicles[0].name}“ übernehmen? Abbrechen legt ein neues an.`)) v = S.vehicles[0];
  const keep = v?.leaseStartKm; if (v) Object.assign(v, n, { id: v.id }); else { v = { id: uid(), rate: L.RATE, ...n }; S.vehicles.push(v); }
  v.leaseStartKm = n.leaseStartKm ?? keep ?? null; if (!S.active) S.current = v.id; navigator.storage?.persist?.(); save(); tab = 'fahren'; render(); toast('Fahrzeug eingetragen'); firstReading();
}
const firstReading = () => { if (car() && !S.active && !S.readings.some(r => r.vid === S.current)) editReading(); };
async function restore(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.kind === 'fahrtenlog-fahrzeug' && d.vehicle?.name) return addCar(d.vehicle);
    if (!['vehicles', 'trips', 'readings'].every(k => Array.isArray(d[k])) || !d.vehicles.length) throw 0;
    if (S.vehicles.length && !confirm('Alle jetzigen Daten durch das Backup ersetzen?')) return;
    S = { ...blank(), ...d, active: null }; if (!car()) S.current = S.vehicles[0].id; save(); render(); toast('Backup eingespielt');
  } catch { toast('Diese Datei ist kein Fahrtenlog-Backup.'); }
}

/* ---------- Ereignisse ---------- */
const DO = {
  start: v => start(v), stop, close, export: exportMonth, reading: v => editReading(v), car: v => editCar(v),
  discard() { if (confirm('Diese Fahrt verwerfen? Sie wird nicht gespeichert.')) { geo.unwatch(); lock?.release?.().catch(() => {}); S.active = null; save(); render(); } },
  type(v, b) { const t = S.trips.find(x => x.id === b.dataset.id); if (!t || t.type === v) return; t.type = v; save(); render(); toast(v === 'g' ? 'Jetzt geschäftlich' : 'Jetzt privat'); },
  range(v) { range = v; render(); }, bar(v) { statM = v; range = 'monat'; render(); },
  month(v) { month = L.shiftMonth(month, +v); render(); },
  edit: v => editTrip(S.trips.find(t => t.id === v)),
  add: () => editTrip({ id: uid(), type: 'g', vid: S.current, start: Date.now() - 36e5, end: Date.now(), from: '', to: '', purpose: '', km: 0, src: 'manuell', round: false }),
  async backup() { const { active, ...d } = S, day = L.dayStr(Date.now()); if (await share(new Blob([JSON.stringify(d)], { type: 'application/json' }), `Fahrtenlog-Backup_${day}.json`)) { S.lastBackup = day; save(); render(); } },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) DO[b.dataset.do](b.dataset.v, b); const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; render(); scrollTo(0, 0); } });
document.addEventListener('change', e => { const k = e.target.dataset.ch; if (k === 'car') { S.current = e.target.value; save(); render(); } if (k === 'awake') { S.awake = e.target.checked; save(); } if (k === 'restore' && e.target.files[0]) restore(e.target.files[0]); });
document.addEventListener('submit', e => { if (e.target.dataset.form === 'me') { e.preventDefault(); S.me = Object.fromEntries(new FormData(e.target)); save(); toast('Angaben gespeichert'); } });

render();
if (S.active) S.active.end ? stop() : track(); else firstReading();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
