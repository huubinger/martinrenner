'use strict';
// Voctails Tour 2027: Die neuen Sänger (Christine, Valerie, Daniel) tragen unter /voctailslieder ein,
// welche Lieder der Setlist sie mitsingen können. Reihenfolge = Setlist-Vorschlag B (Neue eröffnen und
// beenden jedes Set, Stand 30.11.2026). Ergebnis nur für Martin unter /voctailslieder/ergebnis (Tools-Login).
// Gespeichert wird in DATA_DIR/voctails-lieder.json.
const path = require('path');
const fs = require('fs');
const { isOwner } = require('./owner-sso');

const SAENGER = ['Christine', 'Valerie', 'Daniel'];
// Wahl: ja = kann ich, bis = schaffe ich bis zur Tour, nein = lieber nicht
const WAHL = { ja: 'Kann ich', bis: 'Schaffe ich bis Ende Januar', nein: 'Lieber nicht' };

// liste: Farbe aus der Liederliste („neu“ = neu für alle, „bekannt“ = aus dem Repertoire bekannt, „offen“ = noch nicht geprobt)
const SETS = [
  ['Set 1', [
    ['stille', 'Durch die Stille', 'neu'], ['kings', 'Kings and Queens', 'bekannt'], ['ltr', 'Long Train Running', 'neu'], ['aint', "Ain't Nobody", 'bekannt'],
    ['lights', 'Lights and Shadows', 'offen'], ['weare', 'We Are', 'offen'], ['ruf', 'Ruf der Berge', 'offen'],
    ['spieler', 'Spielerfrauen', 'offen'], ['schoen', 'Schön genug', 'offen'], ['zweite', 'Das zweite Gesicht', 'offen'], ['bleibt', 'Bleibt alles anders', 'offen'],
    ['never', 'Never Gonna Not Dance Again', 'neu'], ['abba', 'ABBA Medley', 'neu']]],
  ['Set 2', [
    ['sfs', 'Stimme für Stimme', 'neu'], ['crazy', 'Crazy in Love', 'bekannt'], ['higher', 'Higher Love', 'bekannt'],
    ['hans', 'Heut kommt der Hans zu mir', 'offen'], ['tik', 'Tik lānai', 'offen'],
    ['dontw', "Don't Worry", 'offen'], ['monsun', 'Durch den Monsun', 'offen'],
    ['unicorn', 'The Last Unicorn', 'bekannt'], ['true', 'True Colors', 'bekannt'], ['million', 'A Million Dreams', 'neu'], ['ndw', 'NDW-Medley', 'bekannt']]],
  ['Zugaben', [['cotton', 'Cotton Eye Joe', 'offen'], ['ehren', 'Ehrenwort', 'bekannt']]],
];
const SONGS = SETS.flatMap(([, l]) => l);
const IDS = new Set(SONGS.map((s) => s[0]));
const LISTE = { neu: 'neu für alle', bekannt: 'kennt ihr schon', offen: 'mit euch noch nicht geprobt' };

// Christines Angaben aus ihrer Mail vom 25.11.2026 als Vorbelegung (sie bestätigt bzw. ändert nur)
const VORBELEGT = {
  Christine: { bleibt: 'ja', cotton: 'ja', zweite: 'ja', dontw: 'ja', monsun: 'ja', schoen: 'bis', spieler: 'bis',
    hans: 'nein', lights: 'nein', ruf: 'nein', tik: 'nein', weare: 'nein' },
};

