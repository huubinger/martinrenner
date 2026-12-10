'use strict';
// Musicalgala 2027: Mitwirkende tragen unter /galas2027 ein, welche Lieder aus den Kreatief-Musicals sie singen möchten.
// Liedtitel eintippen → Vorschläge aus allen Musicals (galas2027-lieder.js); Lieder, die fehlen, gehen als eigener Wunsch.
// Ergebnis nur für Martin unter /galas2027/ergebnis (Tools-Login), Mail bei jedem Eintrag.
// Namen für die Auswahlliste kommen aus der Railway-Variable GALA2027_PERSONEN (JSON {"Name": ["musical-id", …]} oder
// ["Name", …]), damit sie nicht im öffentlichen Repo stehen. Gespeichert wird in DATA_DIR/galas2027.json.
const path = require('path');
const fs = require('fs');
const { isOwner } = require('./owner-sso');
const { MUSICALS, LIEDER } = require('./galas2027-lieder');

const LIED = Object.fromEntries(LIEDER.map((l) => [l.id, l]));
const MTITEL = Object.fromEntries(MUSICALS.map(([id, t, j]) => [id, `${t} (${j})`]));
const MAX = 40;

const sauber = (s, max = 60) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);

function namensliste() {
  try {
    const p = JSON.parse(process.env.GALA2027_PERSONEN || '[]');
    const n = Array.isArray(p) ? p : p && typeof p === 'object' ? Object.keys(p) : [];
    return [...new Set(n.filter((x) => typeof x === 'string').map((x) => sauber(x)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  } catch { return []; }
}

module.exports = function setupGalas2027(app, { DATA_DIR, escapeHtml, sendeMail }) {
  const esc = escapeHtml;
  const FILE = path.join(DATA_DIR, 'galas2027.json');
  let db = { eintraege: Object.create(null) };
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && raw.eintraege && typeof raw.eintraege === 'object') db = { ...raw, eintraege: Object.assign(Object.create(null), raw.eintraege) };
  } catch (e) {
    if (e.code !== 'ENOENT') try { fs.copyFileSync(FILE, `${FILE}.kaputt-${Date.now()}`); } catch { /* egal */ }
  }
  function save() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, FILE);
  }
  const liste = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
  // Für das Skript im Browser: [id, Titel, Interpret, Musical (Jahr)]; < escapen, damit nichts aus dem <script> ausbricht
  const DATEN = JSON.stringify(LIEDER.map((l) => [l.id, l.titel, l.interpret, MTITEL[l.mid]])).replace(/</g, '\\u003c');

  const CSS = `
  :root{--ink:#15161a;--mut:#5d626c;--line:#e1e3e8;--akz:#b0124f;--gruen:#0e8a6b}
  *{box-sizing:border-box}
  body{margin:0;font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#f6f7f9}
  header{background:#16171c;color:#fff;padding:26px 18px 22px}
  .wrap{max-width:720px;margin:0 auto}
  header small{color:#ff9cc4;font-weight:600;font-size:14px}
  h1{margin:6px 0 8px;font-size:28px;line-height:1.15}
  header p{margin:0;color:#d3d6dc}
  main{max-width:720px;margin:0 auto;padding:18px 18px 120px}
  .box{background:#fff;border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:16px}
  label.k{font-weight:700;display:block;margin-bottom:6px}
  select,input[type=text],textarea{width:100%;font:inherit;padding:11px 12px;border:1px solid #c9ccd2;border-radius:8px;background:#fff}
  textarea{min-height:80px}
  .such{position:relative}
  #vorschl{position:absolute;left:0;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid #c9ccd2;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);z-index:5;max-height:340px;overflow-y:auto}
  #vorschl>div{padding:9px 12px;cursor:pointer;border-bottom:1px solid #eef0f3}
  #vorschl>div:last-child{border-bottom:0}
  #vorschl>div.akt,#vorschl>div:hover{background:#fbe9f0}
  .l{font-size:13px;color:var(--mut)}
  ul#gewaehlt{list-style:none;margin:12px 0 0;padding:0}
  #gewaehlt li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #eef0f3}
  #gewaehlt li b{display:block}
  #gewaehlt button{font:inherit;font-size:20px;line-height:1;border:1px solid #c9ccd2;background:#fff;border-radius:50%;width:34px;height:34px;flex:none;cursor:pointer;color:var(--mut)}
  .leer{color:var(--mut);font-size:14px;margin-top:10px}
  .bar{position:fixed;left:0;right:0;bottom:0;background:#16171c;color:#fff;padding:12px 16px}
  .bar .wrap{display:flex;align-items:center;gap:12px;justify-content:space-between}
  .bar button{font:inherit;font-weight:700;background:var(--akz);color:#fff;border:0;border-radius:8px;padding:12px 20px;cursor:pointer}
  .msg{background:#e6f5ef;border:1px solid var(--gruen);border-radius:12px;padding:14px 16px;margin-bottom:16px}
  .msg.f{background:#fbe9f0;border-color:var(--akz)}
  h2{font-size:20px;margin:26px 0 10px}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line)}
  td,th{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;font-size:15px;vertical-align:top}
  th{background:#eef0f3}
  tr.m td{background:#eef0f3;font-weight:700}
  .n{white-space:nowrap}
  .box p{white-space:pre-line}
  `;
  const page = (title, body) => `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;

  // Browser-Skript: Suche mit Vorschlägen, Liste der gewählten Lieder (versteckte Felder l=<id> bzw. f=<eigener Wunsch>)
  const SKRIPT = `
