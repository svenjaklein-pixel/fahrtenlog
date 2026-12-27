// Monatsbeleg als PDF
import { tripAmount, dayStr, localInput, round1, cents } from './logic.js';
const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
let ready;
export const prepare = () => ready ??= load('vendor/jspdf.umd.min.js').then(() => load('vendor/jspdf.plugin.autotable.min.js')).catch(e => { ready = null; throw e; });
const de = (n, k = 2) => n.toLocaleString('de-DE', { minimumFractionDigits: k, maximumFractionDigits: k });
const dd = s => s.split('-').reverse().join('.');

export function build(trips, v, me, month, no) {
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const money = v.owner === 'privat', L = 18, R = 192;
  const [y, m] = month.split('-').map(Number), last = dayStr(new Date(y, m, 0).getTime());
  const name = new Date(y, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  doc.setProperties({ title: `Fahrtkosten ${name}`, author: me.name || '' });
  doc.setFont('helvetica', 'bold').setFontSize(18).text(money ? 'Eigenbeleg Fahrtkosten' : 'Nachweis geschäftlicher Fahrten', L, 24);
  doc.setFontSize(12).text(name, L, 31);
  doc.setFont('helvetica', 'normal').setFontSize(10);
  const left = [me.name, me.firm, ...(me.addr || '').split(',').map(s => s.trim())].filter(Boolean);
  left.forEach((s, i) => doc.text(s, L, 42 + i * 5));
  [`Belegnummer: ${no}`, `Belegdatum: ${dd(last)}`, `Zeitraum: 01.${String(m).padStart(2, '0')}.${y} bis ${dd(last)}`, `Fahrzeug: ${[v.name, v.plate].filter(Boolean).join(', ')}`].forEach((s, i) => doc.text(s, R, 42 + i * 5, { align: 'right' }));
  const km = round1(trips.reduce((s, t) => s + t.km, 0)), sum = cents(trips.reduce((s, t) => s + tripAmount(t, v), 0));
  doc.autoTable({
    startY: 48 + Math.max(4, left.length) * 5, margin: { left: L, right: 18, bottom: 20 }, theme: 'plain',
    head: [['Datum', 'Von', 'Nach', 'Zweck / Kunde', 'km', ...(money ? ['Betrag'] : [])]],
    body: trips.map(t => [`${dd(dayStr(t.start))}\n${localInput(t.start).slice(11)}`, t.from || '', (t.to || '') + (t.round ? '\n(hin und zurück)' : ''), t.purpose || '', de(t.km, 1), ...(money ? [de(tripAmount(t, v)) + ' €'] : [])]),
    foot: [['Summe', '', '', '', de(km, 1), ...(money ? [de(sum) + ' €'] : [])]], showFoot: 'lastPage',
    styles: { fontSize: 9, cellPadding: { top: 2, bottom: 2, left: 0, right: 3 }, lineColor: 190, lineWidth: { bottom: .15 }, textColor: 20 },
    headStyles: { fontStyle: 'bold', lineWidth: { bottom: .5 }, lineColor: 20 }, footStyles: { fontStyle: 'bold', fontSize: 11, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 21 }, 4: { cellWidth: 17, halign: 'right' }, 5: { cellWidth: 22, halign: 'right' } },
    didParseCell: d => { if (d.column.index >= 4 && d.section !== 'body') d.cell.styles.halign = 'right'; if (d.section === 'foot' && d.column.index === 0) d.cell.styles.overflow = 'visible'; },
  });
  let yy = doc.lastAutoTable.finalY + 10; if (yy > 262) { doc.addPage(); yy = 24; }
  const txt = money
    ? `Berechnung: ${de(km, 1)} gefahrene km, Kilometerpauschale ${de(v.rate ?? .3)} € je km. Privates Fahrzeug. Ohne Umsatzsteuer, kein Vorsteuerabzug.`
    : `Reiner Kilometernachweis ohne Betrag. ${v.owner === 'arbeitgeber' ? 'Das Fahrzeug ist ein Firmenwagen des Arbeitgebers.' : 'Das Fahrzeug gehört zum Betrieb, abgerechnet werden die tatsächlichen Kosten.'}`;
  doc.setFont('helvetica', 'normal').setFontSize(9).text(doc.splitTextToSize(txt, R - L), L, yy);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8).setTextColor(110).text(`${no}, Seite ${i} von ${n}`, R, 288, { align: 'right' }); }
  return doc.output('blob');
}