module.exports = function setupVoctailsLieder(app, { DATA_DIR, escapeHtml, sendeMail }) {
  const esc = escapeHtml;
  const FILE = path.join(DATA_DIR, 'voctails-lieder.json');
  let db = { eintraege: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && raw.eintraege && typeof raw.eintraege === 'object') db = raw;
  } catch (e) {
    if (e.code !== 'ENOENT') try { fs.copyFileSync(FILE, `${FILE}.kaputt-${Date.now()}`); } catch { /* egal */ }
  }
  function save() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, FILE);
  }
  function vorschlag(name, id) {
    const e = db.eintraege[name];
    if (e && e.wahl && e.wahl[id]) return e.wahl[id];
    if (VORBELEGT[name] && VORBELEGT[name][id]) return VORBELEGT[name][id];
    // Laut Liederliste: bekannt → „kann ich“, neu → „bis Ende Januar“, nicht geprobt bleibt leer
    return { bekannt: 'ja', neu: 'bis', offen: '' }[SONGS.find((s) => s[0] === id)[2]];
  }

  const CSS = `
  :root{--ink:#15161a;--mut:#5d626c;--line:#e1e3e8;--gruen:#0e8a6b;--rot:#c0206a;--gelb:#d69a00}
  *{box-sizing:border-box}
  body{margin:0;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#f6f7f9}
  header{background:#16171c;color:#fff;padding:26px 18px 22px}
  .wrap{max-width:720px;margin:0 auto}
  header small{color:#7fe0c3;font-weight:600;font-size:14px}
  h1{margin:6px 0 8px;font-size:28px;line-height:1.15}
  header p{margin:0;color:#d3d6dc}
  main{max-width:720px;margin:0 auto;padding:18px 18px 120px}
  .box{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:16px}
  .box label{font-weight:700;display:block;margin-bottom:6px}
  select{width:100%;font:inherit;padding:11px 12px;border:1px solid #c9ccd2;border-radius:8px;background:#fff}
  h2{font-size:20px;margin:26px 0 10px}
  .song{background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:8px}
  .t{font-weight:700}
  .l{font-size:13px;color:var(--mut)}
  .opt{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .opt label{position:relative}
  .opt input{position:absolute;opacity:0;pointer-events:none}
  .opt span{display:inline-block;border:1px solid #c9ccd2;border-radius:20px;padding:7px 13px;font-size:14px;cursor:pointer;background:#fff}
  .opt input:checked+span.ja{background:var(--gruen);border-color:var(--gruen);color:#fff}
  .opt input:checked+span.bis{background:var(--gelb);border-color:var(--gelb);color:#fff}
  .opt input:checked+span.nein{background:#6b6f78;border-color:#6b6f78;color:#fff}
  .opt input:focus-visible+span{outline:2px solid var(--ink)}
  textarea{width:100%;font:inherit;padding:10px;border:1px solid #c9ccd2;border-radius:8px;min-height:70px}
  .bar{position:fixed;left:0;right:0;bottom:0;background:#16171c;color:#fff;padding:12px 16px}
  .bar .wrap{display:flex;align-items:center;gap:12px;justify-content:space-between}
  .bar button{font:inherit;font-weight:700;background:var(--gruen);color:#fff;border:0;border-radius:8px;padding:12px 20px;cursor:pointer}
  .msg{background:#e6f5ef;border:1px solid var(--gruen);border-radius:12px;padding:14px 16px;margin-bottom:16px}
  .msg.f{background:#fbe9f0;border-color:var(--rot)}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line)}
  td,th{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;font-size:15px}
  th{background:#eef0f3}
  td.w{white-space:nowrap}
  .ja{color:var(--gruen);font-weight:700}.bis{color:var(--gelb);font-weight:700}.nein{color:#6b6f78}
  tr.set td{background:#eef0f3;font-weight:700}
  `;
  const page = (title, body) => `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;

  app.get(['/voctailslieder', '/voctailslieder/'], (req, res) => {
    res.set('X-Robots-Tag', 'noindex');
    const name = SAENGER.includes(req.query.name) ? req.query.name : '';
    const e = name && db.eintraege[name];
    const fehlt = req.query.fehlt && e ? SONGS.filter((s) => !(e.wahl || {})[s[0]]) : [];
    const msg = req.query.danke && name ? `<div class="msg"><b>Danke, ${esc(name)}!</b> Deine Angaben sind gespeichert. Du kannst sie jederzeit hier ändern und noch einmal speichern.</div>`
      : fehlt.length ? `<div class="msg f"><b>Gespeichert.</b> Bei ${fehlt.length === 1 ? 'einem Lied' : fehlt.length + ' Liedern'} fehlt noch deine Angabe (rot umrandet): ${esc(fehlt.map((s) => s[1]).join(', '))}</div>`
      : req.query.fehler ? `<div class="msg f">${esc(String(req.query.fehler).slice(0, 120))}</div>` : '';
    const ohne = new Set(fehlt.map((s) => s[0]));
    const songs = (n) => SETS.map(([set, l]) => `<h2>${esc(set)}</h2>` + l.map(([id, t, li]) => {
      const v = vorschlag(n, id);
      return `<div class="song"${ohne.has(id) ? ' style="border:2px solid var(--rot)"' : ''}><div class="t">${esc(t)}</div><div class="l">laut Liederliste: ${esc(LISTE[li])}</div><div class="opt">${
        Object.entries(WAHL).map(([k, txt]) => `<label><input type="radio" name="w_${id}" value="${k}"${v === k ? ' checked' : ''}><span class="${k}">${esc(txt)}</span></label>`).join('')}</div></div>`;
    }).join('')).join('');
    const notiz = name && db.eintraege[name] ? db.eintraege[name].notiz || '' : '';
    res.send(page('Voctails – Welche Lieder kannst du?', `
