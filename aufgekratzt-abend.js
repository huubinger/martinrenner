// Aufgekratzt: eigene Adresse je Abend – /aufgekratzt/<ort> bzw. kurz www.aufgekratzt.com/<ort> (seit 24.12.2026).
// Der erste Abend eines Orts heißt wie der Ort, weitere bekommen „-JJJJ-MM-TT“ dazu; verschickte Links bleiben so gültig.
// Gleiche Regel in der Homepage-Vorlage (abendSlug). Mit ?beispiel gelten die erfundenen Beispieltermine.
const fs = require('fs');
const path = require('path');

const ORDNER = path.join(__dirname, 'public', 'aufgekratzt');
const ABEND_PFAD = /^\/aufgekratzt\/([a-z0-9-]{2,80})\/?$/;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function slug(ort) {
  return String(ort).replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function sucheAbend(gesucht, beispiel, ordner = ORDNER) {
  try {
    const daten = JSON.parse(fs.readFileSync(path.join(ordner, beispiel ? 'termine_beispiel.json' : 'termine.json'), 'utf8'));
    const vorbei = (daten.termine || []).filter((t) => t && t.id && t.ort && t.datum && t.status === 'vorbei')
      .sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
    return vorbei.find((t) => slug(t.ort) + (vorbei.find((x) => x.ort === t.ort) === t ? '' : `-${t.datum}`) === gesucht) || null;
  } catch { return null; }
}

// Pfad so, wie express.static ihn später liest (dekodiert, ohne doppelte / und ..), damit die Passwortsperre nicht mit %61, // oder /x/../ umgangen wird. Ungültig = null.
function sauberPfad(roh) {
  try { return path.posix.normalize(decodeURIComponent(String(roh)).replace(/\\/g, '/').replace(/\/{2,}/g, '/')).toLowerCase(); } catch { return null; }
}

// Ziel nach dem Anmelden: nur eigene Abend-Adressen, nie fremde Seiten. Sonst ''.
function weiterZiel(wert) {
  const [pfad, frage] = String(wert || '').split('?');
  return ABEND_PFAD.test(pfad) ? pfad + (frage === 'beispiel' ? '?beispiel' : '') : '';
}

// Homepage mit Titel, Text und Bild des Abends für die Vorschau in WhatsApp & Co.
function mitVorschau(html, t) {
  const r = t.rueckblick || {}, [jahr, monat, tag] = String(t.datum).split('-').map(Number), foto = (r.fotos || [])[0];
  const titel = esc(`Aufgekratzt in ${t.ort} – so war’s`);
  const text = esc([`${tag}.${monat}.${jahr}`, String([].concat(r.text || [])[0] || 'Fotos und Infos zum Abend')].join(' · ').slice(0, 200));
  const setze = (muster, wert) => { html = html.replace(muster, (_, a, b) => a + wert + b); };
  setze(/(<title>)[^<]*(<\/title>)/, titel);
  setze(/(<meta name="description" content=")[^"]*(")/, text);
  setze(/(<meta property="og:title" content=")[^"]*(")/, titel);
  setze(/(<meta property="og:description" content=")[^"]*(")/, text);
  if (foto && /^\/aufgekratzt\/[\w./-]+$/.test(foto.datei || '')) setze(/(<meta property="og:image" content=")[^"]*(")/, `https://www.martinrenner.de${foto.datei}`);
  return html;
}

// Route /aufgekratzt/:abend – liefert dieselbe Seite, die den Rückblick sofort im Vollbild öffnet
function abendSeite(req, res, next) {
  const m = req.path.toLowerCase().match(ABEND_PFAD), t = m && sucheAbend(m[1], 'beispiel' in req.query);
  if (!t) return next();
  let html;
  try { html = fs.readFileSync(path.join(ORDNER, 'index.html'), 'utf8'); } catch { return next(); }
  res.set('Cache-Control', 'no-cache').type('html').send(mitVorschau(html, t));
}

// Kurzlink auf aufgekratzt.com: '/bad-wimpfen' → '/aufgekratzt/bad-wimpfen', sonst ''
function kurzlink(pfad, beispiel) {
  const s = String(pfad).toLowerCase().replace(/^\/|\/$/g, '');
  return sucheAbend(s, beispiel) ? `/aufgekratzt/${s}${beispiel ? '?beispiel' : ''}` : '';
}

module.exports = { ABEND_PFAD, sauberPfad, slug, sucheAbend, weiterZiel, mitVorschau, abendSeite, kurzlink };