const L=${DATEN},MAX=${MAX};
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/ß/g,'ss').replace(/[’'´\`.,!?()„“"–-]/g,' ').replace(/\\s+/g,' ').trim();
const IDX=L.map(l=>[l,norm(l[1]),norm(l[1]+' '+l[2]+' '+l[3])]);
const ein=document.getElementById('such'),box=document.getElementById('vorschl'),ul=document.getElementById('gewaehlt'),leer=document.getElementById('leer');
let treffer=[],akt=-1;
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
function gewaehlt(){return [...ul.querySelectorAll('input')].map(i=>i.name+':'+i.value)}
function zeige(){
  const q=norm(ein.value);box.innerHTML='';akt=-1;treffer=[];
  if(!q){box.hidden=true;return}
  const w=q.split(' '),schon=new Set(gewaehlt());
  // Titel beginnt mit der Eingabe > ein Wort im Titel beginnt damit > Titel enthält alles > nur Interpret/Musical passt
  const wert=([,t])=>t.startsWith(q)?3:(' '+t).includes(' '+q)?2:w.every(v=>t.includes(v))?1:0;
  treffer=IDX.filter(([l,t,a])=>w.every(x=>a.includes(x))&&!schon.has('l:'+l[0]))
    .sort((x,y)=>wert(y)-wert(x)||x[1].localeCompare(y[1]))
    .slice(0,8).map(x=>x[0]);
  treffer.forEach((l,i)=>{const d=el('div');d.append(el('b',null,l[1]),el('div','l',(l[2]?l[2]+' · ':'')+l[3]));d.onmousedown=e=>{e.preventDefault();nimm(i)};box.append(d)});
  const f=el('div');f.append(el('b',null,'„'+ein.value.trim()+'“'),el('div','l','als eigenen Wunsch hinzufügen (steht nicht in der Liste)'));
  f.onmousedown=e=>{e.preventDefault();nimm(treffer.length)};box.append(f);
  box.hidden=false;
}
function markiere(i){const d=box.children;if(akt>=0&&d[akt])d[akt].classList.remove('akt');akt=i;if(d[i]){d[i].classList.add('akt');d[i].scrollIntoView({block:'nearest'})}}
function eintrag(typ,wert,titel,info){
  if(ul.children.length>=MAX){alert('Höchstens '+MAX+' Lieder.');return}
  const li=el('li'),t=el('div'),inp=el('input'),x=el('button',null,'×');
  inp.type='hidden';inp.name=typ;inp.value=wert;t.append(el('b',null,titel),el('span','l',info));
  x.type='button';x.title='entfernen';x.setAttribute('aria-label',titel+' entfernen');x.onclick=()=>{li.remove();window.geaendert=1;stand()};
  li.append(t,inp,x);ul.append(li);stand();
}
function nimm(i){
  if(i<treffer.length){const l=treffer[i];eintrag('l',l[0],l[1],(l[2]?l[2]+' · ':'')+l[3])}
  else{const v=ein.value.trim().slice(0,120);if(v&&!gewaehlt().includes('f:'+v))eintrag('f',v,v,'eigener Wunsch')}
  window.geaendert=1;ein.value='';box.hidden=true;ein.focus();
}
function stand(){leer.hidden=ul.children.length>0}
ein.addEventListener('input',zeige);
ein.addEventListener('focus',zeige);
ein.addEventListener('blur',()=>setTimeout(()=>box.hidden=true,150));
ein.addEventListener('keydown',e=>{
  const n=box.children.length;
  if(e.key==='ArrowDown'&&!box.hidden){e.preventDefault();markiere((akt+1)%n)}
  else if(e.key==='ArrowUp'&&!box.hidden){e.preventDefault();markiere(akt<0?n-1:(akt-1+n)%n)}
  else if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(!box.hidden&&n)nimm(akt>=0?akt:0)}
  else if(e.key==='Escape'){box.hidden=true}
});
stand();`;

  app.get(['/galas2027', '/galas2027/'], (req, res) => {
    res.set('X-Robots-Tag', 'noindex');
    const namen = namensliste();
    const neu = req.query.neu === '1';
    const aktiv = neu ? '' : sauber(req.query.name);
    const e = aktiv && db.eintraege[aktiv];
    const msg = req.query.danke && aktiv ? `<div class="msg"><b>Danke, ${esc(aktiv.split(' ')[0])}!</b> Deine Liedwünsche sind gespeichert. Du kannst sie jederzeit hier ändern und noch einmal speichern.</div>`
      : req.query.fehler ? `<div class="msg f">${esc(String(req.query.fehler).slice(0, 160))}</div>` : '';
    const vorher = e ? [...(e.lieder || []).filter((id) => LIED[id]).map((id) => {
      const l = LIED[id];
      return `<li><div><b>${esc(l.titel)}</b><span class="l">${esc((l.interpret ? l.interpret + ' · ' : '') + MTITEL[l.mid])}</span></div><input type="hidden" name="l" value="${esc(id)}"><button type="button" title="entfernen" aria-label="${esc(l.titel)} entfernen" onclick="this.parentNode.remove();window.geaendert=1;stand()">×</button></li>`;
    }), ...(e.frei || []).map((f) => `<li><div><b>${esc(f)}</b><span class="l">eigener Wunsch</span></div><input type="hidden" name="f" value="${esc(f)}"><button type="button" title="entfernen" aria-label="${esc(f)} entfernen" onclick="this.parentNode.remove();window.geaendert=1;stand()">×</button></li>`)].join('') : '';
    const formular = aktiv || neu ? `
${neu ? `<div class="box"><label class="k" for="eigen">Dein Vor- und Nachname</label><input type="text" id="eigen" name="name" maxlength="60" required autocomplete="name"></div>` : `<input type="hidden" name="name" value="${esc(aktiv)}">`}
<div class="box"><label class="k" for="such">Lied suchen</label>
<div class="such"><input type="text" id="such" autocomplete="off" placeholder="Anfang vom Liedtitel eintippen …"><div id="vorschl" hidden></div></div>
<ul id="gewaehlt">${vorher}</ul><div class="leer" id="leer">Noch keine Lieder ausgewählt.</div></div>
<div class="box"><label class="k" for="notiz">Anmerkungen</label><textarea id="notiz" name="notiz" maxlength="1500" placeholder="z. B. mit wem du singen möchtest">${esc((e && e.notiz) || '')}</textarea></div>
<div class="bar"><div class="wrap"><span>${esc(aktiv || 'Neuer Eintrag')}</span><button type="submit">Speichern</button></div></div>` : '<p>Wähle oben deinen Namen, dann kannst du deine Lieder eintragen.</p>';
    res.send(page('Musicalgala 2027 – Welche Lieder möchtest du singen?', `
<header><div class="wrap"><small>Kreatief · Musicalgala 2027</small><h1>Welche Lieder möchtest du singen?</h1>
<p>Tipp die ersten Buchstaben eines Liedes ein und wähle es aus den Vorschlägen aus. Zur Auswahl stehen die Lieder aus allen Kreatief-Musicals. Fehlt ein Lied, kannst du es trotzdem als eigenen Wunsch eintragen.</p></div></header>
<main>${msg}
<form method="post" action="/galas2027">
<div class="box"><label class="k" for="wer">Wer bist du?</label>
<select id="wer" data-alt="${esc(neu ? '__neu' : aktiv)}" onchange="if(!window.geaendert||confirm('Namen wechseln? Nicht gespeicherte Angaben gehen verloren.'))location.href=this.value==='__neu'?'/galas2027?neu=1':'/galas2027?name='+encodeURIComponent(this.value);else this.value=this.dataset.alt">
<option value="">Bitte auswählen …</option>${namen.map((n) => `<option${n === aktiv ? ' selected' : ''}>${esc(n)}</option>`).join('')}
${aktiv && !namen.includes(aktiv) ? `<option selected>${esc(aktiv)}</option>` : ''}<option value="__neu"${neu ? ' selected' : ''}>Mein Name fehlt</option></select></div>
${formular}
</form></main>
<script>document.querySelector('form').addEventListener('change',e=>{if(e.target.id!=='wer'&&e.target.id!=='such')window.geaendert=1});
document.querySelector('form').addEventListener('submit',()=>{window.geaendert=0});</script>
${aktiv || neu ? `<script>${SKRIPT}</script>` : ''}`));
  });

  app.post('/galas2027', (req, res) => {
    const b = req.body || {};
    const name = sauber(b.name);
    const back = (q) => res.redirect(303, '/galas2027?' + new URLSearchParams(q).toString());
    if (name.length < 3) return back({ neu: '1', fehler: 'Bitte deinen Vor- und Nachnamen angeben.' });
    const lieder = [...new Set(liste(b.l).map(String).filter((id) => LIED[id]))].slice(0, MAX);
    const frei = [...new Set(liste(b.f).map((f) => sauber(f, 120)).filter(Boolean))].slice(0, MAX);
    const notiz = String(b.notiz || '').slice(0, 1500).trim();
    db.eintraege[name] = { lieder, frei, notiz, t: new Date().toISOString() };
    try { save(); } catch (e) {
      console.error('galas2027 speichern:', e.message);
      return res.status(500).send('Speichern hat nicht geklappt – bitte später noch einmal versuchen.');
    }
    if (sendeMail) {
      const zeilen = [...lieder.map((id) => `  ${LIED[id].titel} (${MTITEL[LIED[id].mid]})`), ...frei.map((f) => `  ${f} (eigener Wunsch)`)].join('\n') || '  (keine Lieder)';
      sendeMail(`Musicalgala 2027: ${name} hat Liedwünsche eingetragen`,
        `${name} hat auf www.martinrenner.de/galas2027 eingetragen (${lieder.length + frei.length} Lieder).\n\n${zeilen}\n` +
        `${notiz ? `\nAnmerkungen:\n${notiz}\n` : ''}\nÜbersicht: https://www.martinrenner.de/galas2027/ergebnis\n`)
        .catch((e) => console.error('galas2027 Mail:', e.message));
    }
    back({ name, danke: '1' });
  });

  app.get('/galas2027/ergebnis', (req, res) => {
    if (!isOwner(req)) return res.redirect('/login?next=' + encodeURIComponent('/galas2027/ergebnis'));
    res.set('X-Robots-Tag', 'noindex');
    const E = db.eintraege;
    const leute = Object.keys(E).sort((a, b) => a.localeCompare(b, 'de'));
    const proLied = {};
    for (const n of leute) for (const id of E[n].lieder || []) if (LIED[id]) (proLied[id] ||= []).push(n);
    // Anmerkungen gehören zur Person – bei jedem ihrer Lieder mit Namen anzeigen
    const anm = (namen) => namen.filter((n) => E[n].notiz).map((n) => `<p class="anm"><b>${esc(n)}:</b> ${esc(E[n].notiz)}</p>`).join('');
    const rows = MUSICALS.map(([mid, titel, jahr, lieder]) => {
      const r = lieder.map((_, i) => `${mid}-${i + 1}`).filter((id) => proLied[id]).sort((a, b) => proLied[b].length - proLied[a].length)
        .map((id) => `<tr><td>${esc(LIED[id].titel)}${LIED[id].interpret ? `<div class="l">${esc(LIED[id].interpret)}</div>` : ''}</td><td class="n">${proLied[id].length}</td><td>${esc(proLied[id].join(', '))}</td><td>${anm(proLied[id])}</td></tr>`).join('');
      return r ? `<tr class="m"><td colspan="4">${esc(titel)} ${jahr}</td></tr>${r}` : '';
    }).join('');
    const frei = leute.flatMap((n) => (E[n].frei || []).map((f) => `<tr><td>${esc(f)}</td><td>${esc(n)}</td><td>${anm([n])}</td></tr>`)).join('');
    const notizen = leute.filter((n) => E[n].notiz && !(E[n].lieder || []).some((id) => LIED[id]) && !(E[n].frei || []).length).map((n) => `<p><b>${esc(n)}:</b> ${esc(E[n].notiz)}</p>`).join('');
    const fehlen = namensliste().filter((n) => !E[n]);
    const proPerson = leute.map((n) => `<tr><td class="n">${esc(n)}</td><td class="n">${(E[n].lieder || []).length + (E[n].frei || []).length}</td><td>${
      esc([...(E[n].lieder || []).filter((id) => LIED[id]).map((id) => LIED[id].titel), ...(E[n].frei || [])].join(', '))}</td><td>${anm([n])}</td></tr>`).join('');
    res.send(page('Musicalgala 2027 – Liedwünsche', `
<header><div class="wrap"><small>Musicalgala 2027 · nur für Martin</small><h1>Liedwünsche</h1>
<p>${leute.length} Einträge${fehlen.length ? ` · noch nicht eingetragen (${fehlen.length}): ${esc(fehlen.join(', '))}` : ''}</p></div></header>
<style>.anm{margin:0 0 .35em;font-size:.92em}.anm:last-child{margin:0}</style>
<main><h2>Nach Liedern</h2><div style="overflow-x:auto"><table><tr><th>Lied</th><th>Anzahl</th><th>Wer</th><th>Anmerkungen</th></tr>${rows || '<tr><td colspan="4">Noch keine Wünsche.</td></tr>'}</table></div>
${frei ? `<h2>Eigene Wünsche (nicht in der Liste)</h2><table><tr><th>Lied</th><th>Wer</th><th>Anmerkungen</th></tr>${frei}</table>` : ''}
${notizen ? '<h2>Anmerkungen ohne Lied</h2><div class="box">' + notizen + '</div>' : ''}
<h2>Nach Personen</h2><div style="overflow-x:auto"><table><tr><th>Name</th><th>Lieder</th><th>Wünsche</th><th>Anmerkungen</th></tr>${proPerson}</table></div>
<p><a href="/galas2027/ergebnis.csv">Liste als Excel-Datei (CSV) herunterladen</a></p></main>`));
  });

  // Liste „wer hat sich was gewünscht“ als CSV (Semikolon, UTF-8 mit BOM → öffnet direkt in Excel)
  app.get('/galas2027/ergebnis.csv', (req, res) => {
    if (!isOwner(req)) return res.redirect('/login?next=' + encodeURIComponent('/galas2027/ergebnis'));
    const E = db.eintraege;
    const q = (v) => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
    const zeilen = [['Name', 'Lied', 'Interpret', 'Musical', 'eigener Wunsch', 'Anmerkungen', 'eingetragen']];
    for (const n of Object.keys(E).sort((a, b) => a.localeCompare(b, 'de'))) {
      const t = new Date(E[n].t).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });
      const notiz = E[n].notiz || '';
      for (const id of E[n].lieder || []) if (LIED[id]) zeilen.push([n, LIED[id].titel, LIED[id].interpret, MTITEL[LIED[id].mid], '', notiz, t]);
      for (const f of E[n].frei || []) zeilen.push([n, f, '', '', 'ja', notiz, t]);
      if (!(E[n].lieder || []).length && !(E[n].frei || []).length) zeilen.push([n, '', '', '', '', notiz, t]);
    }
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="Musicalgala 2027 Liedwuensche.csv"');
    res.send('﻿' + zeilen.map((z) => z.map(q).join(';')).join('\r\n'));
  });
};
