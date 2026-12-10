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
    const lieder = (n) => (E[n].lieder || []).filter((id) => LIED[id]);
    const proLied = {};
    for (const n of leute) for (const id of lieder(n)) (proLied[id] ||= []).push(n);
    // Person mit ihrer Anmerkung direkt daneben – so sieht man sofort, von wem sie ist
    const person = (n) => `<div class="p"><span class="name">${esc(n)}</span>${E[n].notiz ? `<span class="notiz">${esc(E[n].notiz)}</span>` : ''}</div>`;
    const anz = (k, farbe = true) => `<div class="anz"><span class="${farbe && k > 1 ? 'mehr' : ''}" title="${k} ${k === 1 ? 'Wunsch' : 'Wünsche'}">${k}</span></div>`;
    const zeile = (titel, unter, namen) => `<div class="z"><div class="t"><b>${esc(titel)}</b>${unter ? `<span class="l">${esc(unter)}</span>` : ''}</div>${anz(namen.length)}<div class="wer">${namen.map(person).join('')}</div></div>`;
    const kopf = (a, b, c) => `<div class="z k"><div>${a}</div><div class="anz">${b}</div><div>${c}</div></div>`;

    let summeWuensche = 0;
    const musicals = MUSICALS.map(([mid, titel, jahr, ls]) => {
      const ids = ls.map((_, i) => `${mid}-${i + 1}`).filter((id) => proLied[id])
        .sort((a, b) => proLied[b].length - proLied[a].length || LIED[a].titel.localeCompare(LIED[b].titel, 'de'));
      if (!ids.length) return '';
      const w = ids.reduce((s, id) => s + proLied[id].length, 0);
      summeWuensche += w;
      return `<section class="karte"><h3>${esc(titel)} <span class="j">${jahr}</span><span class="info">${ids.length} ${ids.length === 1 ? 'Lied' : 'Lieder'} · ${w} ${w === 1 ? 'Wunsch' : 'Wünsche'}</span></h3>
${kopf('Lied', 'Anz.', 'Wer · Anmerkung')}${ids.map((id) => zeile(LIED[id].titel, LIED[id].interpret, proLied[id])).join('')}</section>`;
    }).join('');

    const freiMap = new Map();
    for (const n of leute) for (const f of E[n].frei || []) {
      const key = f.toLocaleLowerCase('de');
      if (!freiMap.has(key)) freiMap.set(key, { titel: f, namen: [] });
      freiMap.get(key).namen.push(n);
    }
    const frei = [...freiMap.values()].sort((a, b) => b.namen.length - a.namen.length || a.titel.localeCompare(b.titel, 'de'));
    summeWuensche += frei.reduce((s, f) => s + f.namen.length, 0);

    const ohneLied = leute.filter((n) => E[n].notiz && !lieder(n).length && !(E[n].frei || []).length);
    const fehlen = namensliste().filter((n) => !E[n]);
    const mehrfach = Object.values(proLied).filter((v) => v.length > 1).length;

    const proPerson = leute.map((n) => {
      const ls = [...lieder(n).map((id) => [LIED[id].titel, MTITEL[LIED[id].mid]]), ...(E[n].frei || []).map((f) => [f, 'eigener Wunsch'])];
      return `<div class="z pz"><div class="t"><b>${esc(n)}</b></div>${anz(ls.length, false)}<div class="wer">${
        ls.length ? `<div class="chips">${ls.map(([t, u]) => `<span class="chip" title="${esc(u)}">${esc(t)}<small>${esc(u)}</small></span>`).join('')}</div>` : '<span class="l">keine Lieder</span>'}${
        E[n].notiz ? `<span class="notiz">${esc(E[n].notiz)}</span>` : ''}</div></div>`;
    }).join('');

    const CSS_E = `
  .wrap,main{max-width:1060px}
  .kacheln{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
  .kachel{background:#25262d;border-radius:10px;padding:10px 16px;min-width:120px}
  .kachel b{display:block;font-size:26px;line-height:1.1;color:#fff}
  .kachel span{font-size:13px;color:#b9bcc4}
  details.fehlt{margin-top:14px;color:#d3d6dc;font-size:14px}
  details.fehlt summary{cursor:pointer;font-weight:600}
  details.fehlt .chips{margin-top:8px}
  details.fehlt .chip{background:#25262d;border-color:#3a3c45;color:#e6e7ea}
  nav.spr{position:sticky;top:0;z-index:3;background:#f6f7f9ee;backdrop-filter:blur(6px);padding:10px 0;border-bottom:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap}
  nav.spr a{font-size:14px;font-weight:600;color:var(--ink);text-decoration:none;background:#fff;border:1px solid var(--line);border-radius:99px;padding:5px 12px}
  nav.spr a:hover{border-color:var(--akz);color:var(--akz)}
  h2{scroll-margin-top:60px;margin-top:30px}
  h2 small{font-size:14px;font-weight:400;color:var(--mut);margin-left:6px}
  .karte{background:#fff;border:1px solid var(--line);border-radius:12px;margin-bottom:14px;overflow:hidden}
  .karte h3{margin:0;padding:12px 16px;font-size:17px;background:#16171c;color:#fff;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
  .karte h3 .j{color:#ff9cc4;font-weight:600}
  .karte h3 .info{margin-left:auto;font-size:13px;font-weight:400;color:#b9bcc4}
  .z{display:grid;grid-template-columns:minmax(0,5fr) 56px minmax(0,8fr);gap:0 14px;padding:11px 16px;border-top:1px solid #eef0f3;align-items:start}
  .z:nth-of-type(odd):not(.k){background:#fafbfc}
  .z.k{background:#f1f2f5;border-top:0;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);padding:7px 16px}
  .z .t b{display:block;font-weight:650;line-height:1.3}
  .z .t .l{display:block;margin-top:1px}
  .anz{text-align:center}
  .anz span{display:inline-block;min-width:28px;padding:2px 8px;border-radius:99px;background:#eef0f3;font-weight:700;font-size:14px}
  .anz span.mehr{background:var(--akz);color:#fff}
  .wer{display:flex;flex-direction:column;gap:6px;min-width:0}
  .p{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}
  .name{font-weight:500;white-space:nowrap;min-width:190px}
  .pz .name{min-width:0}
  .notiz{display:block;flex:1 1 260px;font-size:14px;line-height:1.4;color:#3d4048;background:#fbf3f6;border-left:3px solid var(--akz);border-radius:0 6px 6px 0;padding:4px 10px;white-space:pre-line;overflow-wrap:anywhere}
  .pz .notiz{flex:none;margin-top:2px}
  .chips{display:flex;flex-wrap:wrap;gap:6px}
  .chip{display:inline-flex;flex-direction:column;background:#fff;border:1px solid var(--line);border-radius:8px;padding:4px 10px;font-size:14px;line-height:1.25;font-weight:600}
  .chip small{font-weight:400;font-size:12px;color:var(--mut)}
  .leerz{padding:14px 16px;color:var(--mut)}
  .csv{display:inline-block;margin-top:18px;font-weight:600;color:var(--akz)}
  @media (max-width:640px){
    .z{grid-template-columns:minmax(0,1fr) 44px;gap:6px 10px;padding:11px 12px}
    .z .wer{grid-column:1/-1}
    .z.k{display:none}
    .karte h3 .info{margin-left:0;width:100%}
    .name{min-width:0}
    .z .wer{border-left:2px solid #e6e8ec;padding-left:10px}
    nav.spr{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
    nav.spr a{white-space:nowrap}
    h1{font-size:24px}
  }`;

    res.send(page('Musicalgala 2027 – Liedwünsche', `<style>${CSS_E}</style>
<header><div class="wrap"><small>Musicalgala 2027 · nur für Martin</small><h1>Liedwünsche</h1>
<div class="kacheln"><div class="kachel"><b>${leute.length}</b><span>Personen eingetragen</span></div>
<div class="kachel"><b>${summeWuensche}</b><span>Liedwünsche</span></div>
<div class="kachel"><b>${mehrfach}</b><span>Lieder mehrfach gewünscht</span></div>
<div class="kachel"><b>${fehlen.length}</b><span>fehlen noch</span></div></div>
${fehlen.length ? `<details class="fehlt"><summary>Noch nicht eingetragen (${fehlen.length})</summary><div class="chips">${fehlen.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div></details>` : ''}
</div></header>
<main><nav class="spr"><a href="#lieder">Nach Liedern</a>${frei.length ? '<a href="#eigene">Eigene Wünsche</a>' : ''}${ohneLied.length ? '<a href="#ohne">Anmerkungen ohne Lied</a>' : ''}<a href="#personen">Nach Personen</a><a href="/galas2027/ergebnis.csv">CSV ↓</a></nav>
<h2 id="lieder">Nach Liedern <small>sortiert nach Musical, darin nach Anzahl · <span style="color:var(--akz);font-weight:700">●</span> = mehrfach gewünscht</small></h2>
${musicals || '<div class="karte"><div class="leerz">Noch keine Wünsche.</div></div>'}
${frei.length ? `<h2 id="eigene">Eigene Wünsche <small>nicht in der Liederliste</small></h2><section class="karte">${kopf('Lied', 'Anz.', 'Wer · Anmerkung')}${frei.map((f) => zeile(f.titel, '', f.namen)).join('')}</section>` : ''}
${ohneLied.length ? `<h2 id="ohne">Anmerkungen ohne Lied</h2><section class="karte">${ohneLied.map((n) => `<div class="z pz"><div class="t"><b>${esc(n)}</b></div><div class="anz"></div><div class="wer"><span class="notiz">${esc(E[n].notiz)}</span></div></div>`).join('')}</section>` : ''}
<h2 id="personen">Nach Personen</h2><section class="karte">${kopf('Name', 'Anz.', 'Lieder · Anmerkung')}${proPerson || '<div class="leerz">Noch keine Einträge.</div>'}</section>
<a class="csv" href="/galas2027/ergebnis.csv">Liste als Excel-Datei (CSV) herunterladen</a></main>`));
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