<header><div class="wrap"><small>Voctails · Tour 2027</small><h1>Welche Lieder kannst du mitsingen?</h1>
<p>Wir planen die Setlist so, dass ihr in jedem Set einen Block mitsingen könnt. Bitte kreuze bei jedem Lied an, wie sicher du bist. Die Reihenfolge ist noch vorläufig.</p></div></header>
<main>${msg}
<form method="post" action="/voctailslieder">
<div class="box"><label for="name">Wer bist du?</label>
<select id="name" name="name" required data-alt="${esc(name)}" onchange="if(!window.geaendert||confirm('Namen wechseln? Nicht gespeicherte Angaben gehen verloren.'))location.href='/voctailslieder?name='+encodeURIComponent(this.value);else this.value=this.dataset.alt">
<option value="">Bitte auswählen …</option>${SAENGER.map((n) => `<option${n === name ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
${name ? songs(name) + `<h2>Noch etwas?</h2><div class="box"><textarea name="notiz" maxlength="1000" placeholder="Anmerkungen, z. B. welche Stimme du singst oder wo du noch Hilfe brauchst">${esc(notiz)}</textarea></div>
<div class="bar"><div class="wrap"><span>${esc(name)}</span><button type="submit">Speichern</button></div></div>` : '<p>Wähle oben deinen Namen, dann erscheint die Liederliste.</p>'}
</form></main><script>document.querySelector('form').addEventListener('change',e=>{if(e.target.id!=='name')window.geaendert=1})</script>`));
  });

  app.post('/voctailslieder', (req, res) => {
    const b = req.body || {};
    const name = SAENGER.includes(b.name) ? b.name : '';
    const back = (q) => res.redirect(303, '/voctailslieder?' + new URLSearchParams(q).toString());
    if (!name) return back({ fehler: 'Bitte deinen Namen auswählen.' });
    const wahl = {};
    for (const id of IDS) if (Object.hasOwn(WAHL, b['w_' + id])) wahl[id] = b['w_' + id];
    const fehlt = SONGS.filter((s) => !wahl[s[0]]).map((s) => s[1]);
    db.eintraege[name] = { wahl, notiz: String(b.notiz || '').slice(0, 1000), t: new Date().toISOString() };
    try { save(); } catch (e) {
      console.error('voctails-lieder speichern:', e.message);
      return res.status(500).send('Speichern hat nicht geklappt – bitte später noch einmal versuchen.');
    }
    // Mail bei jedem Eintrag (Wunsch 30.11.2026)
    if (sendeMail) {
      const zeilen = SETS.map(([set, l]) => `${set}\n` + l.map(([id, t]) => `  ${t}: ${wahl[id] ? WAHL[wahl[id]] : '–'}`).join('\n')).join('\n\n');
      const notiz = db.eintraege[name].notiz;
      sendeMail(`Voctails-Lieder: ${name} hat eingetragen`,
        `${name} hat auf www.martinrenner.de/voctailslieder eingetragen${fehlt.length ? ` (${fehlt.length} Lieder ohne Angabe)` : ''}.\n\n${zeilen}\n${notiz ? `\nAnmerkung:\n${notiz}\n` : ''}\nÜbersicht: https://www.martinrenner.de/voctailslieder/ergebnis\n`)
        .catch((e) => console.error('voctails-lieder Mail:', e.message));
    }
    if (fehlt.length) return back({ name, fehlt: '1' });
    back({ name, danke: '1' });
  });

  app.get('/voctailslieder/ergebnis', (req, res) => {
    if (!isOwner(req)) return res.redirect('/login?next=' + encodeURIComponent('/voctailslieder/ergebnis'));
    res.set('X-Robots-Tag', 'noindex');
    const zelle = (n, id) => { const w = db.eintraege[n] && (db.eintraege[n].wahl || {})[id]; const ok = Object.hasOwn(WAHL, w); return `<td class="w ${ok ? w : ''}">${ok ? esc(WAHL[w]) : '–'}</td>`; };
    const rows = SETS.map(([set, l]) => `<tr class="set"><td colspan="${SAENGER.length + 1}">${esc(set)}</td></tr>` +
      l.map(([id, t]) => `<tr><td>${esc(t)}</td>${SAENGER.map((n) => zelle(n, id)).join('')}</tr>`).join('')).join('');
    const stand = SAENGER.map((n) => `${esc(n)}: ${db.eintraege[n] ? new Date(db.eintraege[n].t).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }) : 'noch nicht eingetragen'}`).join(' · ');
    const notizen = SAENGER.filter((n) => db.eintraege[n] && db.eintraege[n].notiz).map((n) => `<p><b>${esc(n)}:</b> ${esc(db.eintraege[n].notiz)}</p>`).join('');
    res.send(page('Voctails – Ergebnis Lieder', `
<header><div class="wrap"><small>Voctails · nur für Martin</small><h1>Wer kann welche Lieder?</h1><p>${stand}</p></div></header>
<main><div style="overflow-x:auto"><table><tr><th>Lied</th>${SAENGER.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>${rows}</table></div>${notizen ? '<h2>Anmerkungen</h2>' + notizen : ''}</main>`));
  });
};
