const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const nodemailer = require('nodemailer');
const sharp = require('sharp');
const { Readable } = require('stream');
// Ein Login für Martin über alle Tools (siehe owner-sso.js)
const { isOwner, ownerSso } = require('./owner-sso');
const { besucherIp } = require('./besucher-ip');

const app = express();
// Echte Besucher-IP (X-Real-IP auf Railway, CF-Connecting-IP nur im Notbetrieb) – siehe besucher-ip.js
// Nur noch HTTPS (HSTS, ein Jahr; nur www, keine Subdomains) – Sicherheitscheck 03.12.2026
app.use((req, res, next) => { if (process.env.RAILWAY_ENVIRONMENT) res.setHeader('Strict-Transport-Security', 'max-age=31536000'); next(); });
// Railway-Healthcheck: vor allen Weiterleitungen/Logins, damit ein kaputter Build nicht live geht
app.get('/healthz', (req, res) => res.type('text').send('ok'));
const PORT = process.env.PORT || 3000;

// --- Persistenter Speicher (Railway Volume) ---
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const NEWS_FILE = path.join(DATA_DIR, 'news.json');
const HIDDEN_EVENTS_FILE = path.join(DATA_DIR, 'hidden-events.json');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// --- News-Shoutbox (kurze Meldungen auf der Startseite) ---
function loadNews() {
  try {
    const raw = fs.readFileSync(NEWS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    saveNews([]);
    return [];
  }
}

function saveNews(list) {
  fs.writeFileSync(NEWS_FILE, JSON.stringify(list, null, 2));
}

// --- Kontakt-/Rechtliches-Einstellungen (Impressum, Datenschutz, Kontaktformular) ---
const DEFAULT_SETTINGS = {
  contactName: 'Martin Renner',
  street: 'Berliner Straße 26',
  zip: '74172',
  city: 'Neckarsulm',
  email: 'martin.renner@gmail.com',
  phone: '',
};

function loadSettings() {
  try {
    const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    saveSettings(DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

// Einmalige Übernahme (Sept. 2026): Telefonnummer fürs Impressum als zweiter schneller
// Kontaktweg nach § 5 DDG. Danach nur noch im Admin änderbar.
(function migratePhone() {
  const settings = loadSettings();
  if (settings.phoneInitialized) return;
  if (!settings.phone) settings.phone = '0178-5483836';
  settings.phoneInitialized = true;
  saveSettings(settings);
})();

// Einmalige Übernahme (Okt. 2026): Projektkarte "Voctails" verlinkt auf die neue Voctails-Seite.
(function migrateVoctailsLink() {
  const settings = loadSettings();
  if (settings.voctailsLinkInitialized) return;
  try {
    const projects = JSON.parse(fs.readFileSync(PROJECTS_FILE, 'utf8'));
    const p = projects.find((x) => x.id === 'voctails');
    if (p && (!p.link || p.link === '#')) p.link = '/voctails';
    if (p && /^Platzhaltertext/.test(p.info || '')) {
      p.info = 'A cappella in the Mix: Pop und Rock ganz ohne Instrumente, aber mit Beatbox – gemischter Chor aus Gochsen und Kochersteinsfeld, Gewinner des Grand Prix der Popchöre 2018.';
    }
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2));
  } catch {
    // Noch keine projects.json – dann greifen die DEFAULT_PROJECTS unten.
  }
  settings.voctailsLinkInitialized = true;
  saveSettings(settings);
})();

const DEFAULT_PROJECTS = [
  {
    id: 'martin-renner',
    icon: '👤',
    eyebrow: 'Über mich',
    title: 'Martin Renner',
    info: 'Kurzer Platzhaltertext über dich – wer du bist und was dich ausmacht.',
    link: '#',
    image: null,
    socials: [
      { label: 'Instagram', href: '#' },
      { label: 'LinkedIn', href: '#' },
    ],
  },
  {
    id: 'kreatief-musical',
    icon: '🎭',
    eyebrow: 'Projekt',
    title: 'Kreatief-Musical',
    info: 'Platzhaltertext: kurze Beschreibung des Projekts Kreatief-Musical.',
    link: '#',
    image: null,
    socials: [
      { label: 'Instagram', href: '#' },
      { label: 'Facebook', href: '#' },
    ],
  },
  {
    id: 'voctails',
    icon: '🎤',
    eyebrow: 'Projekt',
    title: 'Voctails',
    info: 'A cappella in the Mix: Pop und Rock ganz ohne Instrumente, aber mit Beatbox – gemischter Chor aus Gochsen und Kochersteinsfeld, Gewinner des Grand Prix der Popchöre 2018.',
    link: '/voctails',
    image: null,
    socials: [
      { label: 'Instagram', href: '#' },
      { label: 'YouTube', href: '#' },
    ],
  },
  {
    id: 'lauter-maenner',
    icon: '🎶',
    eyebrow: 'Projekt',
    title: 'Lauter Männer',
    info: 'Platzhaltertext: kurze Beschreibung des Projekts Lauter Männer.',
    link: '#',
    image: null,
    socials: [
      { label: 'Instagram', href: '#' },
      { label: 'Facebook', href: '#' },
    ],
  },
  {
    id: 'fruehstuecks-choerle',
    icon: '☀️',
    eyebrow: 'Projekt',
    title: 'Frühstücks-Chörle',
    info: 'Noten & Unterlagen für das Frühstückschörle findest du direkt hier.',
    link: '/choerle',
    image: null,
    socials: [{ label: 'Instagram', href: '#' }],
  },
  {
    id: 'veranstaltungstechnik',
    icon: '🎛️',
    eyebrow: 'Dienstleistung',
    title: 'Veranstaltungstechnik',
    info: 'Platzhaltertext: kurze Beschreibung des Angebots Veranstaltungstechnik.',
    link: '#',
    image: null,
    socials: [{ label: 'Instagram', href: '#' }],
  },
];

function loadProjects() {
  try {
    const raw = fs.readFileSync(PROJECTS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    saveProjects(DEFAULT_PROJECTS);
    return DEFAULT_PROJECTS;
  }
}

function saveProjects(list) {
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(list, null, 2));
}

// --- Bildvarianten für die Slideshow ---
// Aus jedem hochgeladenen Projektfoto werden verkleinerte WebP-Varianten erzeugt
// (<name>-w1600.webp usw.). Die Startseite wählt per srcset die passende Größe –
// scharf auf großen/Retina-Displays, trotzdem schlank auf dem Handy.
const IMAGE_WIDTHS = [960, 1600, 2560, 3840];
const MAX_IMAGE_WIDTH = 3840;

function variantName(filename, width) {
  return `${path.parse(filename).name}-w${width}.webp`;
}

// Alle vorhandenen Varianten eines Fotos (aufsteigend nach Breite).
function listVariantFiles(filename) {
  const prefix = `${path.parse(filename).name}-w`;
  let files = [];
  try {
    files = fs.readdirSync(UPLOADS_DIR);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.startsWith(prefix) && f.endsWith('.webp'))
    .map((f) => ({ file: f, width: parseInt(f.slice(prefix.length), 10) }))
    .filter((v) => Number.isFinite(v.width))
    .sort((a, b) => a.width - b.width);
}

async function createImageVariants(filename) {
  const src = path.join(UPLOADS_DIR, filename);
  const meta = await sharp(src).metadata();
  const rotated = meta.orientation && meta.orientation >= 5; // Hochkant laut EXIF -> Breite/Höhe vertauscht
  const origWidth = rotated ? meta.height : meta.width;
  const top = Math.min(origWidth, MAX_IMAGE_WIDTH);
  // Standardbreiten unterhalb des Originals + das Original selbst (max. 4K), nie hochskalieren.
  const widths = Array.from(new Set([...IMAGE_WIDTHS.filter((w) => w < top), top]));
  for (const w of widths) {
    const out = path.join(UPLOADS_DIR, variantName(filename, w));
    if (fs.existsSync(out)) continue;
    await sharp(src)
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 88, effort: 5 })
      .toFile(out);
  }
}

function imageVariants(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return [];
  return listVariantFiles(path.basename(imageUrl)).map((v) => ({ url: `/uploads/${v.file}`, width: v.width }));
}

function deleteUploadedImage(imageUrl) {
  if (!imageUrl) return;
  const filename = path.basename(imageUrl);
  for (const v of listVariantFiles(filename)) fs.unlink(path.join(UPLOADS_DIR, v.file), () => {});
  fs.unlink(path.join(UPLOADS_DIR, filename), () => {});
}

// Automatischer Bildausschnitt fürs Handy: sharp sucht per "attention"-Strategie den
// interessantesten Bereich (Gesichter/Hauttöne, Kontrast, Sättigung) für einen
// Hochkant-Zuschnitt. Ergebnis ist ein CSS-object-position-Wert ("x% y%").
async function computeAutoFocus(filename) {
  const W = 390;
  const H = 844;
  const { info } = await sharp(path.join(UPLOADS_DIR, filename))
    .rotate()
    .resize({ width: W, height: H, fit: 'cover', position: sharp.strategy.attention })
    .toBuffer({ resolveWithObject: true });
  const meta = await sharp(path.join(UPLOADS_DIR, filename)).metadata();
  const rotated = meta.orientation && meta.orientation >= 5;
  const ow = rotated ? meta.height : meta.width;
  const oh = rotated ? meta.width : meta.height;
  // cropOffsetLeft/Top (negativ) beziehen sich auf das skalierte Bild vor dem Zuschnitt;
  // umgerechnet in object-position-Prozent, damit der Browser denselben Ausschnitt zeigt.
  const scale = Math.max(W / ow, H / oh);
  const sw = Math.round(ow * scale);
  const sh = Math.round(oh * scale);
  const x = sw > W ? Math.round((-info.cropOffsetLeft / (sw - W)) * 100) : 50;
  const yRaw = sh > H ? Math.round((-info.cropOffsetTop / (sh - H)) * 100) : Math.round((info.attentionY / sh) * 100);
  const y = Math.min(85, Math.max(15, Number.isFinite(yRaw) ? yRaw : 50));
  return `${Math.min(100, Math.max(0, x))}% ${y}%`;
}

async function computeAutoFocusSafe(filename) {
  try {
    return await computeAutoFocus(filename);
  } catch (err) {
    console.error(`Bildfokus für ${filename} fehlgeschlagen:`, err.message);
    return null;
  }
}

async function createImageVariantsSafe(filename) {
  try {
    await createImageVariants(filename);
  } catch (err) {
    // Ohne Varianten zeigt die Startseite einfach das Original an.
    console.error(`Bildvarianten für ${filename} fehlgeschlagen:`, err.message);
  }
}

async function ensureAllImageVariants() {
  const projects = loadProjects();
  let changed = false;
  for (const p of projects) {
    // Bis Sept. 2026 wurde "50% 50%" als Standard gespeichert – das gilt jetzt als "automatisch".
    if (p.focus === '50% 50%') {
      p.focus = null;
      changed = true;
    }
    if (!p.image || !p.image.startsWith('/uploads/')) continue;
    const filename = path.basename(p.image);
    await createImageVariantsSafe(filename);
    if (!p.autoFocus) {
      p.autoFocus = await computeAutoFocusSafe(filename);
      changed = true;
    }
  }
  if (changed) {
    // Frisch laden, damit zwischenzeitliche Admin-Änderungen nicht überschrieben werden.
    const latest = loadProjects().map((p) => {
      const updated = projects.find((u) => u.id === p.id);
      return updated ? { ...p, focus: p.focus === '50% 50%' ? null : p.focus, autoFocus: p.autoFocus || updated.autoFocus } : p;
    });
    saveProjects(latest);
  }
}

// Bildfokus als "x% y%" (für CSS object-position), sonst null.
function parseFocus(value) {
  const m = String(value || '').trim().match(/^(\d{1,3})% (\d{1,3})%$/);
  if (!m || +m[1] > 100 || +m[2] > 100) return null;
  return `${+m[1]}% ${+m[2]}%`;
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || crypto.randomUUID().slice(0, 8);
}

// Ergänzt fehlendes "https://" bei Links, die sonst als relativer Pfad
// interpretiert würden (z. B. "www.instagram.com/..." -> "Cannot GET /...").
// Interne Pfade ("/choerle"), "#", "mailto:" und "tel:" bleiben unverändert.
function normalizeUrl(href) {
  const h = (href || '').trim();
  if (!h || h === '#') return h || '#';
  if (/^(https?:\/\/|mailto:|tel:|\/)/i.test(h)) return h;
  return 'https://' + h;
}

function parseSocials(text) {
  if (!text) return [];
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, href] = line.split('|').map((s) => (s || '').trim());
      return { label: label || 'Link', href: normalizeUrl(href) };
    });
}

function socialsToText(socials) {
  return (socials || []).map((s) => `${s.label}|${s.href}`).join('\n');
}

// --- Datei-Uploads (Fotos für Projekte) ---
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('Nur Bilddateien sind erlaubt.'));
  },
});

// --- Kamera-Tool: www.martinrenner.de/kameras (früher kameras.martinrenner.de) ---
// Eigener Railway-Dienst (Repo kamera-tool); hier nur durchgereicht. Steht vor
// den Body-Parsern, damit die Anfrage unverändert weitergeht.
const KAMERA_TOOL_URL = (process.env.KAMERA_TOOL_URL || '').replace(/\/+$/, '');
app.use('/kameras', async (req, res) => {
  // Ohne Schrägstrich am Ende stimmen die relativen Pfade der Seite nicht.
  if (/^\/kameras(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/kameras', '/kameras/'));
  if (!KAMERA_TOOL_URL) return res.status(503).send('Kamera-Tool ist nicht eingerichtet.');
  try {
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
    const headers = {};
    for (const name of ['content-type', 'cookie', 'user-agent', 'accept']) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
    // „Alle aus/an“ kann bei offline-Kameras einige Minuten dauern.
    ownerSso(req, headers, 'kameras');
    const upstream = await fetch(KAMERA_TOOL_URL + req.url, {
      method: req.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    res.status(upstream.status);
    for (const name of ['content-type', 'cache-control', 'location']) {
      const value = upstream.headers.get(name);
      if (value) res.set(name, value);
    }
    const cookies = upstream.headers.getSetCookie().map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/kameras'));
    if (cookies.length) res.set('set-cookie', cookies);
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    console.error('[kameras]', error.message);
    res.status(502).json({ error: 'Kamera-Tool nicht erreichbar.' });
  }
});

// --- LOKAL-Tool (Fördermittel LOK.26.0468): www.martinrenner.de/lokal ---
// Eigener Railway-Dienst (Repo lokal-tool); hier nur durchgereicht, vor den Body-Parsern.
const LOKAL_TOOL_URL = (process.env.LOKAL_TOOL_URL || '').replace(/\/+$/, '');
app.use('/lokal', async (req, res) => {
  if (/^\/lokal(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/lokal', '/lokal/'));
  if (!LOKAL_TOOL_URL) return res.status(503).send('LOKAL-Tool ist nicht eingerichtet.');
  try {
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
    const headers = {};
    for (const name of ['content-type', 'cookie', 'user-agent', 'accept']) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
    ownerSso(req, headers, 'lokal');
    const upstream = await fetch(LOKAL_TOOL_URL + req.url, {
      method: req.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(2 * 60 * 1000),
    });
    res.status(upstream.status);
    for (const name of ['content-type', 'content-disposition', 'cache-control', 'location']) {
      const value = upstream.headers.get(name);
      if (value) res.set(name, value);
    }
    const cookies = upstream.headers.getSetCookie().map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/lokal'));
    if (cookies.length) res.set('set-cookie', cookies);
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    console.error('[lokal]', error.message);
    res.status(502).json({ error: 'LOKAL-Tool nicht erreichbar.' });
  }
});

// --- Heizkurve (Wärmepumpe Berliner Straße 26): www.martinrenner.de/heizung ---
// Eigener Railway-Dienst (Repo heizkurve, Login mit APP_PASSWORD); hier nur durchgereicht, vor den Body-Parsern.
const HEIZKURVE_URL = (process.env.HEIZKURVE_URL || '').replace(/\/+$/, '');
app.use('/heizung', async (req, res) => {
  if (/^\/heizung(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/heizung', '/heizung/'));
  if (!HEIZKURVE_URL) return res.status(503).send('Heizkurve ist nicht eingerichtet.');
  try {
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
    const headers = {};
    for (const name of ['content-type', 'cookie', 'user-agent', 'accept']) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
    ownerSso(req, headers, 'heizung');
    const upstream = await fetch(HEIZKURVE_URL + req.url, {
      method: req.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(60 * 1000),
    });
    res.status(upstream.status);
    for (const name of ['content-type', 'content-disposition', 'cache-control', 'location', 'service-worker-allowed']) {
      const value = upstream.headers.get(name);
      if (value) res.set(name, value);
    }
    const cookies = upstream.headers.getSetCookie().map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/heizung'));
    if (cookies.length) res.set('set-cookie', cookies);
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    console.error('[heizung]', error.message);
    res.status(502).json({ error: 'Heizkurve nicht erreichbar.' });
  }
});

// --- Skript-Tool (Musical-Skripte schreiben): www.martinrenner.de/skript ---
// Eigener Railway-Dienst (Repo skript-tool); hier gestreamt durchgereicht (MP3-Uploads,
// Spulen im Player über Range-Anfragen), vor den Body-Parsern.
const SKRIPT_TOOL_URL = (process.env.SKRIPT_TOOL_URL || '').replace(/\/+$/, '');
app.use('/skript', (req, res) => {
  if (/^\/skript(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/skript', '/skript/'));
  if (!SKRIPT_TOOL_URL) return res.status(503).send('Skript-Tool ist nicht eingerichtet.');
  const target = new URL(SKRIPT_TOOL_URL + req.url);
  const headers = {};
  for (const name of ['content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'skript');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 5 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/skript'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[skript]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Skript-Tool nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

// --- Bühnen-Tool (Bühnenbild-Planung): www.martinrenner.de/buehne ---
// Eigener Railway-Dienst (Repo buehnen-tool); gestreamt durchgereicht (Bild-Uploads, JSON-Sicherungen),
// vor den Body-Parsern.
const BUEHNEN_TOOL_URL = (process.env.BUEHNEN_TOOL_URL || '').replace(/\/+$/, '');
app.use('/buehne', (req, res) => {
  if (/^\/buehne(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/buehne', '/buehne/'));
  if (!BUEHNEN_TOOL_URL) return res.status(503).send('Bühnen-Tool ist nicht eingerichtet.');
  const target = new URL(BUEHNEN_TOOL_URL + req.url);
  const headers = {};
  for (const name of ['content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'buehne');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 5 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/buehne'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[buehne]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Bühnen-Tool nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

// --- Licht-Tool (Lichtsteuerung Kreatief vom Handy): www.martinrenner.de/licht ---
// Eigener Railway-Dienst (Repo licht-tool, LICHT_CLOUD=1); Passwort prüft das Tool selbst. Braucht WebSocket
// (Bedienung + Brücke im Kreatief) → Upgrade-Weiterleitung unten bei httpServer.on('upgrade').
const LICHT_URL = (process.env.LICHT_URL || '').replace(/\/+$/, '');
const lichtKopf = (req) => {
  const headers = {};
  for (const name of ['content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since', 'origin']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-prefix'] = '/licht';
  headers['x-forwarded-for'] = besucherIp(req);
  headers['x-licht-client-ip'] = headers['x-forwarded-for']; // für die Login-Sperre je Gerät
  if (process.env.LICHT_PROXY_SECRET) headers['x-proxy-secret'] = process.env.LICHT_PROXY_SECRET; // nur über die Homepage, nicht direkt
  ownerSso(req, headers, 'licht'); // gilt auch für den WebSocket (Upgrade nutzt lichtKopf)
  return headers;
};
app.use('/licht', (req, res) => {
  if (!req.originalUrl.startsWith('/licht')) return res.redirect(301, '/licht' + req.originalUrl.slice(6)); // /LICHT → /licht (Cookie-Pfad)
  if (/^\/licht(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/licht', '/licht/'));
  if (!LICHT_URL) return res.status(503).send('Licht-Tool ist nicht eingerichtet.');
  const target = new URL(LICHT_URL + req.url);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers: lichtKopf(req), timeout: 30 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/licht'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[licht]', error.message);
    if (!res.headersSent) res.status(502).send('Licht-Tool nicht erreichbar.');
    else res.end();
  });
  res.on('close', () => { if (!res.writableFinished) upstream.destroy(); }); // Handy bricht ab → Verbindung zum Tool freigeben
  req.pipe(upstream);
});

// --- Programmheft-Tool (Programmhefte der Kreatief-Musicals): www.martinrenner.de/programmheft ---
// Eigener Railway-Dienst (Repo programmheft-tool); gestreamt durchgereicht (Bild-Uploads, JSON-Sicherungen),
// vor den Body-Parsern.
const PROGRAMMHEFT_TOOL_URL = (process.env.PROGRAMMHEFT_TOOL_URL || '').replace(/\/+$/, '');
app.use('/programmheft', (req, res) => {
  if (/^\/programmheft(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/programmheft', '/programmheft/'));
  if (!PROGRAMMHEFT_TOOL_URL) return res.status(503).send('Programmheft-Tool ist nicht eingerichtet.');
  const target = new URL(PROGRAMMHEFT_TOOL_URL + req.url);
  const headers = {};
  for (const name of ['content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'programmheft');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 5 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range', 'x-meldungen']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/programmheft'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[programmheft]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Programmheft-Tool nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

// --- Bewertungstool (Entwürfe per Swipe bewerten): www.martinrenner.de/bewertung ---
// Eigener Railway-Dienst (Repo bewertungstool); gestreamt durchgereicht (Uploads per bewertung push), vor den Body-Parsern.
const BEWERTUNG_URL = (process.env.BEWERTUNG_URL || '').replace(/\/+$/, '');
app.use('/bewertung', (req, res) => {
  if (/^\/bewertung(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/bewertung', '/bewertung/'));
  if (!BEWERTUNG_URL) return res.status(503).send('Bewertungstool ist nicht eingerichtet.');
  const target = new URL(BEWERTUNG_URL + req.url);
  const headers = {};
  for (const name of ['authorization', 'content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'bewertung');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 5 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range', 'x-meldungen']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/bewertung'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[bewertung]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Bewertungstool nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

// --- Tagebuch (diktiertes Tagebuch): www.martinrenner.de/tagebuch ---
// Eigener Railway-Dienst (Repo tagebuch); gestreamt durchgereicht (Audio-Uploads), vor den Body-Parsern.
const TAGEBUCH_URL = (process.env.TAGEBUCH_URL || '').replace(/\/+$/, '');
app.use('/tagebuch', (req, res) => {
  if (/^\/tagebuch(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/tagebuch', '/tagebuch/'));
  if (!TAGEBUCH_URL) return res.status(503).send('Tagebuch ist nicht eingerichtet.');
  const target = new URL(TAGEBUCH_URL + req.url);
  const headers = {};
  for (const name of ['content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'tagebuch');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 5 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/tagebuch'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[tagebuch]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Tagebuch nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

// --- Kalender-Tool (übersichtlicher Kalender): www.martinrenner.de/kalender ---
// Eigener Railway-Dienst (Repo kalender-tool); gestreamt durchgereicht (Mac-Helfer schickt Termine per POST /api/push), vor den Body-Parsern.
const KALENDER_URL = (process.env.KALENDER_URL || '').replace(/\/+$/, '');
app.use('/kalender', (req, res) => {
  if (/^\/kalender(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/kalender', '/kalender/'));
  if (!KALENDER_URL) return res.status(503).send('Kalender-Tool ist nicht eingerichtet.');
  const target = new URL(KALENDER_URL + req.url);
  const headers = {};
  for (const name of ['authorization', 'content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'kalender');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 2 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'cache-control', 'location', 'etag', 'last-modified']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/kalender'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[kalender]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Kalender-Tool nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

// --- Chor X Probentool (Übe-Tracks, Noten, Live-Anmerkungen für die Chöre von Chor X): www.martinrenner.de/chorx ---
// Eigener Railway-Dienst (Repo chorx-tool); gestreamt durchgereicht (Audio mit Range, Live-Anmerkungen per SSE), vor den Body-Parsern.
const CHORX_URL = (process.env.CHORX_URL || '').replace(/\/+$/, '');
app.use('/chorx', (req, res) => {
  if (/^\/chorx(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/chorx', '/chorx/'));
  if (!CHORX_URL) return res.status(503).send('Chor X Probentool ist nicht eingerichtet.');
  const target = new URL(CHORX_URL + req.url);
  const headers = {};
  // origin/sec-fetch-site: Chor X lehnt Schreibzugriffe von fremden Seiten ab; accept-encoding: Bibliotheken gezippt
  for (const name of ['authorization', 'content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'if-none-match', 'if-modified-since', 'range', 'origin', 'sec-fetch-site', 'accept-encoding']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  // Das Tool nimmt nur Anfragen mit diesem Schlüssel an; die echte Besucher-IP braucht es für die Passwort-Bremse
  headers['x-chorx-proxy'] = process.env.CHORX_PROXY_SECRET || '';
  headers['x-chorx-ip'] = besucherIp(req);
  ownerSso(req, headers, 'chorx');
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 0 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'cache-control', 'location', 'etag', 'last-modified', 'content-range', 'accept-ranges', 'content-disposition', 'content-security-policy', 'x-content-type-options', 'referrer-policy', 'x-frame-options', 'permissions-policy', 'content-encoding', 'vary']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/chorx'));
    res.writeHead(up.statusCode, out);
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    if (res.destroyed || req.destroyed) return; // Besucher hat abgebrochen (Tab zu, Download weg) – kein Fehler
    console.error('[chorx]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Chor X Probentool nicht erreichbar.' });
    else res.end();
  });
  // Bricht das Handy ab (Upload, Download, Live-Verbindung), auch die Verbindung zum Tool schließen
  req.on('close', () => { if (!req.complete) upstream.destroy(); });
  res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
  req.pipe(upstream);
});

// --- Lucy (Büro-Assistentin, Chat + Sprache): www.martinrenner.de/buero ---
// Eigener Railway-Dienst (Repo lucy); gestreamt durchgereicht (Chat-Antworten als Server-Sent Events, Audio-Uploads), vor den Body-Parsern.
const BUERO_URL = (process.env.BUERO_URL || '').replace(/\/+$/, '');
app.use('/buero', (req, res) => {
  if (/^\/buero(\?|$)/.test(req.originalUrl)) return res.redirect(301, req.originalUrl.replace('/buero', '/buero/'));
  if (!BUERO_URL) return res.status(503).send('Lucy ist nicht eingerichtet.');
  const target = new URL(BUERO_URL + req.url);
  const headers = {};
  for (const name of ['content-type', 'content-length', 'cookie', 'user-agent', 'accept', 'range', 'if-none-match', 'if-modified-since']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  ownerSso(req, headers, 'buero');
  headers['x-forwarded-proto'] = 'https';
  headers['x-forwarded-for'] = besucherIp(req);
  const client = target.protocol === 'https:' ? require('https') : require('http');
  const upstream = client.request(target, { method: req.method, headers, timeout: 10 * 60 * 1000 }, (up) => {
    const out = {};
    for (const name of ['content-type', 'content-length', 'content-disposition', 'cache-control', 'location', 'etag', 'last-modified', 'accept-ranges', 'content-range']) {
      if (up.headers[name]) out[name] = up.headers[name];
    }
    if (up.headers['set-cookie']) out['set-cookie'] = up.headers['set-cookie'].map((c) => c.replace(/;\s*Path=\/(?=;|$)/i, '; Path=/buero'));
    if (String(up.headers['content-type'] || '').startsWith('text/event-stream')) out['x-accel-buffering'] = 'no';
    res.writeHead(up.statusCode, out);
    if (res.flushHeaders) res.flushHeaders();
    up.pipe(res);
  });
  upstream.on('timeout', () => upstream.destroy(new Error('Zeitüberschreitung')));
  upstream.on('error', (error) => {
    console.error('[buero]', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Lucy nicht erreichbar.' });
    else res.end();
  });
  req.pipe(upstream);
});

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
// Dateinamen sind eindeutige UUIDs – ein neues Foto bekommt immer einen neuen Namen,
// daher dürfen Browser die Bilder lange zwischenspeichern.
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '365d', immutable: true }));

// --- Kreatief-Musicals: www.martinrenner.de/musicals (früher musicals.martinrenner.de) ---
// Passwortgeschützt (gemeinsames Passwort, Groß-/Kleinschreibung egal). Geschützt
// sind Seite, data.json und Vorschaubilder; Logo/Stern/CSS braucht die Login-Seite.
const MUSICALS_PAGE = path.join(__dirname, 'public', 'musicals', 'index.html');
const MUSICALS_COOKIE = 'musicals_auth';
const MUSICALS_COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const MUSICALS_PASSWORD = String(process.env.MUSICALS_PASSWORD || 'daskreatief').trim().toLowerCase();
const MUSICALS_TOKEN = crypto
  .createHash('sha256')
  .update(`musicals-v1:${MUSICALS_PASSWORD}:${process.env.CHOERLE_SECRET || ''}`)
  .digest('hex');
const MUSICALS_PUBLIC = new Set(['/musicals/musicals.css', '/musicals/kreatief_logo_weiss.png', '/musicals/kreatief_stern.svg']);
const musicalsFailedLogins = new Map();

function hasMusicalsAccess(req) {
  if (isOwner(req)) return true;
  const value = readCookie(req, MUSICALS_COOKIE);
  if (!value || value.length !== MUSICALS_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(MUSICALS_TOKEN));
}

function sendMusicalsLogin(res, error, status = 401) {
  res.status(status).set('Cache-Control', 'no-store').send(`<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>Kreatief-Musicals</title>
  <link rel="icon" href="/musicals/kreatief_stern.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/musicals/musicals.css">
  <style>
    .login { max-width: 360px; margin: 1.6rem auto 0; display: flex; flex-direction: column; gap: .7rem; }
    .login input { font: inherit; padding: .75rem 1rem; border-radius: var(--radius); border: 1px solid var(--line); background: var(--card); color: var(--text); text-align: center; }
    .login button { padding: .75rem 1rem; border: 0; border-radius: var(--radius); background: var(--pink); color: #fff; font-weight: 600; }
    .login button:hover { background: var(--pink-hell); }
    .login .err { color: var(--pink-hell); font-size: .95rem; }
    .hero { min-height: 100vh; }
  </style>
</head>
<body>
  <header class="hero">
    <div class="spot spot-a"></div>
    <div class="spot spot-b"></div>
    <div class="hero-inner">
      <img class="logo" src="/musicals/kreatief_logo_weiss.png" alt="Kreatief – Kultur im Unterland e.V." width="200" height="129">
      <h1>Kreatief-Musicals</h1>
      <p class="lead">Dieser Bereich ist nur für Kreatief-Mitglieder. Bitte gib das Passwort ein.</p>
      <form class="login" method="post" action="/musicals/login">
        <input type="password" name="password" placeholder="Passwort" aria-label="Passwort" autocomplete="current-password" autofocus required>
        <button type="submit">Weiter</button>
        ${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
      </form>
    </div>
  </header>
</body>
</html>`);
}

app.post('/musicals/login', (req, res) => {
  const ip = besucherIp(req);
  const now = Date.now();
  const attempts = (musicalsFailedLogins.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (attempts.length >= 10) return sendMusicalsLogin(res, 'Zu viele Versuche. Bitte in ein paar Minuten erneut probieren.', 429);
  if (String((req.body || {}).password || '').trim().toLowerCase() !== MUSICALS_PASSWORD) {
    attempts.push(now);
    musicalsFailedLogins.set(ip, attempts);
    return sendMusicalsLogin(res, 'Das Passwort stimmt leider nicht.');
  }
  musicalsFailedLogins.delete(ip);
  res.cookie(MUSICALS_COOKIE, MUSICALS_TOKEN, {
    maxAge: MUSICALS_COOKIE_MAX_AGE_MS,
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    path: '/',
  });
  res.redirect(303, '/musicals/');
});

app.use((req, res, next) => {
  // Alte Subdomain auf die Unterseite umleiten (falls sie noch hier ankommt).
  if (/^musicals\./i.test(req.hostname || '')) {
    const rest = req.path.startsWith('/musicals') ? req.originalUrl : '/musicals' + req.originalUrl;
    return res.redirect(301, 'https://www.martinrenner.de' + rest);
  }
  const isMusicalsPath = req.path === '/musicals' || req.path.startsWith('/musicals/');
  if (!isMusicalsPath) return next();
  if (MUSICALS_PUBLIC.has(req.path)) return next();
  if (!hasMusicalsAccess(req)) {
    if (req.method === 'GET' && (req.path === '/musicals' || req.path === '/musicals/' || req.path === '/musicals/index.html')) {
      return sendMusicalsLogin(res);
    }
    return res.status(401).set('Cache-Control', 'no-store').send('Bitte zuerst das Passwort eingeben.');
  }
  next();
});
app.get(['/musicals', '/musicals/'], (req, res) => res.sendFile(MUSICALS_PAGE));

// --- LOKAL-Landkarte: /lokal-map (statisch in public/lokal-map) ---
// Seit 10.12.2026 passwortgeschützt (gemeinsames Passwort, Groß-/Kleinschreibung egal).
// Geschützt sind Seite und daten.js; Cookie „lokalmap_auth“.
const LOKALMAP_COOKIE = 'lokalmap_auth';
const LOKALMAP_PASSWORD = String(process.env.LOKALMAP_PASSWORD || 'lokalintern').trim().toLowerCase();
const LOKALMAP_TOKEN = crypto
  .createHash('sha256')
  .update(`lokalmap-v1:${LOKALMAP_PASSWORD}:${process.env.CHOERLE_SECRET || ''}`)
  .digest('hex');
const lokalmapFailedLogins = new Map();

function hasLokalmapAccess(req) {
  // Test 10.12.2026: auch der Besitzer muss das Passwort eingeben (früher: if (isOwner(req)) return true;)
  const value = readCookie(req, LOKALMAP_COOKIE);
  if (!value || value.length !== LOKALMAP_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(LOKALMAP_TOKEN));
}

function sendLokalmapLogin(res, error, status = 401) {
  res.status(status).set('Cache-Control', 'no-store').send(`<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>LOKAL-Landkarte</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: system-ui, -apple-system, sans-serif; background: #f4f1ea; color: #1d2b2f; }
    .box { max-width: 340px; width: 100%; padding: 2rem 1.5rem; text-align: center; }
    h1 { font-size: 1.5rem; margin: 0 0 .5rem; }
    p { margin: 0 0 1.2rem; color: #4a5a5e; }
    form { display: flex; flex-direction: column; gap: .7rem; }
    input { font: inherit; padding: .75rem 1rem; border-radius: 10px; border: 1px solid #c9c3b6; background: #fff; text-align: center; }
    button { font: inherit; padding: .75rem 1rem; border: 0; border-radius: 10px; background: #0f6b6f; color: #fff; font-weight: 600; cursor: pointer; }
    .err { color: #b4441f; font-size: .95rem; margin: 0; }
  </style>
</head>
<body>
  <div class="box">
    <h1>LOKAL-Landkarte</h1>
    <p>Bitte gib das Passwort ein.</p>
    <form method="post" action="/lokal-map/login">
      <input type="password" name="password" placeholder="Passwort" aria-label="Passwort" autocomplete="current-password" autofocus required>
      <button type="submit">Weiter</button>
      ${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
    </form>
  </div>
</body>
</html>`);
}

app.post('/lokal-map/login', (req, res) => {
  const ip = besucherIp(req);
  const now = Date.now();
  const attempts = (lokalmapFailedLogins.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (attempts.length >= 10) return sendLokalmapLogin(res, 'Zu viele Versuche. Bitte in ein paar Minuten erneut probieren.', 429);
  if (String((req.body || {}).password || '').trim().toLowerCase() !== LOKALMAP_PASSWORD) {
    attempts.push(now);
    lokalmapFailedLogins.set(ip, attempts);
    return sendLokalmapLogin(res, 'Das Passwort stimmt leider nicht.');
  }
  lokalmapFailedLogins.delete(ip);
  res.cookie(LOKALMAP_COOKIE, LOKALMAP_TOKEN, {
    maxAge: 365 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    path: '/',
  });
  res.redirect(303, '/lokal-map/');
});

app.use((req, res, next) => {
  // Klein schreiben: Express-Routen ignorieren Groß-/Kleinschreibung (/LOKAL-MAP/… darf die Sperre nicht umgehen)
  const lp = req.path.toLowerCase();
  const isLokalmapPath = lp === '/lokal-map' || lp.startsWith('/lokal-map/');
  // Nicht auffindbar: Suchmaschinen sollen nichts unter /lokal-map aufnehmen (auch Login-Seite, Fotos, API)
  if (isLokalmapPath) res.set('X-Robots-Tag', 'noindex, nofollow, noarchive, noimageindex');
  if (!isLokalmapPath || hasLokalmapAccess(req)) return next();
  if (req.method === 'GET' && (req.path === '/lokal-map' || req.path === '/lokal-map/' || req.path === '/lokal-map/index.html')) {
    return sendLokalmapLogin(res);
  }
  return res.status(401).set('Cache-Control', 'no-store').send('Bitte zuerst das Passwort eingeben.');
});

// --- Ticketing-Statistik: /ticketing (statisch in public/ticketing, seit 16.12.2026) ---
// Ticketverkauf der Kreatief-Musicals im Abstand zur Derniere. Repo ist öffentlich:
// Passwort (TICKETING_PASSWORD) und Zahlen (TICKETING_DATEN, JSON) nur als Railway-Variablen.
const TICKETING_COOKIE = 'ticketing_auth';
const TICKETING_PASSWORD = String(process.env.TICKETING_PASSWORD || '').trim();
const TICKETING_TOKEN = crypto
  .createHash('sha256')
  .update(`ticketing-v1:${TICKETING_PASSWORD}:${process.env.CHOERLE_SECRET || ''}`)
  .digest('hex');
const ticketingFailedLogins = new Map();

function hasTicketingAccess(req) {
  if (!TICKETING_PASSWORD) return false;
  const value = readCookie(req, TICKETING_COOKIE);
  if (!value || value.length !== TICKETING_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(TICKETING_TOKEN));
}

function sendTicketingLogin(res, error, status = 401) {
  res.status(status).set('Cache-Control', 'no-store').send(`<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>Ticketverkauf</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: system-ui, -apple-system, sans-serif; background: #1a0f1f; color: #fff; }
    .box { max-width: 340px; width: 100%; padding: 2rem 1.5rem; text-align: center; }
    h1 { font-size: 1.5rem; margin: 0 0 .5rem; }
    p { margin: 0 0 1.2rem; color: #b9a9c9; }
    form { display: flex; flex-direction: column; gap: .7rem; }
    input { font: inherit; font-size: 16px; padding: .75rem 1rem; border-radius: 10px; border: 1px solid #3a2a42; background: #24162a; color: #fff; text-align: center; }
    button { font: inherit; padding: .75rem 1rem; border: 0; border-radius: 10px; background: #ff8fa3; color: #1a0f1f; font-weight: 600; cursor: pointer; }
    .err { color: #ff8fa3; font-size: .95rem; margin: 0; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Ticketverkauf</h1>
    <p>Bitte gib das Passwort ein.</p>
    <form method="post" action="/ticketing/login">
      <input type="password" name="password" placeholder="Passwort" aria-label="Passwort" autocomplete="current-password" autofocus required>
      <button type="submit">Weiter</button>
      ${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
    </form>
  </div>
</body>
</html>`);
}

app.post('/ticketing/login', (req, res) => {
  const ip = besucherIp(req);
  const now = Date.now();
  const attempts = (ticketingFailedLogins.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (attempts.length >= 10) return sendTicketingLogin(res, 'Zu viele Versuche. Bitte in ein paar Minuten erneut probieren.', 429);
  if (!TICKETING_PASSWORD || String((req.body || {}).password || '').trim() !== TICKETING_PASSWORD) {
    attempts.push(now);
    ticketingFailedLogins.set(ip, attempts);
    return sendTicketingLogin(res, 'Das Passwort stimmt leider nicht.');
  }
  ticketingFailedLogins.delete(ip);
  res.cookie(TICKETING_COOKIE, TICKETING_TOKEN, {
    maxAge: 365 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    path: '/',
  });
  res.redirect(303, '/ticketing/');
});

app.use((req, res, next) => {
  // Klein schreiben: Express-Routen ignorieren Groß-/Kleinschreibung
  const lp = req.path.toLowerCase();
  const isTicketingPath = lp === '/ticketing' || lp.startsWith('/ticketing/');
  if (!isTicketingPath) return next();
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive, noimageindex');
  if (hasTicketingAccess(req)) return next();
  if (req.method === 'GET' && (lp === '/ticketing' || lp === '/ticketing/' || lp === '/ticketing/index.html')) {
    return sendTicketingLogin(res);
  }
  return res.status(401).set('Cache-Control', 'no-store').send('Bitte zuerst das Passwort eingeben.');
});

app.get('/ticketing/daten.json', (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(JSON.parse(process.env.TICKETING_DATEN || '{"shows":[],"abende":[]}'));
  } catch (e) {
    res.status(500).json({ error: 'TICKETING_DATEN ist kein gültiges JSON' });
  }
});

// Live-Zahlen der kommenden Musical-Shows aus der öffentlichen Kreatief-API (wie im Office-Tool:
// verkauft = Kontingent der Location − freie Plätze). Tagesstand je Musical in DATA_DIR/ticketing-verlauf.json,
// daraus wächst die Kurve (einmal pro Stunde und bei jedem Aufruf, höchstens alle 10 Minuten).
const TICKETING_API = 'https://api.kreatief-neckarsulm.de';
const TICKETING_VERLAUF_FILE = path.join(DATA_DIR, 'ticketing-verlauf.json');
let ticketingLive = { at: 0, data: null };
const ticketingLocations = new Map();
const berlinDay = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

async function ticketingFetchJson(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Kreatief-API ${r.status}`);
  return r.json();
}

async function ticketingLoadLive(force) {
  if (!force && ticketingLive.data && Date.now() - ticketingLive.at < 10 * 60 * 1000) return ticketingLive.data;
  const list = await ticketingFetchJson(`${TICKETING_API}/frontend/veranstaltung/list-items`);
  const groups = new Map();
  for (const e of Array.isArray(list) ? list : []) {
    if (!e.musical || e.cancelledReason || !e.date || !Number.isFinite(e.remainingTickets)) continue;
    let loc = ticketingLocations.get(e.location);
    if (!loc || Date.now() - loc.at > 6 * 3600 * 1000) {
      loc = { at: Date.now(), data: await ticketingFetchJson(`${TICKETING_API}/common/location/${e.location}`) };
      ticketingLocations.set(e.location, loc);
    }
    const cap = (e.seating ? loc.data.numTicketsSeats : loc.data.numTicketsNoSeats) || 0;
    const key = String(e.eventGroup || 'ohne');
    if (!groups.has(key)) groups.set(key, { group: key, name: String(e.name || '').split(/ [–-] /)[0], shows: [] });
    groups.get(key).shows.push({
      id: e.id, name: String(e.name || ''), date: berlinDay(e.date), cap,
      frei: e.remainingTickets, sold: Math.max(0, cap - e.remainingTickets),
    });
  }
  const musicals = [...groups.values()].map((g) => {
    g.shows.sort((a, b) => a.date.localeCompare(b.date));
    return {
      ...g, premiere: g.shows[0].date, derniere: g.shows[g.shows.length - 1].date,
      sold: g.shows.reduce((s, x) => s + x.sold, 0), cap: g.shows.reduce((s, x) => s + x.cap, 0),
    };
  });
  // Tagesstand speichern
  let verlauf = {};
  try { verlauf = JSON.parse(fs.readFileSync(TICKETING_VERLAUF_FILE, 'utf8')); } catch (e) { verlauf = {}; }
  const heute = berlinDay(Date.now());
  for (const m of musicals) {
    const v = verlauf[m.group] || (verlauf[m.group] = { name: m.name, tage: {} });
    v.name = m.name; v.premiere = m.premiere; v.derniere = m.derniere;
    v.tage[heute] = m.sold;
    // erster Stand des Tages (Tageszuwachs = Start morgen − Start heute, damit späte Abendkäufe im richtigen Tag landen)
    const st = v.start || (v.start = {});
    if (st[heute] === undefined) st[heute] = m.sold;
    // je Show (Schlüssel Datum#ID) – damit lassen sich z. B. die Rabatt-Shows getrennt verfolgen
    const proShow = Object.fromEntries(m.shows.map((s) => [`${s.date}#${s.id}`, s.sold]));
    (v.showTage || (v.showTage = {}))[heute] = proShow;
    const sst = v.showStart || (v.showStart = {});
    if (sst[heute] === undefined) sst[heute] = proShow;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(TICKETING_VERLAUF_FILE, JSON.stringify(verlauf, null, 1));
  } catch (e) { console.error('[Ticketing] Verlauf speichern:', e.message); }
  for (const m of musicals) {
    m.verlauf = Object.entries(verlauf[m.group].tage).map(([d, n]) => ({ d, n })).sort((a, b) => a.d.localeCompare(b.d));
    const v = verlauf[m.group];
    m.start = v.start || {};
    m.showTage = v.showTage || {};
    m.showStart = v.showStart || {};
  }
  ticketingLive = { at: Date.now(), data: { stand: new Date().toISOString(), musicals } };
  return ticketingLive.data;
}

setTimeout(() => ticketingLoadLive(true).catch((e) => console.error('[Ticketing]', e.message)), 20 * 1000);
setInterval(() => ticketingLoadLive(true).catch((e) => console.error('[Ticketing]', e.message)), 60 * 60 * 1000);

app.get('/ticketing/live.json', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await ticketingLoadLive(false));
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// Werbung neben Verkauf (seit 16.12.2026): Tageszahlen der Meta-Kampagnen (Name passt zu META_KAMPAGNEN_FILTER,
// Standard „Album“) aus der Marketing API, nur lesen (ads_read). Token META_ADS_TOKEN läuft ab – dann zeigt die Seite den Fehler.
const META_ADS_KONTO = process.env.META_ADS_KONTO || 'act_237409749';
const META_ADS_SEIT = process.env.META_ADS_SEIT || '2026-12-01';
let ticketingWerbung = { at: 0, data: null };

async function ticketingLoadWerbung() {
  if (ticketingWerbung.data && Date.now() - ticketingWerbung.at < 60 * 60 * 1000) return ticketingWerbung.data;
  const token = process.env.META_ADS_TOKEN;
  if (!token) return { fehler: 'META_ADS_TOKEN fehlt auf Railway', tage: [], kampagnen: [] };
  const filter = new RegExp(process.env.META_KAMPAGNEN_FILTER || 'Album', 'i');
  const params = new URLSearchParams({
    level: 'campaign', time_increment: '1', limit: '500',
    time_range: JSON.stringify({ since: META_ADS_SEIT, until: berlinDay(Date.now()) }),
    fields: 'campaign_id,campaign_name,spend,impressions,reach,inline_link_clicks,actions',
    access_token: token,
  });
  const rows = [];
  let url = `https://graph.facebook.com/v27.0/${META_ADS_KONTO}/insights?${params}`;
  for (let i = 0; url && i < 10; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    if (j.error) throw new Error(`Meta: ${j.error.message}`);
    rows.push(...(j.data || []));
    url = j.paging && j.paging.next;
  }
  const tage = new Map();
  const kampagnen = new Map();
  for (const x of rows) {
    if (!filter.test(x.campaign_name || '')) continue;
    const lpv = Number((x.actions || []).find((a) => a.action_type === 'landing_page_view')?.value || 0);
    const t = tage.get(x.date_start) || { d: x.date_start, euro: 0, impressionen: 0, reichweite: 0, klicks: 0, lpv: 0 };
    t.euro += Number(x.spend || 0); t.impressionen += Number(x.impressions || 0);
    t.reichweite += Number(x.reach || 0); t.klicks += Number(x.inline_link_clicks || 0); t.lpv += lpv;
    tage.set(x.date_start, t);
    const k = kampagnen.get(x.campaign_id) || { name: x.campaign_name, von: x.date_start, bis: x.date_start, euro: 0, klicks: 0, lpv: 0 };
    k.euro += Number(x.spend || 0); k.klicks += Number(x.inline_link_clicks || 0); k.lpv += lpv;
    if (x.date_start < k.von) k.von = x.date_start;
    if (x.date_start > k.bis) k.bis = x.date_start;
    kampagnen.set(x.campaign_id, k);
  }
  ticketingWerbung = {
    at: Date.now(),
    data: { stand: new Date().toISOString(), tage: [...tage.values()].sort((a, b) => a.d.localeCompare(b.d)), kampagnen: [...kampagnen.values()] },
  };
  return ticketingWerbung.data;
}

app.get('/ticketing/werbung.json', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await ticketingLoadWerbung());
  } catch (e) {
    // letzten guten Stand weiter zeigen und den Fehler 10 Minuten merken, damit nicht jeder Aufruf Meta trifft
    const alt = ticketingWerbung.data && !ticketingWerbung.data.fehler ? ticketingWerbung.data : { tage: [], kampagnen: [] };
    ticketingWerbung = { at: Date.now() - 50 * 60 * 1000, data: { ...alt, fehler: e.message } };
    res.json(ticketingWerbung.data);
  }
});

// --- LOKAL-Landkarte: Ansprechpartner selbst eintragen (seit 10.12.2026) ---
// Jeder mit dem Karten-Passwort kann bei einem Akteur Ansprechpartner eintragen (Foto, Name, Position, E-Mail).
// Bearbeiten/Löschen nur mit dem geheimen Schlüssel, den der Browser beim Eintragen bekommt, oder als Besitzer (Martin).
// Daten: DATA_DIR/lokalmap-kontakte.json, Fotos DATA_DIR/lokalmap-fotos/<id>.jpg (600 × 600).
const LOKALMAP_KONTAKTE_FILE = path.join(DATA_DIR, 'lokalmap-kontakte.json');
const LOKALMAP_FOTOS_DIR = path.join(DATA_DIR, 'lokalmap-fotos');
fs.mkdirSync(LOKALMAP_FOTOS_DIR, { recursive: true });
const lokalmapUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1, fields: 10 } });
const lokalmapEinFoto = (req, res, next) => lokalmapUpload.single('foto')(req, res, (err) => {
  if (err) return res.status(400).json({ fehler: err.code === 'LIMIT_FILE_SIZE' ? 'Das Foto ist zu groß (höchstens 6 MB).' : 'Die Angaben ließen sich nicht lesen.' });
  next();
});
const lokalmapSchreibVersuche = new Map();
let lokalmapAkteurIds = null;

function lokalmapAkteure() {
  if (!lokalmapAkteurIds) {
    try {
      const js = fs.readFileSync(path.join(__dirname, 'public', 'lokal-map', 'daten.js'), 'utf8');
      const daten = JSON.parse(js.slice(js.indexOf('{'), js.lastIndexOf('}') + 1));
      lokalmapAkteurIds = new Set(daten.akteure.map((a) => a.id).filter(Boolean));
    } catch (e) {
      console.error('LOKAL-Karte: daten.js nicht lesbar', e.message);
      return new Set(); // nicht merken, beim nächsten Mal neu versuchen
    }
  }
  return lokalmapAkteurIds;
}
function ladeLokalmapKontakte() {
  try { return JSON.parse(fs.readFileSync(LOKALMAP_KONTAKTE_FILE, 'utf8')); } catch { return []; }
}
function speichereLokalmapKontakte(liste) {
  const tmp = LOKALMAP_KONTAKTE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(liste, null, 1));
  fs.renameSync(tmp, LOKALMAP_KONTAKTE_FILE);
}
const lokalmapHash = (s) => crypto.createHash('sha256').update(String(s || '')).digest('hex');
function lokalmapDarf(req, eintrag) {
  if (isOwner(req)) return true;
  const key = String(req.get('x-edit-key') || '');
  if (!key || !eintrag.keyHash) return false;
  const a = Buffer.from(lokalmapHash(key)), b = Buffer.from(eintrag.keyHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function lokalmapText(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function lokalmapFelder(body) {
  const name = lokalmapText(body.name, 80);
  const rolle = lokalmapText(body.rolle, 80);
  const mail = lokalmapText(body.mail, 120);
  if (!name) return { fehler: 'Bitte einen Namen eintragen.' };
  if (mail && !/^[^\s@<>"'()]+@[^\s@<>"'()]+\.[a-z]{2,}$/i.test(mail)) return { fehler: 'Die E-Mail-Adresse sieht nicht richtig aus.' };
  return { name, rolle, mail };
}
async function lokalmapFoto(file, id) {
  if (!file) return false;
  await sharp(file.buffer, { limitInputPixels: 40e6 }).rotate().resize(600, 600, { fit: 'cover', position: 'attention' }).jpeg({ quality: 82, mozjpeg: true })
    .toFile(path.join(LOKALMAP_FOTOS_DIR, `${id}.jpg`));
  return true;
}
function lokalmapBremse(req, res, next) {
  const ip = besucherIp(req), now = Date.now();
  const liste = (lokalmapSchreibVersuche.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
  if (liste.length >= 40) return res.status(429).json({ fehler: 'Zu viele Änderungen. Bitte später noch einmal versuchen.' });
  liste.push(now); lokalmapSchreibVersuche.set(ip, liste);
  next();
}
function lokalmapOeffentlich(k) {
  return { id: k.id, akteur: k.akteur, name: k.name, rolle: k.rolle, mail: k.mail, foto: k.foto ? `api/foto/${k.id}.jpg?v=${k.fotoV || 1}` : '' };
}

app.get('/lokal-map/api/kontakte', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ admin: isOwner(req), kontakte: ladeLokalmapKontakte().map(lokalmapOeffentlich) });
});

app.get('/lokal-map/api/foto/:datei', (req, res) => {
  const m = /^([a-f0-9]{16})\.jpg$/.exec(req.params.datei);
  if (!m) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=86400');
  res.sendFile(path.join(LOKALMAP_FOTOS_DIR, `${m[1]}.jpg`), (err) => { if (err && !res.headersSent) res.status(404).end(); });
});

app.post('/lokal-map/api/kontakte', lokalmapBremse, lokalmapEinFoto, async (req, res) => {
  try {
    const akteur = String((req.body || {}).akteur || '');
    if (!lokalmapAkteure().has(akteur)) return res.status(400).json({ fehler: 'Unbekanntes Projekt.' });
    const f = lokalmapFelder(req.body || {});
    if (f.fehler) return res.status(400).json(f);
    const voll = () => ladeLokalmapKontakte().filter((k) => k.akteur === akteur).length >= 8;
    const vollFehler = { fehler: 'Bei diesem Projekt stehen schon acht Ansprechpartner.' };
    if (voll()) return res.status(400).json(vollFehler);
    const id = crypto.randomBytes(8).toString('hex');
    const key = crypto.randomBytes(24).toString('hex');
    const foto = await lokalmapFoto(req.file, id);
    // Erst nach dem (asynchronen) Foto frisch laden und sofort speichern – sonst überschreiben sich gleichzeitige Einträge
    if (voll()) { fs.rm(path.join(LOKALMAP_FOTOS_DIR, `${id}.jpg`), { force: true }, () => {}); return res.status(400).json(vollFehler); }
    const liste = ladeLokalmapKontakte();
    const eintrag = { id, akteur, ...f, foto, fotoV: 1, keyHash: lokalmapHash(key), erstellt: new Date().toISOString() };
    liste.push(eintrag);
    speichereLokalmapKontakte(liste);
    res.json({ ok: true, key, kontakt: lokalmapOeffentlich(eintrag) });
  } catch (e) {
    console.error('LOKAL-Karte Kontakt anlegen:', e.message);
    res.status(400).json({ fehler: 'Das Foto ließ sich nicht verarbeiten. Bitte ein JPG oder PNG nehmen.' });
  }
});

app.put('/lokal-map/api/kontakte/:id', lokalmapBremse, lokalmapEinFoto, async (req, res) => {
  try {
    const vorher = ladeLokalmapKontakte().find((k) => k.id === req.params.id);
    if (!vorher) return res.status(404).json({ fehler: 'Eintrag nicht gefunden.' });
    if (!lokalmapDarf(req, vorher)) return res.status(403).json({ fehler: 'Diesen Eintrag kann nur ändern, wer ihn angelegt hat.' });
    const f = lokalmapFelder(req.body || {});
    if (f.fehler) return res.status(400).json(f);
    const neuesFoto = req.file ? await lokalmapFoto(req.file, vorher.id) : false;
    // nach dem Foto frisch laden, ändern und sofort speichern
    const liste = ladeLokalmapKontakte();
    const eintrag = liste.find((k) => k.id === req.params.id);
    if (!eintrag) return res.status(404).json({ fehler: 'Eintrag nicht gefunden.' });
    Object.assign(eintrag, f, { geaendert: new Date().toISOString() });
    if (neuesFoto) { eintrag.foto = true; eintrag.fotoV = (eintrag.fotoV || 1) + 1; }
    if ((req.body || {}).fotoWeg === '1' && !req.file) {
      eintrag.foto = false;
      fs.rm(path.join(LOKALMAP_FOTOS_DIR, `${eintrag.id}.jpg`), { force: true }, () => {});
    }
    speichereLokalmapKontakte(liste);
    res.json({ ok: true, kontakt: lokalmapOeffentlich(eintrag) });
  } catch (e) {
    console.error('LOKAL-Karte Kontakt ändern:', e.message);
    res.status(400).json({ fehler: 'Das Foto ließ sich nicht verarbeiten. Bitte ein JPG oder PNG nehmen.' });
  }
});

app.delete('/lokal-map/api/kontakte/:id', lokalmapBremse, (req, res) => {
  const liste = ladeLokalmapKontakte();
  const eintrag = liste.find((k) => k.id === req.params.id);
  if (!eintrag) return res.status(404).json({ fehler: 'Eintrag nicht gefunden.' });
  if (!lokalmapDarf(req, eintrag)) return res.status(403).json({ fehler: 'Diesen Eintrag kann nur löschen, wer ihn angelegt hat.' });
  speichereLokalmapKontakte(liste.filter((k) => k.id !== eintrag.id));
  fs.rm(path.join(LOKALMAP_FOTOS_DIR, `${eintrag.id}.jpg`), { force: true }, () => {});
  res.json({ ok: true });
});

// --- Voctails: www.martinrenner.de/voctails, auch über voctails.martinrenner.de und (www.)voctails.de ---
const VOCTAILS_PAGE = path.join(__dirname, 'public', 'voctails', 'index.html');
// Alte Jimdo-Adressen, damit bestehende Links auf voctails.de weiter funktionieren.
const VOCTAILS_OLD_PATHS = {
  '/konzerte': '/#konzerte',
  '/videos': '/#videos',
  '/kontakt': '/#kontakt',
  '/about': 'https://www.martinrenner.de/impressum.html',
  '/sitemap': '/',
  '/intern': '/voctails/intern/',
};

function isVoctailsHost(req) {
  const host = req.hostname || '';
  return /^voctails\./i.test(host) || /^(www\.)?voctails\.de$/i.test(host);
}

app.use((req, res, next) => {
  if (!isVoctailsHost(req)) return next();
  if (req.path === '/' || req.path === '/index.html' || req.path === '/voctails' || req.path === '/voctails/') {
    return res.sendFile(VOCTAILS_PAGE);
  }
  const old = VOCTAILS_OLD_PATHS[req.path.replace(/\/+$/, '')];
  if (old) return res.redirect(301, old);
  // Bilder/Skripte der Seite, Formular-APIs und Rechtstexte laufen über denselben Server.
  if (req.path.startsWith('/voctails/') || req.path.startsWith('/api/') || req.path.startsWith('/vendor/pdfjs/') ||
      req.path === '/impressum.html' || req.path === '/datenschutz.html') return next();
  return res.redirect(301, 'https://www.martinrenner.de' + req.originalUrl);
});
// --- Aufgekratzt-Seite: Passwortsperre (seit 16.12.2026, bis zur Freigabe) ---
// Gilt für /aufgekratzt/… und die Startseite von aufgekratzt.com. Repo ist öffentlich:
// Passwort nur als Railway-Variable AUFGEKRATZT_PASSWORD (ohne Variable bleibt die Seite zu). Groß-/Kleinschreibung egal.
const AUFGEKRATZT_COOKIE = 'aufgekratzt_auth';
const AUFGEKRATZT_PASSWORD = String(process.env.AUFGEKRATZT_PASSWORD || '').trim().toLowerCase();
const AUFGEKRATZT_TOKEN = crypto.createHash('sha256')
  .update(`aufgekratzt-v1:${AUFGEKRATZT_PASSWORD}:${process.env.CHOERLE_SECRET || ''}`).digest('hex');
const aufgekratztFailedLogins = new Map();
// Fehlversuche nach zehn Minuten vergessen (so steht es in der Datenschutzerklärung)
setInterval(() => {
  const grenze = Date.now() - 10 * 60 * 1000;
  for (const [ip, liste] of aufgekratztFailedLogins) if (liste.every((t) => t < grenze)) aufgekratztFailedLogins.delete(ip);
}, 60 * 1000).unref();
function hasAufgekratztAccess(req) {
  if (!AUFGEKRATZT_PASSWORD) return false;
  const value = readCookie(req, AUFGEKRATZT_COOKIE);
  if (!value || value.length !== AUFGEKRATZT_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(AUFGEKRATZT_TOKEN));
}
function sendAufgekratztLogin(res, error, status = 401) {
  res.status(status).set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow').send(`<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex"><title>Aufgekratzt</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(ellipse at 50% 40%,#3a2163 0%,#1d0f33 70%);color:#f3eefa}
.box{max-width:340px;width:100%;padding:2rem 1.5rem;text-align:center}
h1{font-size:2rem;margin:0 0 .4rem;color:#b48ee6}
p{margin:0 0 1.2rem;color:#c7b8dd}
form{display:flex;flex-direction:column;gap:.7rem}
input{font:inherit;padding:.75rem 1rem;border-radius:999px;border:1px solid #6a4f93;background:#2c1850;color:#fff;text-align:center}
button{font:inherit;padding:.75rem 1rem;border:0;border-radius:999px;background:#e2007a;color:#fff;font-weight:700;cursor:pointer}
.err{color:#ff8fc8;font-size:.95rem;margin:0}
</style></head><body><div class="box">
<h1>aufgekratzt</h1><p>Diese Seite ist noch nicht freigegeben. Bitte gib das Passwort ein.</p>
<form method="post" action="/aufgekratzt/login">
<input type="password" name="password" placeholder="Passwort" aria-label="Passwort" autocomplete="current-password" autofocus required>
<button type="submit">Weiter</button>
${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
</form><p style="margin-top:1.6rem;font-size:.85rem"><a style="color:#6fe3c4" href="/aufgekratzt/impressum.html">Impressum</a> · <a style="color:#6fe3c4" href="/aufgekratzt/datenschutz.html">Datenschutz</a></p></div></body></html>`);
}
app.post('/aufgekratzt/login', (req, res) => {
  const ip = besucherIp(req);
  const now = Date.now();
  const attempts = (aufgekratztFailedLogins.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (attempts.length >= 10) return sendAufgekratztLogin(res, 'Zu viele Versuche. Bitte in ein paar Minuten erneut probieren.', 429);
  if (!AUFGEKRATZT_PASSWORD || String((req.body || {}).password || '').trim().toLowerCase() !== AUFGEKRATZT_PASSWORD) {
    attempts.push(now);
    aufgekratztFailedLogins.set(ip, attempts);
    return sendAufgekratztLogin(res, 'Das Passwort stimmt leider nicht.');
  }
  aufgekratztFailedLogins.delete(ip);
  res.cookie(AUFGEKRATZT_COOKIE, AUFGEKRATZT_TOKEN, {
    maxAge: 365 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https', path: '/',
  });
  res.redirect(303, /^(www\.)?aufgekratzt\.com$/i.test(req.hostname || '') ? '/' : '/aufgekratzt/');
});
app.use((req, res, next) => {
  const lp = req.path.toLowerCase();
  const istStart = /^(www\.)?aufgekratzt\.com$/i.test(req.hostname || '') && (lp === '/' || lp === '/index.html');
  const istPfad = lp === '/aufgekratzt' || lp.startsWith('/aufgekratzt/');
  if (!istStart && !istPfad) return next();
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive, noimageindex');
  if (/^\/aufgekratzt\/(impressum\.html|datenschutz\.html|recht\.css|zilla-\d+\.woff2)$/.test(lp)) return next();
  if (hasAufgekratztAccess(req)) return next();
  if (req.method === 'GET' && (istStart || lp === '/aufgekratzt' || lp === '/aufgekratzt/' || lp === '/aufgekratzt/index.html')) {
    return sendAufgekratztLogin(res);
  }
  return res.status(401).set('Cache-Control', 'no-store').send('Bitte zuerst das Passwort eingeben.');
});

// aufgekratzt.com (LOKAL-Tour „Aufgekratzt“): Startseite = public/aufgekratzt, Rubbelkarte + Rechtstexte laufen mit,
// alles andere geht auf www.martinrenner.de.
const AUFGEKRATZT_PAGE = path.join(__dirname, 'public', 'aufgekratzt', 'index.html');
function isAufgekratztHost(req) { return /^(www\.)?aufgekratzt\.com$/i.test(req.hostname || ''); }
app.use((req, res, next) => {
  if (!isAufgekratztHost(req)) return next();
  if (req.path === '/' || req.path === '/index.html') return res.sendFile(AUFGEKRATZT_PAGE);
  if (req.path === '/impressum.html' || req.path === '/impressum') return res.redirect(301, '/aufgekratzt/impressum.html');
  if (req.path === '/datenschutz.html' || req.path === '/datenschutz') return res.redirect(301, '/aufgekratzt/datenschutz.html');
  if (req.path.startsWith('/aufgekratzt/') || req.path.startsWith('/rubbelkarte/')) return next();
  if (req.path === '/rubbelkarte') return res.redirect(301, '/rubbelkarte/');
  return res.redirect(301, 'https://www.martinrenner.de' + req.originalUrl);
});

// --- Aufgekratzt: Anmeldungen (Partner vor Ort, Workshop, Open Stage), seit 16.12.2026 ---
// Liegt unter /aufgekratzt/api/… → läuft auch auf aufgekratzt.com und hinter derselben Passwortsperre (Cookie) wie die Seite.
// Speicherung: DATA_DIR/aufgekratzt-anmeldungen.json (nie im Repo), Benachrichtigung per Mail wie beim Kontaktformular.
// Ohne SMTP-Variablen (lokal) wird nichts versendet, nur gespeichert und ein Hinweis ins Log geschrieben.
// Termine kommen aus public/aufgekratzt/termine.json (öffentlich, nur öffentliche Angaben).
const AUFGEKRATZT_ANMELDUNGEN_FILE = path.join(DATA_DIR, 'aufgekratzt-anmeldungen.json');
const AUFGEKRATZT_TERMINE_FILE = path.join(__dirname, 'public', 'aufgekratzt', 'termine.json');
const aufgekratztVersuche = new Map();   // IP → Zeitstempel, höchstens eine Stunde im Arbeitsspeicher
setInterval(() => {
  const grenze = Date.now() - 60 * 60 * 1000;
  for (const [ip, liste] of aufgekratztVersuche) if (liste.every((t) => t < grenze)) aufgekratztVersuche.delete(ip);
  for (const [t, bis] of aufgekratztTokens) if (bis < Date.now()) aufgekratztTokens.delete(t);
}, 60 * 1000).unref();
const aufgekratztTokens = new Map();   // schon benutzte Rechenaufgaben (je höchstens 15 Minuten), damit keine zweimal gilt
function ladeAufgekratztAnmeldungen() {
  try { return JSON.parse(fs.readFileSync(AUFGEKRATZT_ANMELDUNGEN_FILE, 'utf8')); } catch { return []; }
}
function speichereAufgekratztAnmeldungen(liste) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = AUFGEKRATZT_ANMELDUNGEN_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(liste, null, 1));
  fs.renameSync(tmp, AUFGEKRATZT_ANMELDUNGEN_FILE);
}
// Workshop-/Open-Stage-Anmeldungen werden zwölf Monate nach dem Termin automatisch gelöscht (so steht es in der Datenschutzerklärung).
// Partner-Meldungen löscht Martin von Hand, sobald die Gespräche abgeschlossen sind.
function aufgekratztAufraeumen() {
  try {
    const liste = ladeAufgekratztAnmeldungen(), grenze = Date.now() - 365 * 24 * 60 * 60 * 1000;
    const rest = liste.filter((a) => !a.termin?.datum || new Date(a.termin.datum + 'T23:59:59').getTime() >= grenze);
    if (rest.length !== liste.length) { speichereAufgekratztAnmeldungen(rest); console.log(`Aufgekratzt: ${liste.length - rest.length} alte Anmeldungen gelöscht.`); }
  } catch (e) { console.error('Aufgekratzt: Aufräumen fehlgeschlagen:', e.message); }
}
setTimeout(aufgekratztAufraeumen, 30 * 1000).unref();
setInterval(aufgekratztAufraeumen, 24 * 60 * 60 * 1000).unref();
// Eigener Mailzugang für Aufgekratzt (Vereinspostfach), damit die übrigen Tools ihren Versand behalten.
// Ohne AUFGEKRATZT_SMTP_* wird der allgemeine Versand (SMTP_*) genutzt, falls vorhanden.
let akMailer;
function aufgekratztMailer() {
  if (akMailer !== undefined) return akMailer;
  const e = process.env;
  akMailer = e.AUFGEKRATZT_SMTP_HOST && e.AUFGEKRATZT_SMTP_USER && e.AUFGEKRATZT_SMTP_PASS
    ? nodemailer.createTransport({ host: e.AUFGEKRATZT_SMTP_HOST, port: parseInt(e.AUFGEKRATZT_SMTP_PORT || '587', 10), secure: (e.AUFGEKRATZT_SMTP_PORT || '587') === '465', auth: { user: e.AUFGEKRATZT_SMTP_USER, pass: e.AUFGEKRATZT_SMTP_PASS } })
    : getMailTransporter();
  return akMailer;
}
function ladeAufgekratztTermine() {
  try { return (JSON.parse(fs.readFileSync(AUFGEKRATZT_TERMINE_FILE, 'utf8')).termine || []).filter((t) => t && t.id && !t.beispiel); } catch { return []; }
}
const akText = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const akZeile = (v, max) => akText(v, max).replace(/\s+/g, ' ');
const AK_MAIL_RE = /^[^\s@<>"'()]+@[^\s@<>"'()]+\.[a-z]{2,}$/i;
const AK_ZAHL = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf'];
const AK_ARTEN = ['Lied / Gesang', 'Band', 'Instrument', 'Chor oder Gruppe', 'Comedy', 'Poetry Slam / Text', 'Tanz', 'Theater', 'Zauberei / Akrobatik', 'etwas anderes'];
// Open-Stage-Technikabfrage – muss mit OS_LISTEN in der Homepage-Vorlage übereinstimmen
const AK_OS = {
  dauer: ['bis 3 Minuten', '3–5 Minuten', '5–8 Minuten'],
  mitbringen: ['Gitarre oder Bass mit Kabel', 'eigenes Keyboard oder E-Piano', 'akustisches Instrument (braucht ein Mikro)', 'Cajon oder kleines Schlagwerk'],
  brauchen: ['Klavier oder E-Piano', 'Notenständer', 'Stuhl oder Hocker', 'Tisch'],
  musik: ['keine – alles live', 'Playback vom Handy oder Laptop', 'Playback schicke ich vorher per Mail'],
  platz: ['wenig – ein Platz am Mikro', 'mittel – kleine Gruppe oder Band', 'viel – Tanz, Theater oder Akrobatik'],
};
function akBelegung(liste) {   // Personen je Termin und Workshop
  const b = {};
  for (const a of liste) if (a.art === 'workshop' && a.termin?.id && a.workshop?.id) {
    b[a.termin.id] = b[a.termin.id] || {};
    b[a.termin.id][a.workshop.id] = (b[a.termin.id][a.workshop.id] || 0) + (a.personen || 1);
  }
  return b;
}
app.get('/aufgekratzt/api/captcha', (req, res) => {
  res.set('Cache-Control', 'no-store').json(createCaptcha());
});
app.get('/aufgekratzt/api/belegung', (req, res) => {
  // nur Zahlen, keine Namen
  res.set('Cache-Control', 'no-store').json({ belegt: akBelegung(ladeAufgekratztAnmeldungen()) });
});
app.post('/aufgekratzt/api/anmeldung', async (req, res) => {
  const ip = besucherIp(req), jetzt = Date.now();
  const versuche = (aufgekratztVersuche.get(ip) || []).filter((t) => jetzt - t < 60 * 60 * 1000);
  if (versuche.length >= 12) return res.status(429).json({ ok: false, error: 'Zu viele Anmeldungen in kurzer Zeit. Bitte versuch es später noch einmal oder schreib uns an info@kreatief-neckarsulm.de.' });
  versuche.push(jetzt); aufgekratztVersuche.set(ip, versuche);

  const b = req.body || {};
  if (b.website) return res.json({ ok: true });   // Honeypot: Bots bekommen ein „ok“, gespeichert wird nichts
  const fehler = (text, extra = {}) => res.status(400).json({ ok: false, error: text, ...extra });
  const art = String(b.art || '');
  if (!['partner', 'workshop', 'openstage'].includes(art)) return fehler('Unbekanntes Formular.');
  const name = akZeile(b.name, 100), email = akZeile(b.email, 150), telefon = akZeile(b.telefon, 40);
  if (!name || !email) return fehler('Bitte fülle alle Pflichtfelder aus.');
  if (!AK_MAIL_RE.test(email)) return fehler('Bitte gib eine gültige E-Mail-Adresse ein.');
  if (telefon && !/^[0-9+()\/\s.-]{5,40}$/.test(telefon)) return fehler('Die Telefonnummer sieht nicht richtig aus.');
  if (b.datenschutz !== true && b.datenschutz !== 'true' && b.datenschutz !== 'on') return fehler('Bitte bestätige, dass du die Datenschutzerklärung gelesen hast.');
  if (aufgekratztTokens.has(String(b.captchaToken)) || !verifyCaptcha(b.captchaToken, b.captchaAnswer)) return fehler('Die Rechenaufgabe wurde nicht richtig gelöst (oder ist abgelaufen). Bitte noch einmal versuchen.', { captchaExpired: true });

  aufgekratztTokens.set(String(b.captchaToken), Date.now() + 15 * 60 * 1000);
  const eintrag = { id: crypto.randomBytes(8).toString('hex'), zeit: new Date().toISOString(), art, name, email, telefon };
  let betreff, zeilen;
  const liste = ladeAufgekratztAnmeldungen();
  if (art === 'partner') {
    const ortWahl = akZeile(b.ort, 80);
    const ort = ortWahl === 'anderer Ort' ? akZeile(b.ort_anders, 80) : ortWahl;
    if (!ort) return fehler('Bitte gib den Ort an.');
    Object.assign(eintrag, { organisation: akZeile(b.organisation, 120), ort, nachricht: akText(b.nachricht, 3000) });
    betreff = `Aufgekratzt: Partner vor Ort – ${ort} (${name})`;
    zeilen = [`Neue Meldung „Partner vor Ort“ über aufgekratzt.com`, '', `Name: ${name}`, `Verein/Gruppe: ${eintrag.organisation || '–'}`,
      `Ort: ${ort}`, `E-Mail: ${email}`, `Telefon: ${telefon || '–'}`, '', 'Nachricht/Ideen:', eintrag.nachricht || '–'];
  } else {
    const termin = ladeAufgekratztTermine().find((t) => t.id === String(b.termin || ''));
    if (!termin) return fehler('Diesen Termin gibt es (noch) nicht.');
    const [y, m, d] = String(termin.datum || '').split('-').map(Number);
    const heuteBerlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());   // JJJJ-MM-TT
    if (!(y && m && d) || String(termin.datum) < heuteBerlin) return fehler('Für diesen Termin ist keine Anmeldung mehr möglich.');
    eintrag.termin = { id: termin.id, ort: termin.ort, datum: termin.datum };
    const terminText = `${termin.ort}, ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
    if (art === 'workshop') {
      const ws = (termin.programm?.workshops || []).find((w) => w.id === String(b.workshop || ''));
      if (!ws) return fehler('Bitte wähle einen Workshop aus.');
      const personen = parseInt(b.personen, 10);
      if (!(personen >= 1 && personen <= 10)) return fehler('Bitte gib an, wie viele Personen (eine bis zehn) du anmeldest.');
      if (ws.plaetze) {
        const belegt = akBelegung(liste)[termin.id]?.[ws.id] || 0;
        if (belegt + personen > ws.plaetze) return fehler(belegt >= ws.plaetze ? 'Dieser Workshop ist leider schon ausgebucht.' : `In diesem Workshop ${ws.plaetze - belegt === 1 ? 'ist nur noch ein Platz' : `sind nur noch ${AK_ZAHL[ws.plaetze - belegt] || ws.plaetze - belegt} Plätze`} frei.`);
      }
      Object.assign(eintrag, { workshop: { id: ws.id, titel: ws.titel }, personen, anmerkung: akText(b.anmerkung, 2000) });
      betreff = `Aufgekratzt: Workshop-Anmeldung ${terminText} – ${ws.titel} (${name})`;
      zeilen = [`Neue Workshop-Anmeldung über aufgekratzt.com`, '', `Termin: ${terminText}`, `Workshop: ${ws.titel}`, `Personen: ${personen}`,
        `Name: ${name}`, `E-Mail: ${email}`, `Telefon: ${telefon || '–'}`, '', 'Anmerkung:', eintrag.anmerkung || '–'];
    } else {
      if (!termin.programm?.open_stage) return fehler('Für diesen Termin gibt es keine Open Stage.');
      const actArt = akZeile(b.act_art, 60), beschreibung = akText(b.beschreibung, 2000), personen = parseInt(b.personen, 10);
      if (!AK_ARTEN.includes(actArt)) return fehler('Bitte wähle die Art deines Auftritts.');
      if (!beschreibung) return fehler('Bitte beschreib kurz, was du zeigen möchtest.');
      if (!(personen >= 1 && personen <= 30)) return fehler('Bitte gib an, wie viele Personen auf der Bühne stehen.');
      // Technik-Abfrage: nur Werte aus den festen Listen übernehmen
      const eins = (wert, liste) => (liste.includes(String(wert || '')) ? String(wert) : '');
      const mehrere = (wert, liste) => [].concat(wert || []).map(String).filter((x, i, a) => liste.includes(x) && a.indexOf(x) === i);
      const dauer = eins(b.dauer, AK_OS.dauer), musik = eins(b.musik, AK_OS.musik), platz = eins(b.platz, AK_OS.platz);
      if (!dauer) return fehler('Bitte gib an, wie lange dein Auftritt etwa dauert.');
      if (!musik) return fehler('Bitte gib an, ob du Musik zum Abspielen brauchst.');
      if (!platz) return fehler('Bitte gib an, wie viel Platz du auf der Bühne brauchst.');
      const mikros = Math.max(0, Math.min(10, parseInt(b.mikros, 10) || 0));
      const technik = { mikros, mitbringen: mehrere(b.mitbringen, AK_OS.mitbringen), brauchen: mehrere(b.brauchen, AK_OS.brauchen), musik, platz, sonstiges: akText(b.technik, 1000) };
      const nennen = b.nennen === true || b.nennen === 'true' || b.nennen === 'on';
      Object.assign(eintrag, { act_art: actArt, beschreibung, dauer, personen, technik, nennen });
      betreff = `Aufgekratzt: Open Stage ${terminText} – ${actArt} (${name})`;
      zeilen = [`Neue Open-Stage-Anmeldung über aufgekratzt.com`, '', `Termin: ${terminText}`, `Name/Act: ${name}`, `Art: ${actArt}`, `Dauer: ${dauer}`,
        `Personen auf der Bühne: ${personen}`, `E-Mail: ${email}`, `Telefon: ${telefon || '–'}`, '', 'Beschreibung:', beschreibung, '',
        'TECHNIK & BÜHNE', `Gesangs-/Sprechmikros: ${mikros}`, `Bringt mit / anschließen: ${technik.mitbringen.join(', ') || '–'}`,
        `Braucht von uns: ${technik.brauchen.join(', ') || '–'}`, `Musik/Zuspieler: ${musik}`, `Bühnenplatz: ${platz}`, '', 'Sonstige Anforderungen:', technik.sonstiges || '–',
        '', `Name im Rückblick nennen: ${nennen ? 'ja' : 'nein'}`];
    }
  }
  try {
    liste.push(eintrag);
    speichereAufgekratztAnmeldungen(liste);
  } catch (e) {
    console.error('Aufgekratzt: Anmeldung nicht gespeichert:', e.message);
    return res.status(500).json({ ok: false, error: 'Das hat leider nicht geklappt. Bitte schreib uns an info@kreatief-neckarsulm.de.' });
  }
  const transporter = aufgekratztMailer();
  if (!transporter) {
    console.log(`Aufgekratzt: Anmeldung ${eintrag.id} (${art}) gespeichert – Mailversand nicht konfiguriert, keine Mail gesendet.`);
  } else {
    transporter.sendMail({
      from: process.env.AUFGEKRATZT_MAIL_FROM || process.env.AUFGEKRATZT_SMTP_USER || process.env.MAIL_FROM || process.env.SMTP_USER,
      // an beide: Vereinspostfach (AUFGEKRATZT_MAIL_TO) und Projektleitung (CONTACT_TO bzw. Einstellungen)
      to: [...new Set([process.env.AUFGEKRATZT_MAIL_TO || 'info@kreatief-neckarsulm.de', process.env.CONTACT_TO || loadSettings().email].filter(Boolean))].join(', '),
      replyTo: email, subject: betreff, text: zeilen.join('\n'),
    }).catch((e) => console.error('Aufgekratzt: Benachrichtigung fehlgeschlagen (Anmeldung ist gespeichert):', e.message));
  }
  res.json({ ok: true });
});
app.get(['/voctails', '/voctails/'], (req, res) => res.sendFile(VOCTAILS_PAGE));
app.get('/voctails/intern', (req, res, next) => {
  if (req.path.endsWith('/')) return next();
  res.redirect(301, '/voctails/intern/');
});

// Voctails „Intern“: Übe-Player-App für die Mitsingenden (siehe voctails-intern.js)
const voctailsIntern = require('./voctails-intern')(app, {
  getDropboxAccessToken,
  asciiSafeJson,
  slugify,
  readCookie,
  escapeHtml,
  requireAdminAuth,
  DATA_DIR,
  WORDS: require('./words'),
  cleanMarks: cleanChoerleMarks,
  mp3Peaks,
  wavPeaks,
});
// Voctails × Konzertmeister: Anwesenheitsübersicht + Rückmelde-Automatik (siehe voctails-km.js)
require('./voctails-km')(app, {
  DATA_DIR,
  escapeHtml,
  hasAccess: voctailsIntern.hasAccess,
  isLeiter: voctailsIntern.isLeiter,
  loadMembers: voctailsIntern.loadMembers,
  registers: voctailsIntern.REGISTERS,
});

// Balkonkraftwerk: Live-Werte des Wechselrichters zu Hause (siehe balkonkraftwerk.js)
require('./balkonkraftwerk')(app, { DATA_DIR, readCookie });

// Liedwunsch-Abstimmung Männerchor „Lauter Männer“ unter /lautermaenner (siehe lauter-maenner.js)
require('./lauter-maenner')(app, { DATA_DIR, escapeHtml });
// Voctails Tour 2027: neue Sänger tragen ein, welche Lieder sie können (siehe voctails-lieder.js)
require('./voctails-lieder')(app, { DATA_DIR, escapeHtml, sendeMail: async (subject, text) => {
  const t = getMailTransporter();
  if (!t) return console.error('voctails-lieder: Mailversand nicht konfiguriert');
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: process.env.CONTACT_TO || loadSettings().email, subject, text });
} });

// Musicalgala 2027: Liedwünsche aus allen Kreatief-Musicals unter /galas2027 (siehe galas2027.js)
require('./galas2027')(app, { DATA_DIR, escapeHtml, sendeMail: async (subject, text) => {
  const t = getMailTransporter();
  if (!t) return console.error('galas2027: Mailversand nicht konfiguriert');
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: process.env.CONTACT_TO || loadSettings().email, subject, text });
} });

// Tool-Übersicht: Links auf alle eigenen Tools, passwortgeschützt (siehe tools-page.js)
require('./tools-page')(app, { readCookie, escapeHtml });

// SEO-Seiten (Veranstaltungstechnik, Chorleitung/Chor X, Chöre, Musical) + robots.txt + sitemap.xml (siehe seo.js)
require('./seo')(app, { escapeHtml, loadProjects, imageVariants });

// --- Rechtliche Seiten & Kontaktformular (dynamisch, siehe unten) ---
// Diese Routen müssen VOR der Static-Middleware registriert werden, damit sie
// die alten statischen public/impressum.html & public/datenschutz.html überschreiben.
app.get('/impressum.html', (req, res) => {
  res.send(renderImpressumPage(loadSettings()));
});

app.get('/datenschutz.html', (req, res) => {
  res.send(renderDatenschutzPage(loadSettings()));
});

// Adressen ohne .html bzw. alte Links, die Google als 404 gemeldet hat (Search Console 19.11.2026)
app.get(['/impressum', '/impressum/'], (req, res) => res.redirect(301, '/impressum.html'));
app.get(['/datenschutz', '/datenschutz/'], (req, res) => res.redirect(301, '/datenschutz.html'));
app.get(['/experimenta', '/experimenta/'], (req, res) => res.redirect(301, '/'));

// Frühere öffentliche Apps-Seite → Tool-Übersicht
app.get(['/apps', '/apps.html'], (req, res) => res.redirect(301, '/tools'));

app.get('/kontakt', (req, res) => {
  res.redirect(302, '/?p=martin-renner&form=kontakt');
});

// Statische Startseite (public/index.html) und weitere statische Seiten unter "/"
app.use(express.static(path.join(__dirname, 'public')));

// --- Öffentliche API für die Startseiten-Slideshow ---
app.get('/api/projects', (req, res) => {
  res.json(loadProjects().map((p) => ({ ...p, imageVariants: imageVariants(p.image) })));
});

// --- Öffentliche API für die News-Shoutbox ---
app.get('/api/news', (req, res) => {
  const news = loadNews()
    .slice()
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 8);
  res.json(news);
});

// --- Newsletter-Anmeldung über Mailchimp ---
async function subscribeToMailchimp(email) {
  const apiKey = process.env.MAILCHIMP_API_KEY;
  const audienceId = process.env.MAILCHIMP_AUDIENCE_ID;
  const serverPrefix = process.env.MAILCHIMP_SERVER_PREFIX; // z. B. "us21" (Endung deines API-Keys nach dem "-")
  if (!apiKey || !audienceId || !serverPrefix) {
    const err = new Error('MAILCHIMP_NOT_CONFIGURED');
    err.code = 'MAILCHIMP_NOT_CONFIGURED';
    throw err;
  }
  const hash = crypto.createHash('md5').update(email.trim().toLowerCase()).digest('hex');
  const url = `https://${serverPrefix}.api.mailchimp.com/3.0/lists/${audienceId}/members/${hash}`;
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: 'Basic ' + Buffer.from('anystring:' + apiKey).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email_address: email,
      // Double-Opt-in: Mailchimp schickt zuerst eine Bestätigungsmail, eingetragen wird erst nach dem Klick.
      status_if_new: 'pending',
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data && data.detail) || 'Mailchimp-Fehler');
  }
  return data;
}

app.post('/api/newsletter', async (req, res) => {
  const email = (req.body.email || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
  }
  try {
    await subscribeToMailchimp(email);
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'MAILCHIMP_NOT_CONFIGURED') {
      console.error('Newsletter: Mailchimp ist nicht konfiguriert (MAILCHIMP_API_KEY/MAILCHIMP_AUDIENCE_ID/MAILCHIMP_SERVER_PREFIX fehlen).');
      return res.status(503).json({ ok: false, error: 'Die Newsletter-Anmeldung ist aktuell nicht verfügbar.' });
    }
    console.error('Newsletter: Mailchimp-Fehler:', err.message);
    res.status(502).json({ ok: false, error: 'Anmeldung fehlgeschlagen. Bitte später erneut versuchen.' });
  }
});

// --- Admin-Bereich (Benutzername + Passwort) ---
function requireAdminAuth(req, res, next) {
  const user = process.env.ADMIN_USERNAME;
  const pass = process.env.ADMIN_PASSWORD;
  if (!user || !pass) {
    return res.status(500).send('Admin-Zugang ist nicht konfiguriert (ADMIN_USERNAME/ADMIN_PASSWORD fehlen).');
  }
  if (isOwner(req)) return next(); // angemeldet über die Tool-Übersicht (owner-sso.js)
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Basic ')) {
    res.set('WWW-Authenticate', 'Basic realm="Admin"');
    return res.status(401).send('Authentifizierung erforderlich.');
  }
  const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
  const sepIndex = decoded.indexOf(':');
  const u = decoded.slice(0, sepIndex);
  const p = decoded.slice(sepIndex + 1);
  if (u === user && p === pass) return next();
  res.set('WWW-Authenticate', 'Basic realm="Admin"');
  return res.status(401).send('Ungültige Zugangsdaten.');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function escapeAttr(str) {
  return escapeHtml(str);
}

// --- Captcha (selbstgehostet, kein Drittanbieter, keine Cookies) ---
const CAPTCHA_SECRET = process.env.CAPTCHA_SECRET || crypto.randomBytes(32).toString('hex');
const CAPTCHA_TTL_MS = 15 * 60 * 1000;

function createCaptcha() {
  const a = crypto.randomInt(1, 10);
  const b = crypto.randomInt(1, 10);
  const expires = Date.now() + CAPTCHA_TTL_MS;
  const payload = `${a}:${b}:${expires}`;
  const sig = crypto.createHmac('sha256', CAPTCHA_SECRET).update(payload).digest('hex');
  const token = Buffer.from(payload).toString('base64') + '.' + sig;
  return { question: `${a} + ${b}`, token };
}

function verifyCaptcha(token, answer) {
  if (!token || typeof token !== 'string' || token.indexOf('.') === -1) return false;
  const [payloadB64, sig] = token.split('.');
  let payload;
  try {
    payload = Buffer.from(payloadB64, 'base64').toString('utf8');
  } catch {
    return false;
  }
  const expectedSig = crypto.createHmac('sha256', CAPTCHA_SECRET).update(payload).digest('hex');
  const sigBuf = Buffer.from(sig || '', 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;
  const parts = payload.split(':');
  const a = parseInt(parts[0], 10);
  const b = parseInt(parts[1], 10);
  const expires = parseInt(parts[2], 10);
  if (!Number.isFinite(expires) || Date.now() > expires) return false;
  return parseInt(answer, 10) === a + b;
}

// --- Mailversand fürs Kontaktformular (SMTP über Umgebungsvariablen) ---
let mailTransporter;
function getMailTransporter() {
  if (mailTransporter !== undefined) return mailTransporter;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    mailTransporter = null;
    return mailTransporter;
  }
  mailTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return mailTransporter;
}

// --- Gemeinsame Projekt-Navigation (oben), auch auf allen Unterseiten sichtbar ---
const TOP_NAV_STYLE = `
  .top-nav {
    position: fixed;
    top: 0; left: 0; right: 0;
    z-index: 15;
    display: flex;
    align-items: center;
    gap: 1.3rem;
    padding: 1.1rem 1.5rem;
    background: linear-gradient(180deg, rgba(15,23,42,0.85) 0%, rgba(15,23,42,0) 100%);
    overflow-x: auto;
    white-space: nowrap;
  }
  .top-nav a {
    color: rgba(255,255,255,0.65);
    font-size: 0.85rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-decoration: none;
    padding: 0.3rem 0;
    flex: 0 0 auto;
  }
  .top-nav a:hover { color: #f8fafc; }
  .top-nav a.active { color: #38bdf8; }
  .top-nav .nav-divider {
    width: 1px;
    height: 16px;
    background: rgba(255,255,255,0.2);
    flex: 0 0 auto;
  }
  @media (max-width: 700px) {
    .top-nav {
      flex-wrap: wrap;
      overflow-x: visible;
      white-space: normal;
      padding: 0.8rem 1rem;
      gap: 0.5rem 0.9rem;
      row-gap: 0.4rem;
      background: rgba(15,23,42,0.72);
      backdrop-filter: blur(6px);
    }
    .top-nav .nav-divider { display: none; }
    .top-nav a { font-size: 0.8rem; padding: 0.15rem 0; }
  }
`;

const TOP_NAV_BLOCK = `
  <nav class="top-nav" id="top-nav"></nav>
  <script>
    (function () {
      function esc(str) {
        return String(str).replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
      }
      fetch('/api/projects')
        .then(function (r) { return r.json(); })
        .then(function (slides) {
          var nav = document.getElementById('top-nav');
          if (!nav || !Array.isArray(slides)) return;
          var html = slides
            .map(function (s) {
              var key = s.id || s.key || s.title;
              return '<a href="/?p=' + encodeURIComponent(key) + '">' + esc(s.title) + '</a>';
            })
            .join('');
          html += '<span class="nav-divider"></span>';
          html += '<a href="/kontakt">Kontakt</a>';
          nav.innerHTML = html;
        })
        .catch(function () {});
    })();
  </script>`;

// --- Gemeinsames Styling für Impressum / Datenschutz / Kontakt ---
const LEGAL_PAGE_STYLE = `
  ${TOP_NAV_STYLE}
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%);
    color: #f8fafc;
    min-height: 100vh;
    padding: 6.2rem 1rem 5rem;
  }
  .container { max-width: 720px; margin: 0 auto; }
  h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); margin-bottom: 1.5rem; }
  h2 { font-size: 1.15rem; margin-top: 2rem; margin-bottom: 0.6rem; color: #38bdf8; }
  h3 { font-size: 1rem; margin-top: 1.2rem; margin-bottom: 0.4rem; color: #cbd5e1; }
  p, li { line-height: 1.6; color: #e2e8f0; margin-bottom: 0.6rem; }
  ul { padding-left: 1.2rem; margin-bottom: 0.6rem; }
  a { color: #38bdf8; }
  .home-link { display: inline-block; margin-top: 2.5rem; color: #94a3b8; font-size: 0.9rem; text-decoration: none; }
  .home-link:hover { text-decoration: underline; }
  .hint {
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 10px;
    padding: 1rem 1.2rem;
    font-size: 0.9rem;
    color: #cbd5e1;
    margin-bottom: 1.5rem;
    max-width: 480px;
  }
  .message-box {
    background: rgba(56,189,248,0.15);
    border: 1px solid rgba(56,189,248,0.4);
    color: #7dd3fc;
    padding: 0.9rem 1.1rem;
    border-radius: 10px;
    margin-bottom: 1.5rem;
    font-size: 0.9rem;
  }
  .message-box.error {
    background: rgba(239,68,68,0.12);
    border-color: rgba(239,68,68,0.4);
    color: #fca5a5;
  }
  form { margin-top: 0.5rem; display: flex; flex-direction: column; gap: 0.9rem; max-width: 480px; }
  label { font-size: 0.85rem; color: #94a3b8; display: flex; flex-direction: column; gap: 0.3rem; }
  input, textarea {
    width: 100%;
    padding: 0.65rem 0.8rem;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,0.15);
    background: rgba(255,255,255,0.05);
    color: #f8fafc;
    font-family: inherit;
    font-size: 0.95rem;
    transition: border-color 0.15s ease, background 0.15s ease;
  }
  input:focus, textarea:focus {
    outline: none;
    border-color: #38bdf8;
    background: rgba(56,189,248,0.07);
  }
  textarea { min-height: 110px; resize: vertical; }
  button {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.7rem 1.5rem;
    border-radius: 999px;
    border: none;
    background: #38bdf8;
    color: #0f172a;
    font-weight: 600;
    cursor: pointer;
    font-size: 0.95rem;
    transition: background 0.15s ease, transform 0.15s ease;
  }
  button:hover { background: #0ea5e9; transform: translateY(-1px); }
  button svg { display: block; }
  .hp-field { position: absolute; left: -9999px; top: -9999px; }
  .contact-card {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 18px;
    padding: 1.8rem 1.8rem 2rem;
    max-width: 540px;
    margin-top: 0.5rem;
  }
  .contact-card .hint {
    background: none;
    border: none;
    padding: 0;
    max-width: none;
    margin-bottom: 1.4rem;
  }
  .contact-card form { margin-top: 0; max-width: none; }
  .contact-card .message-box { max-width: none; }
  .legal-footer {
    position: fixed;
    right: 1rem;
    bottom: 0.75rem;
    display: flex;
    gap: 0.9rem;
    font-size: 0.78rem;
  }
  .legal-footer a { color: #64748b; text-decoration: none; }
  .legal-footer a:hover { color: #94a3b8; }
  .cookie-banner {
    position: fixed;
    left: 0; right: 0; bottom: 0;
    z-index: 20;
    display: none;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    padding: 1rem 1.2rem;
    background: rgba(15,23,42,0.97);
    border-top: 1px solid rgba(255,255,255,0.12);
    backdrop-filter: blur(6px);
  }
  .cookie-banner p { color: #e2e8f0; font-size: 0.85rem; max-width: 640px; line-height: 1.5; margin: 0; }
  .cookie-banner a { color: #38bdf8; }
  .cookie-banner button {
    padding: 0.55rem 1.2rem;
    border-radius: 999px;
    border: none;
    background: #38bdf8;
    color: #0f172a;
    font-weight: 600;
    font-size: 0.85rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .cookie-banner button:hover { background: #0ea5e9; }

  .newsletter-box {
    position: relative;
    display: none;
    max-width: 420px;
    margin: 3rem auto 1rem;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 12px;
    padding: 1rem 1.1rem;
  }
  .newsletter-text { font-size: 0.82rem; color: #f8fafc; margin-bottom: 0.3rem; }
  .newsletter-subtext { font-size: 0.74rem; color: #94a3b8; margin-bottom: 0.6rem; line-height: 1.4; }
  .newsletter-form { display: flex; gap: 0.4rem; }
  .newsletter-form input {
    flex: 1;
    min-width: 0;
    padding: 0.45rem 0.6rem;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.15);
    background: rgba(255,255,255,0.06);
    color: #f8fafc;
    font-size: 0.78rem;
    font-family: inherit;
  }
  .newsletter-form button {
    padding: 0.45rem 0.7rem;
    border-radius: 6px;
    border: none;
    background: #38bdf8;
    color: #0f172a;
    font-weight: 600;
    font-size: 0.78rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .newsletter-form button:hover { background: #0ea5e9; }
  .newsletter-msg { font-size: 0.72rem; color: #94a3b8; margin-top: 0.4rem; min-height: 1em; }

  @media (max-width: 560px) {
    body { padding: 1.8rem 1rem 4rem; }
    h1 { font-size: 1.5rem; }
    .newsletter-form { flex-direction: column; align-items: stretch; }
    .newsletter-form button { align-self: stretch; }
  }
`;

function renderImpressumPage(settings) {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Impressum – martinrenner.de</title>
<style>${LEGAL_PAGE_STYLE}</style>
</head>
<body>
  ${TOP_NAV_BLOCK}
  <div class="container">
    <h1>Impressum</h1>

    <h2>Angaben gemäß § 5 DDG</h2>
    <p>${escapeHtml(settings.contactName)}<br>
    ${escapeHtml(settings.street)}<br>
    ${escapeHtml(settings.zip)} ${escapeHtml(settings.city)}<br>
    Deutschland</p>

    <h2>Kontakt</h2>
    <p>E-Mail: <a href="mailto:${escapeAttr(settings.email)}">${escapeHtml(settings.email)}</a>${settings.phone ? `<br>Telefon: ${escapeHtml(settings.phone)}` : ''}</p>
    <p>Für Anfragen nutze gerne auch das <a href="/kontakt">Kontaktformular</a>.</p>

    <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
    <p>${escapeHtml(settings.contactName)} (Anschrift wie oben)</p>

    <h2>Haftung für Inhalte</h2>
    <p>Als Diensteanbieter bin ich gemäß § 7 Abs. 1 DDG für eigene Inhalte auf diesen Seiten nach den allgemeinen Gesetzen verantwortlich. Nach §§ 8 bis 10 DDG bin ich als Diensteanbieter jedoch nicht verpflichtet, übermittelte oder gespeicherte fremde Informationen zu überwachen oder nach Umständen zu forschen, die auf eine rechtswidrige Tätigkeit hinweisen. Verpflichtungen zur Entfernung oder Sperrung der Nutzung von Informationen nach den allgemeinen Gesetzen bleiben hiervon unberührt.</p>

    <h2>Haftung für Links</h2>
    <p>Mein Angebot enthält gegebenenfalls Links zu externen Websites Dritter, auf deren Inhalte ich keinen Einfluss habe. Deshalb kann ich für diese fremden Inhalte auch keine Gewähr übernehmen. Für die Inhalte der verlinkten Seiten ist stets der jeweilige Anbieter oder Betreiber der Seiten verantwortlich.</p>

    <h2>Urheberrecht</h2>
    <p>Die durch mich erstellten Inhalte und Werke auf diesen Seiten unterliegen dem deutschen Urheberrecht. Vervielfältigung, Bearbeitung, Verbreitung und jede Art der Verwertung außerhalb der Grenzen des Urheberrechtes bedürfen meiner schriftlichen Zustimmung.</p>

    <a class="home-link" href="/">&larr; zurück zur Startseite</a>
  </div>

  ${LEGAL_FOOTER_BLOCK}
  ${COOKIE_BANNER_BLOCK}
</body>
</html>`;
}

function renderDatenschutzPage(settings) {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Datenschutzerklärung – martinrenner.de</title>
<style>${LEGAL_PAGE_STYLE}</style>
</head>
<body>
  ${TOP_NAV_BLOCK}
  <div class="container">
    <h1>Datenschutzerklärung</h1>

    <h2>1. Verantwortlicher</h2>
    <p>${escapeHtml(settings.contactName)}<br>
    ${escapeHtml(settings.street)}<br>
    ${escapeHtml(settings.zip)} ${escapeHtml(settings.city)}<br>
    Deutschland<br>
    E-Mail: <a href="mailto:${escapeAttr(settings.email)}">${escapeHtml(settings.email)}</a></p>

    <h2>2. Allgemeines zur Datenverarbeitung</h2>
    <p>Ich erhebe und verwende personenbezogene Daten meiner Nutzer grundsätzlich nur, soweit dies zur Bereitstellung einer funktionsfähigen Website sowie meiner Inhalte und Leistungen erforderlich ist. Die Verarbeitung erfolgt nur mit Einwilligung des Nutzers oder auf Grundlage einer gesetzlichen Erlaubnis (Art. 6 DSGVO).</p>

    <h2>3. Bereitstellung der Website und Erstellung von Server-Logfiles</h2>
    <p>Diese Website wird bei Railway (Railway Corporation, 548 Market St, PMB 68956, San Francisco, CA 94104, USA) gehostet. Zusätzlich wird der Netzwerkverkehr über den Dienst Cloudflare (Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA) geleitet, der als Content-Delivery-Network (CDN) und Sicherheits-/DNS-Dienst vorgeschaltet ist. Beim Aufruf der Website erheben Cloudflare und der Hosting-Provider automatisch technische Verbindungsdaten, u. a.:</p>
    <ul>
      <li>IP-Adresse des anfragenden Geräts</li>
      <li>Datum und Uhrzeit des Zugriffs</li>
      <li>aufgerufene Seite / Datei</li>
      <li>Browsertyp und -version, verwendetes Betriebssystem</li>
      <li>Referrer-URL (zuvor besuchte Seite)</li>
    </ul>
    <p>Diese Daten werden ausschließlich zum technischen Betrieb, zur Absicherung der Website (Fehleranalyse, IT-Sicherheit, Schutz vor Missbrauch/DDoS) verarbeitet und nicht zu Marketingzwecken genutzt oder mit anderen Datenquellen zusammengeführt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren und stabilen Betrieb der Website). Die Daten werden nach Zweckfortfall gelöscht bzw. anonymisiert.</p>
    <p>Railway und Cloudflare sind als Auftragsverarbeiter tätig (Art. 28 DSGVO). Da beide ihren Sitz in den USA haben, findet eine Datenübermittlung in ein Drittland statt. Diese stützt sich auf den Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework (Art. 45 DSGVO), soweit der Anbieter danach zertifiziert ist, und ergänzend auf EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO).</p>

    <h2>4. Kontaktaufnahme über das Kontaktformular</h2>
    <p>Über das <a href="/kontakt">Kontaktformular</a> auf der Startseite kannst du mir eine Nachricht senden. Die von dir eingegebenen Daten (Name, E-Mail-Adresse, Nachricht) werden dabei an den Server dieser Website übermittelt und von dort per E-Mail an mein Postfach weitergeleitet. Auf dem Webserver selbst wird deine Nachricht nicht gespeichert. Die Daten werden ausschließlich zur Bearbeitung deiner Anfrage genutzt und nicht an Dritte weitergegeben. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Beantwortung von Anfragen) bzw. Art. 6 Abs. 1 lit. b DSGVO, sofern die Anfrage der Anbahnung eines Vertrags dient.</p>
    <p>Die Angabe der Daten ist freiwillig; ohne Name, E-Mail-Adresse und Nachricht kann ich deine Anfrage jedoch nicht bearbeiten.</p>
    <p>Zum Schutz vor automatisiertem Missbrauch (Spam) enthält das Formular eine einfache Rechenaufgabe ("Captcha"). Diese wird ausschließlich serverseitig auf dieser Website erzeugt und geprüft – es wird kein Drittanbieter-Dienst (z. B. Google reCAPTCHA) eingebunden, es werden dabei keine Cookies gesetzt und keine personenbezogenen Daten an Dritte übermittelt.</p>
    <p>Alternativ kannst du mich auch direkt per E-Mail unter <a href="mailto:${escapeAttr(settings.email)}">${escapeHtml(settings.email)}</a> kontaktieren.</p>

    <h2>5. Anfrageformular Veranstaltungstechnik</h2>
    <p>Über das Anfrageformular im Bereich „Veranstaltungstechnik" auf der Startseite kannst du eine unverbindliche Anfrage stellen. Die von dir eingegebenen Daten (Name, E-Mail-Adresse, optional Telefonnummer, Datum und Art der Veranstaltung, optional das gewünschte Material sowie optionale weitere Anmerkungen) werden dabei an den Server dieser Website übermittelt und von dort per E-Mail an mein Postfach weitergeleitet. Auf dem Webserver selbst wird deine Anfrage nicht gespeichert. Die Daten werden ausschließlich zur Bearbeitung deiner Anfrage genutzt und nicht an Dritte weitergegeben. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Anbahnung eines Vertrags) bzw. Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Beantwortung von Anfragen). Bei der Anfrage handelt es sich um eine unverbindliche Anfrage; ein Angebot oder eine Reservierung kommt erst durch meine gesonderte Rückmeldung zustande.</p>
    <p>Die Angabe der Pflichtfelder ist freiwillig; ohne sie kann ich jedoch kein Angebot erstellen. Zum Schutz vor Spam enthält auch dieses Formular die oben beschriebene, selbst gehostete Rechenaufgabe.</p>

    <h2>6. E-Mail-Versand und Speicherdauer von Anfragen</h2>
    <p>Die Nachrichten aus Kontakt- und Anfrageformular sowie E-Mails, die du mir direkt schickst, werden über den E-Mail-Dienst Gmail der Google Ireland Limited (Gordon House, Barrow Street, Dublin 4, Irland) versendet und in meinem Postfach gespeichert. Google ist dabei als Auftragsverarbeiter tätig; eine Übermittlung in die USA an die Google LLC ist nicht auszuschließen und stützt sich auf das EU-US Data Privacy Framework (Art. 45 DSGVO) sowie EU-Standardvertragsklauseln.</p>
    <p>Ich lösche deine Anfrage, sobald sie abschließend bearbeitet ist und keine weitere Kommunikation zu erwarten ist, spätestens nach zwei Jahren. Kommt es zu einem Auftrag, bewahre ich die dafür relevante Korrespondenz entsprechend den gesetzlichen Aufbewahrungspflichten (§ 147 AO, § 257 HGB: 6 bzw. 10 Jahre) auf.</p>

    <h2>7. Newsletter</h2>
    <p>Du kannst dich auf der Startseite für meinen Newsletter anmelden, um Neuigkeiten zu meinen Projekten per E-Mail zu erhalten. Dafür benötige ich lediglich deine E-Mail-Adresse. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).</p>
    <p><strong>Double-Opt-in:</strong> Nach der Anmeldung erhältst du eine E-Mail mit einem Bestätigungslink. Erst wenn du diesen anklickst, wirst du in den Verteiler aufgenommen. So wird sichergestellt, dass sich niemand mit fremden E-Mail-Adressen anmelden kann. Zum Nachweis der Einwilligung werden Anmelde- und Bestätigungszeitpunkt sowie die dabei verwendete IP-Adresse protokolliert.</p>
    <p><strong>Versanddienstleister:</strong> Der Newsletter wird über Mailchimp versendet, einen Dienst der Intuit Inc. bzw. The Rocket Science Group LLC (405 N Angier Ave NE, Atlanta, GA 30308, USA). Deine E-Mail-Adresse und die Protokolldaten werden dazu auf Servern von Mailchimp in den USA gespeichert. Mailchimp ist als Auftragsverarbeiter tätig; die Datenübermittlung stützt sich auf das EU-US Data Privacy Framework (Art. 45 DSGVO) sowie EU-Standardvertragsklauseln. Mailchimp kann auswerten, ob ein Newsletter geöffnet und welche Links angeklickt wurden; diese Auswertung dient nur dazu, den Newsletter zu verbessern.</p>
    <p><strong>Widerruf:</strong> Du kannst deine Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen – über den Abmeldelink in jedem Newsletter oder per E-Mail an <a href="mailto:${escapeAttr(settings.email)}">${escapeHtml(settings.email)}</a>. Deine E-Mail-Adresse wird dann aus dem Verteiler gelöscht; die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung bleibt unberührt (Art. 7 Abs. 3 DSGVO).</p>

    <h2>8. Terminhinweise (Eventticker)</h2>
    <p>Am unteren Bildschirmrand werden die nächsten Veranstaltungen von Kreatief – Kultur im Unterland e.V. und den Voctails angezeigt. Die Termindaten werden serverseitig von www.kreatief-neckarsulm.de bzw. vom Dienst Konzertmeister abgerufen und zwischengespeichert; dein Browser nimmt dabei keinen direkten Kontakt zu diesen Anbietern auf und es werden keine Daten über dich übermittelt. Erst wenn du auf einen Termin klickst, wird die Seite des jeweiligen Anbieters in einem neuen Tab geöffnet; dort gelten dessen Datenschutzhinweise.</p>

    <h2>9. Bereich „/choerle" (Übe-Tracks & Noten) – Passwort und Dropbox-Anbindung</h2>
    <p>Im Bereich „/choerle" werden Dateien (z. B. Noten) angezeigt, die serverseitig über die API des Cloud-Speicherdienstes Dropbox (Dropbox Inc., USA bzw. Dropbox International Unlimited Company, Irland) abgerufen werden. Dabei werden ausschließlich Dateiinformationen aus einem dediziert für diese Website angelegten Dropbox-Ordner abgerufen – es werden keine personenbezogenen Daten von Besuchern der Website an Dropbox übermittelt. Der Abruf erfolgt serverseitig über einen Zugriffstoken; Besucher der Seite treten mit Dropbox nicht in direkten Kontakt.</p>
    <p>Die Übe-Tracks und Noten sind nur für Mitsingende gedacht und durch ein gemeinsames Passwort geschützt. Nach der richtigen Eingabe wird in deinem Browser ein technisch notwendiges Cookie („choerle_auth") gespeichert, damit du das Passwort nicht bei jedem Besuch erneut eingeben musst. Es enthält keine personenbezogenen Daten, dient ausschließlich der Zugangsfreigabe und wird nach 180 Tagen automatisch gelöscht. Rechtsgrundlage ist § 25 Abs. 2 Nr. 2 TDDDG i. V. m. Art. 6 Abs. 1 lit. f DSGVO; eine Einwilligung ist hierfür nicht erforderlich. Setzt du im Übe-Player Sprungmarken (Cues) oder einen Loop-Abschnitt, werden diese Zeitpunkte im Speicher deines Browsers (localStorage) abgelegt, damit sie beim nächsten Besuch wieder da sind. Damit du sie auf mehreren Geräten (z. B. Handy und Computer) nutzen kannst, werden sie zusätzlich auf unserem Server gespeichert und einem zufällig erzeugten Code aus drei Wörtern (Sync-Code) zugeordnet; der Code wird beim ersten Cue automatisch erstellt und in deinem Browser gemerkt. Gespeichert werden nur die Zeitpunkte, von dir vergebene Namen für Cues (z. B. „Refrain“), die zugehörige Track-Adresse und ein Hash-Wert des Codes – kein Name, keine E-Mail-Adresse und keine IP-Adresse. Wer den Code kennt, kann die Cues auf einem weiteren Gerät abrufen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b bzw. f DSGVO (Bereitstellung der von dir genutzten Funktion). Du kannst Cues jederzeit im Player löschen und den Sync auf einem Gerät beenden; auf Wunsch löschen wir die zu deinem Code gespeicherten Daten vollständig (Kontakt siehe oben). Zum Schutz vor dem Durchprobieren von Codes wird die IP-Adresse bei falschen Codes für höchstens 15 Minuten im Arbeitsspeicher des Servers vorgehalten. Zum Schutz vor dem Durchprobieren von Passwörtern wird die IP-Adresse bei Fehleingaben für höchstens 10 Minuten im Arbeitsspeicher des Servers vorgehalten und danach verworfen.</p>
    <p><strong>Auftrittstermine:</strong> Im Chörle-Bereich können sich Mitsingende für Auftrittstermine eintragen. Dabei werden der angegebene Name, das Register (Stimmlage), die Zu- oder Absage, die Antworten auf etwaige Zusatzfragen (z. B. Essenswunsch) und der Zeitpunkt der Eintragung auf unserem Server gespeichert. Die Angaben sieht nur der Chorleiter; andere Mitsingende sehen sie nicht. Name und Register werden zusätzlich im Speicher deines Browsers (localStorage) abgelegt, damit sie beim nächsten Termin schon ausgefüllt sind und angezeigt werden kann, ob du dich bereits eingetragen hast. Zweck ist die Planung der Auftritte (Besetzung, Verpflegung); Rechtsgrundlage ist Art. 6 Abs. 1 lit. b bzw. f DSGVO. Die Einträge werden gelöscht, sobald sie für die Planung nicht mehr benötigt werden, spätestens zwölf Monate nach dem jeweiligen Termin; auf Wunsch auch früher (Kontakt siehe oben).</p>

    <p><strong>Voctails „Intern“ (www.martinrenner.de/voctails/intern):</strong> Für die Sängerinnen und Sänger der Voctails gibt es einen passwortgeschützten Übe-Player. Die Übe-Tracks und Noten werden serverseitig über die Dropbox-API aus einem freigegebenen Ordner abgerufen; Besucher treten dabei nicht direkt mit Dropbox in Kontakt. Nach Eingabe des gemeinsamen Passworts wird das technisch notwendige Cookie „voctails_auth“ gesetzt (Speicherdauer 365 Tage, keine personenbezogenen Daten). Im Player wählst du deinen Namen aus einer Liste der Mitglieder mit ihrer Stimmlage (Register), damit dir die passenden Tracks angezeigt werden; die Liste ist nur nach Eingabe des Passworts sichtbar und stammt aus der Vereinsverwaltung (Konzertmeister). Deine Auswahl, Tempo-Einstellung, Cues und Schleifen werden im Speicher deines Browsers abgelegt; offline gespeicherte Tracks liegen im Browser-Speicher deines Geräts. Für die Nutzung auf mehreren Geräten gilt der oben beschriebene Sync-Code entsprechend (eigener Code-Speicher, ohne Namen). Rechtsgrundlage ist Art. 6 Abs. 1 lit. b bzw. f DSGVO bzw. § 25 Abs. 2 Nr. 2 TDDDG.</p>

    <h2>10. Cookies, lokaler Speicher und Tracking</h2>
    <p>Diese Website setzt keine Cookies zu Marketing- oder Analysezwecken und keine Analyse- oder Trackingdienste (z. B. Google Analytics) ein. Es werden keine externen Schriftarten, Skripte oder Inhalte von Drittanbietern (z. B. Google Fonts, YouTube, Instagram) eingebunden. Es findet kein Tracking des Nutzerverhaltens statt. Einzige Ausnahmen sind die technisch notwendigen Zugangs-Cookies für den passwortgeschützten Chörle-Bereich (siehe Abschnitt 9) und für die Musical-Übersicht unter www.martinrenner.de/musicals („musicals_auth“, Speicherdauer 365 Tage) sowie für den Voctails-Übe-Player („voctails_auth“, Speicherdauer 365 Tage) und für die interne Tool-Übersicht unter www.martinrenner.de/tools („tools_auth“, Speicherdauer 365 Tage) und für das interne Kamera-Tool unter www.martinrenner.de/kameras („kt_auth“, Speicherdauer 365 Tage) und für die LOKAL-Landkarte unter www.martinrenner.de/lokal-map („lokalmap_auth“, Speicherdauer 365 Tage); sie werden nur nach Eingabe des jeweiligen Passworts gesetzt, enthalten keine personenbezogenen Daten und dienen ausschließlich der Zugangsfreigabe (§ 25 Abs. 2 Nr. 2 TDDDG).</p>
    <p>Für den Hinweisbanner zu diesem Abschnitt wird eine kleine technische Information im lokalen Speicher deines Browsers (Local Storage, kein Cookie) abgelegt, damit dir der Hinweis nach dem Bestätigen nicht erneut angezeigt wird. Diese Information wird nicht an mich oder Dritte übertragen, enthält keine personenbezogenen Daten und ist rein technisch notwendig (§ 25 Abs. 2 Nr. 2 TDDDG); eine Einwilligung ist hierfür nicht erforderlich.</p>
    <p>Links zu anderen Websites (z. B. Instagram oder Projektseiten) sind einfache Verweise: Erst wenn du darauf klickst, wird die fremde Seite in einem neuen Tab geöffnet, und es gelten deren Datenschutzhinweise.</p>

    <h2>11. Deine Rechte als betroffene Person</h2>
    <p>Dir stehen gegenüber mir folgende Rechte hinsichtlich der dich betreffenden personenbezogenen Daten zu:</p>
    <ul>
      <li>Recht auf Auskunft (Art. 15 DSGVO)</li>
      <li>Recht auf Berichtigung (Art. 16 DSGVO)</li>
      <li>Recht auf Löschung (Art. 17 DSGVO)</li>
      <li>Recht auf Einschränkung der Verarbeitung (Art. 18 DSGVO)</li>
      <li>Recht auf Datenübertragbarkeit (Art. 20 DSGVO)</li>
      <li>Recht auf Widerruf einer erteilten Einwilligung mit Wirkung für die Zukunft (Art. 7 Abs. 3 DSGVO)</li>
    </ul>
    <p><strong>Widerspruchsrecht (Art. 21 DSGVO):</strong> Soweit ich Daten auf Grundlage eines berechtigten Interesses (Art. 6 Abs. 1 lit. f DSGVO) verarbeite, kannst du dieser Verarbeitung aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen. Eine formlose Nachricht an <a href="mailto:${escapeAttr(settings.email)}">${escapeHtml(settings.email)}</a> genügt.</p>
    <p>Du hast zudem das Recht, dich bei einer Datenschutz-Aufsichtsbehörde über die Verarbeitung deiner personenbezogenen Daten durch mich zu beschweren (Art. 77 DSGVO). Für mich zuständig ist der Landesbeauftragte für den Datenschutz und die Informationsfreiheit Baden-Württemberg, Lautenschlagerstraße 20, 70173 Stuttgart, <a href="https://www.baden-wuerttemberg.datenschutz.de">www.baden-wuerttemberg.datenschutz.de</a>.</p>
    <p>Eine automatisierte Entscheidungsfindung einschließlich Profiling (Art. 22 DSGVO) findet nicht statt.</p>

    <h2>12. Aktualität und Änderung dieser Datenschutzerklärung</h2>
    <p>Diese Datenschutzerklärung ist aktuell gültig (Stand: September 2026). Durch die Weiterentwicklung der Website oder geänderte gesetzliche Vorgaben kann es notwendig werden, diese Erklärung anzupassen.</p>

    <a class="home-link" href="/">&larr; zurück zur Startseite</a>
  </div>

  ${LEGAL_FOOTER_BLOCK}
  ${COOKIE_BANNER_BLOCK}
</body>
</html>`;
}

function renderAdminPage(projects, settings, news, events, message) {
  const rows = projects
    .map(
      (p) => `
    <div class="project-card">
      <form method="POST" action="/admin/projects/${encodeURIComponent(p.id)}" enctype="multipart/form-data">
        <div class="row">
          ${p.image
            ? (() => {
                const effective = (p.focus || p.autoFocus || '50% 50%').split(' ');
                return `<div class="focus-picker" data-auto="${escapeAttr(p.autoFocus || '50% 50%')}" title="Tippe auf den wichtigsten Punkt im Foto">
                <img class="thumb-preview" src="${escapeAttr(p.image)}" alt="">
                <span class="focus-dot${p.focus ? ' manual' : ''}" style="left:${escapeAttr(effective[0])};top:${escapeAttr(effective[1])}"></span>
                <input type="hidden" name="focus" value="${escapeAttr(p.focus || '')}">
                <span class="focus-hint">Bildausschnitt fürs Handy: <strong class="focus-mode">${p.focus ? 'von Hand gesetzt' : 'automatisch'}</strong>. Zum Ändern auf das Wichtigste im Foto tippen.
                  <button type="button" class="focus-reset"${p.focus ? '' : ' hidden'}>Automatisch verwenden</button></span>
              </div>`;
              })()
            : '<div class="thumb-preview thumb-empty">kein Foto</div>'}
          <div class="fields">
            <label>Titel<input type="text" name="title" value="${escapeAttr(p.title)}" required></label>
            <label>Kategorie-Label<input type="text" name="eyebrow" value="${escapeAttr(p.eyebrow || '')}"></label>
            <label>Icon (Emoji, für Platzhalter)<input type="text" name="icon" value="${escapeAttr(p.icon || '')}" maxlength="4"></label>
            <label>Infotext (kurz, im Banner)<textarea name="info">${escapeHtml(p.info || '')}</textarea></label>
            <label>Ausführliche Infos (Pop-up, optional)<textarea name="details">${escapeHtml(p.details || '')}</textarea></label>
            <label>Link<input type="text" name="link" value="${escapeAttr(p.link || '')}"></label>
            <label>Social-Media-Links (eine Zeile je Link: Label|URL)<textarea name="socials" placeholder="Instagram|https://instagram.com/...">${escapeHtml(socialsToText(p.socials))}</textarea></label>
            <label>Foto ersetzen<input type="file" name="photo" accept="image/*"><span class="hint">Ideal: Querformat (16:9) in voller Auflösung, gern 3840×2160 px (mind. 2560×1440), JPG oder PNG, bis 30 MB – wird automatisch für schnelle Ladezeiten optimiert</span></label>
          </div>
        </div>
        <div class="actions">
          <button type="submit">Speichern</button>
        </div>
      </form>
      <form method="POST" action="/admin/projects/${encodeURIComponent(p.id)}/delete" class="delete-form" onsubmit="return confirm('Projekt &quot;${escapeAttr(p.title)}&quot; wirklich löschen?');">
        <button type="submit" class="delete-btn">Projekt löschen</button>
      </form>
    </div>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Admin – martinrenner.de</title>
<style>
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%);
    color: #f8fafc;
    margin: 0;
    padding: 2rem 1rem 5rem;
  }
  .container { max-width: 900px; margin: 0 auto; }
  h1 { margin-bottom: 0.3rem; }
  p.subtitle { color: #94a3b8; margin-top: 0; margin-bottom: 2rem; }
  .message {
    background: rgba(56,189,248,0.15);
    border: 1px solid rgba(56,189,248,0.4);
    color: #38bdf8;
    padding: 0.8rem 1rem;
    border-radius: 10px;
    margin-bottom: 1.5rem;
    font-size: 0.9rem;
  }
  .project-card {
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 14px;
    padding: 1.2rem;
    margin-bottom: 1.5rem;
  }
  .row { display: flex; gap: 1.2rem; flex-wrap: wrap; }
  .thumb-preview {
    width: 120px;
    height: 80px;
    object-fit: cover;
    border-radius: 8px;
    background: rgba(255,255,255,0.08);
    flex-shrink: 0;
  }
  .thumb-empty { display: flex; align-items: center; justify-content: center; font-size: 0.75rem; color: #64748b; text-align: center; }
  .focus-picker { position: relative; width: 240px; flex-shrink: 0; align-self: flex-start; cursor: crosshair; }
  .focus-picker .thumb-preview { width: 240px; height: 135px; display: block; }
  .focus-dot {
    position: absolute;
    width: 18px;
    height: 18px;
    margin: -9px 0 0 -9px;
    border-radius: 50%;
    border: 2px solid #fff;
    background: rgba(56,189,248,0.7);
    box-shadow: 0 0 0 2px rgba(0,0,0,0.4);
    pointer-events: none;
  }
  .focus-hint { display: block; margin-top: 0.35rem; font-size: 0.7rem; color: #64748b; line-height: 1.35; }
  .focus-dot.manual { background: rgba(250,204,21,0.8); }
  .focus-reset { margin-top: 0.3rem; padding: 0.2rem 0.6rem; font-size: 0.7rem; border-radius: 999px; border: 1px solid rgba(255,255,255,0.2); background: transparent; color: #cbd5e1; cursor: pointer; }
  .fields { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 0.7rem; }
  label { font-size: 0.8rem; color: #94a3b8; display: flex; flex-direction: column; gap: 0.3rem; }
  input, textarea {
    padding: 0.6rem 0.7rem;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,0.15);
    background: rgba(255,255,255,0.05);
    color: #f8fafc;
    font-family: inherit;
    font-size: 0.9rem;
  }
  textarea { min-height: 60px; resize: vertical; }
  .hint { font-size: 0.72rem; color: #64748b; font-weight: normal; }
  .actions { margin-top: 1rem; display: flex; justify-content: space-between; align-items: center; }
  button {
    padding: 0.6rem 1.2rem;
    border-radius: 8px;
    border: none;
    background: #38bdf8;
    color: #0f172a;
    font-weight: 600;
    cursor: pointer;
    font-size: 0.9rem;
  }
  button:hover { background: #0ea5e9; }
  .delete-form { margin-top: 0.6rem; }
  .delete-btn { background: rgba(239,68,68,0.15); color: #f87171; border: 1px solid rgba(239,68,68,0.4); }
  .delete-btn:hover { background: rgba(239,68,68,0.3); }
  .new-project {
    background: rgba(255,255,255,0.03);
    border: 1px dashed rgba(255,255,255,0.25);
    border-radius: 14px;
    padding: 1.2rem;
    margin-top: 2.5rem;
  }
  .new-project h2 { margin-top: 0; font-size: 1.1rem; color: #38bdf8; }
  .news-admin-list { list-style: none; margin-bottom: 0.5rem; }
  .news-admin-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.7rem 0;
    border-bottom: 1px solid rgba(255,255,255,0.08);
  }
  .news-admin-item:last-child { border-bottom: none; }
  .news-admin-date { font-size: 0.72rem; color: #64748b; margin-bottom: 0.2rem; }
  .news-admin-title { font-size: 0.92rem; font-weight: 600; color: #f8fafc; margin-bottom: 0.15rem; }
  .news-admin-text { font-size: 0.88rem; color: #e2e8f0; }
  .news-admin-link { font-size: 0.78rem; color: #38bdf8; margin-top: 0.2rem; word-break: break-all; }
  .evt-admin-item.is-hidden > div { opacity: 0.45; }
  .evt-admin-item.is-hidden .news-admin-title { text-decoration: line-through; }
  .evt-admin-source { font-size: 0.72rem; color: #94a3b8; }
  .evt-hide-btn { width: 2.2rem; height: 2.2rem; padding: 0; font-size: 1.2rem; line-height: 1; }
  .evt-show-btn { background: rgba(56,189,248,0.15); color: #38bdf8; border: 1px solid rgba(56,189,248,0.4); white-space: nowrap; }
  .evt-show-btn:hover { background: rgba(56,189,248,0.3); }
  .home-link { display: inline-block; margin-top: 2rem; color: #94a3b8; font-size: 0.9rem; text-decoration: none; }
  .home-link:hover { text-decoration: underline; }
  @media (max-width: 560px) {
    body { padding: 1.2rem 0.8rem 4rem; }
    .project-card, .new-project { padding: 1rem; }
    .thumb-preview { width: 90px; height: 60px; }
    .focus-picker, .focus-picker .thumb-preview { width: 100%; height: auto; aspect-ratio: 16 / 9; }
    .fields { min-width: 0; }
    .actions { flex-direction: column; align-items: stretch; gap: 0.6rem; }
    .news-admin-item { flex-direction: column; align-items: stretch; gap: 0.5rem; }
  }
</style>
</head>
<body>
  <div class="container">
    <h1>🛠️ Projekte verwalten</h1>
    <p class="subtitle">Änderungen erscheinen sofort auf der Startseite.</p>
    <p class="subtitle"><a href="/admin/choerle" style="color:#38bdf8;">🎤 Chörle-Termine verwalten →</a></p>
    ${message ? `<div class="message">${escapeHtml(message)}</div>` : ''}

    ${rows || '<p>Noch keine Projekte vorhanden.</p>'}

    <div class="new-project">
      <h2>Neues Projekt hinzufügen</h2>
      <form method="POST" action="/admin/projects" enctype="multipart/form-data">
        <div class="fields">
          <label>Titel<input type="text" name="title" required></label>
          <label>Kategorie-Label<input type="text" name="eyebrow" placeholder="Projekt"></label>
          <label>Icon (Emoji, für Platzhalter)<input type="text" name="icon" maxlength="4" placeholder="🔹"></label>
          <label>Infotext (kurz, im Banner)<textarea name="info"></textarea></label>
          <label>Ausführliche Infos (Pop-up, optional)<textarea name="details"></textarea></label>
          <label>Link<input type="text" name="link" placeholder="https://..."></label>
          <label>Social-Media-Links (eine Zeile je Link: Label|URL)<textarea name="socials" placeholder="Instagram|https://instagram.com/..."></textarea></label>
          <label>Foto<input type="file" name="photo" accept="image/*"><span class="hint">Ideal: Querformat (16:9) in voller Auflösung, gern 3840×2160 px (mind. 2560×1440), JPG oder PNG, bis 30 MB – wird automatisch für schnelle Ladezeiten optimiert</span></label>
        </div>
        <div class="actions">
          <button type="submit">Projekt hinzufügen</button>
        </div>
      </form>
    </div>

    <div class="new-project">
      <h2>📇 Kontakt &amp; Rechtliches</h2>
      <p class="subtitle" style="margin-bottom:1rem;">Diese Angaben erscheinen automatisch im Impressum, in der Datenschutzerklärung und auf der Kontakt-Seite.</p>
      <form method="POST" action="/admin/settings">
        <div class="fields">
          <label>Name<input type="text" name="contactName" value="${escapeAttr(settings.contactName)}" required></label>
          <label>Straße &amp; Hausnummer<input type="text" name="street" value="${escapeAttr(settings.street)}" required></label>
          <label>PLZ<input type="text" name="zip" value="${escapeAttr(settings.zip)}" required></label>
          <label>Ort<input type="text" name="city" value="${escapeAttr(settings.city)}" required></label>
          <label>E-Mail<input type="email" name="email" value="${escapeAttr(settings.email)}" required></label>
          <label>Telefon (optional)<input type="text" name="phone" value="${escapeAttr(settings.phone || '')}"></label>
        </div>
        <div class="actions">
          <button type="submit">Speichern</button>
        </div>
      </form>
    </div>

    <div class="new-project">
      <h2>📰 News-Shoutbox</h2>
      <p class="subtitle" style="margin-bottom:1rem;">Diese kurzen Meldungen erscheinen rechts auf der Startseite (neueste zuerst).</p>
      ${
        news.length
          ? `<ul class="news-admin-list">${news
              .slice()
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
              .map(
                (n) => `<li class="news-admin-item">
                  <div>
                    <div class="news-admin-date">${escapeHtml(new Date(n.createdAt).toLocaleDateString('de-DE'))}</div>
                    ${n.title ? `<div class="news-admin-title">${escapeHtml(n.title)}</div>` : ''}
                    <div class="news-admin-text">${escapeHtml(n.text)}</div>
                    ${n.link ? `<div class="news-admin-link">🔗 ${escapeHtml(n.link)}</div>` : ''}
                  </div>
                  <form method="POST" action="/admin/news/${encodeURIComponent(n.id)}/delete" onsubmit="return confirm('Diese News-Meldung wirklich löschen?');">
                    <button type="submit" class="delete-btn">Löschen</button>
                  </form>
                </li>`
              )
              .join('')}</ul>`
          : '<p class="subtitle">Noch keine News-Meldungen vorhanden.</p>'
      }
      <form method="POST" action="/admin/news" style="margin-top:1rem;">
        <div class="fields">
          <label>Überschrift (optional)<input type="text" name="title" placeholder="Kurzer Titel"></label>
          <label>Text<textarea name="text" placeholder="Kurze aktuelle Meldung..." required></textarea></label>
          <label>Link (optional)<input type="text" name="link" placeholder="https://..."></label>
        </div>
        <div class="actions">
          <button type="submit">Meldung veröffentlichen</button>
        </div>
      </form>
    </div>

    ${voctailsIntern.renderAdminSection()}

    <div class="new-project" id="events">
      <h2>📅 Eventticker</h2>
      <p class="subtitle" style="margin-bottom:1rem;">Mit ✕ blendest du einen Termin im Ticker und in der Terminübersicht aus, mit „Einblenden“ holst du ihn zurück.</p>
      ${
        events === null
          ? '<p class="subtitle">Termine konnten gerade nicht geladen werden.</p>'
          : events.length
          ? `<ul class="news-admin-list">${events
              .map(
                (e) => `<li class="news-admin-item evt-admin-item${e.hidden ? ' is-hidden' : ''}">
                  <div>
                    <div class="news-admin-date">${escapeHtml(formatEventDate(e))} · <span class="evt-admin-source">${escapeHtml(e.source === 'voctails' ? 'Voctails' : 'Kreatief')}</span>${e.hidden ? ' · ausgeblendet' : ''}</div>
                    <div class="news-admin-title">${escapeHtml(e.title)}</div>
                    ${e.location ? `<div class="news-admin-text">${escapeHtml(e.location)}</div>` : ''}
                  </div>
                  <form method="POST" action="/admin/events/${e.hidden ? 'show' : 'hide'}">
                    <input type="hidden" name="key" value="${escapeAttr(eventKey(e))}">
                    ${
                      e.hidden
                        ? '<button type="submit" class="evt-show-btn">Einblenden</button>'
                        : '<button type="submit" class="delete-btn evt-hide-btn" title="Ausblenden" aria-label="Ausblenden">✕</button>'
                    }
                  </form>
                </li>`
              )
              .join('')}</ul>`
          : '<p class="subtitle">Keine kommenden Termine.</p>'
      }
    </div>

    <a class="home-link" href="/">&larr; zur Startseite</a>
  </div>
  <script>
    // Bildfokus: Klick ins Vorschaubild setzt den Punkt, der beim Zuschneiden (Handy) sichtbar bleibt;
    // ohne Klick gilt der vom Server automatisch ermittelte Ausschnitt.
    document.querySelectorAll('.focus-picker').forEach(function (picker) {
      var img = picker.querySelector('img');
      img.addEventListener('click', function (e) {
        var rect = img.getBoundingClientRect();
        var x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
        var y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
        x = Math.min(100, Math.max(0, x));
        y = Math.min(100, Math.max(0, y));
        picker.querySelector('input[name="focus"]').value = x + '% ' + y + '%';
        var dot = picker.querySelector('.focus-dot');
        dot.style.left = x + '%';
        dot.style.top = y + '%';
        dot.classList.add('manual');
        picker.querySelector('.focus-mode').textContent = 'von Hand gesetzt (noch speichern)';
        picker.querySelector('.focus-reset').hidden = false;
      });
      picker.querySelector('.focus-reset').addEventListener('click', function () {
        var auto = picker.dataset.auto.split(' ');
        picker.querySelector('input[name="focus"]').value = '';
        var dot = picker.querySelector('.focus-dot');
        dot.style.left = auto[0];
        dot.style.top = auto[1];
        dot.classList.remove('manual');
        picker.querySelector('.focus-mode').textContent = 'automatisch (noch speichern)';
        this.hidden = true;
      });
    });
  </script>
</body>
</html>`;
}

app.get('/admin', requireAdminAuth, async (req, res) => {
  let events = null;
  try {
    const hidden = new Set(loadHiddenEvents());
    events = (await getAllTickerEvents()).map((e) => ({ ...e, hidden: hidden.has(eventKey(e)) }));
  } catch (err) {
    console.error('Admin: Termine konnten nicht geladen werden:', err);
  }
  res.send(renderAdminPage(loadProjects(), loadSettings(), loadNews(), events));
});

app.post('/admin/events/hide', requireAdminAuth, (req, res) => {
  const key = String(req.body.key || '');
  const hidden = loadHiddenEvents();
  if (key && !hidden.includes(key)) {
    hidden.push(key);
    saveHiddenEvents(hidden);
  }
  res.redirect('/admin#events');
});

app.post('/admin/events/show', requireAdminAuth, (req, res) => {
  const key = String(req.body.key || '');
  saveHiddenEvents(loadHiddenEvents().filter((k) => k !== key));
  res.redirect('/admin#events');
});

app.post('/admin/news', requireAdminAuth, (req, res) => {
  const text = (req.body.text || '').trim();
  const title = (req.body.title || '').trim();
  const link = (req.body.link || '').trim();
  if (text) {
    const news = loadNews();
    news.push({
      id: crypto.randomUUID().slice(0, 8),
      title,
      text,
      link: link ? normalizeUrl(link) : '',
      createdAt: new Date().toISOString(),
    });
    saveNews(news);
  }
  res.redirect('/admin');
});

app.post('/admin/news/:id/delete', requireAdminAuth, (req, res) => {
  const news = loadNews().filter((n) => n.id !== req.params.id);
  saveNews(news);
  res.redirect('/admin');
});

app.post('/admin/settings', requireAdminAuth, (req, res) => {
  const settings = loadSettings();
  saveSettings({
    ...settings,
    contactName: req.body.contactName || settings.contactName,
    street: req.body.street || settings.street,
    zip: req.body.zip || settings.zip,
    city: req.body.city || settings.city,
    email: req.body.email || settings.email,
    phone: req.body.phone !== undefined ? req.body.phone : settings.phone,
  });
  res.redirect('/admin');
});

app.post('/admin/projects', requireAdminAuth, upload.single('photo'), async (req, res) => {
  const projects = loadProjects();
  const id = slugify(req.body.title) + '-' + crypto.randomUUID().slice(0, 6);
  const project = {
    id,
    title: req.body.title || 'Ohne Titel',
    eyebrow: req.body.eyebrow || 'Projekt',
    icon: req.body.icon || '🔹',
    info: req.body.info || '',
    details: req.body.details || '',
    link: normalizeUrl(req.body.link) || '#',
    image: req.file ? `/uploads/${req.file.filename}` : null,
    socials: parseSocials(req.body.socials),
  };
  if (req.file) {
    await createImageVariantsSafe(req.file.filename);
    project.autoFocus = await computeAutoFocusSafe(req.file.filename);
  }
  projects.push(project);
  saveProjects(projects);
  res.redirect('/admin');
});

app.post('/admin/projects/:id', requireAdminAuth, upload.single('photo'), async (req, res) => {
  const projects = loadProjects();
  const idx = projects.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).send('Projekt nicht gefunden.');

  const existing = projects[idx];
  let image = existing.image;
  let autoFocus = existing.autoFocus || null;
  if (req.file) {
    await createImageVariantsSafe(req.file.filename);
    autoFocus = await computeAutoFocusSafe(req.file.filename);
    deleteUploadedImage(existing.image);
    image = `/uploads/${req.file.filename}`;
  }
  // Bildfokus: leer = automatisch; neues Foto setzt immer auf automatisch zurück.
  let focus = existing.focus || null;
  if (req.file || req.body.focus === '') focus = null;
  else if (parseFocus(req.body.focus)) focus = parseFocus(req.body.focus);

  projects[idx] = {
    ...existing,
    title: req.body.title || existing.title,
    eyebrow: req.body.eyebrow || existing.eyebrow,
    icon: req.body.icon || existing.icon,
    info: req.body.info !== undefined ? req.body.info : existing.info,
    details: req.body.details !== undefined ? req.body.details : existing.details,
    link: req.body.link ? normalizeUrl(req.body.link) : existing.link,
    image,
    focus,
    autoFocus,
    socials: parseSocials(req.body.socials),
  };
  saveProjects(projects);
  res.redirect('/admin');
});

app.post('/admin/projects/:id/delete', requireAdminAuth, (req, res) => {
  const projects = loadProjects();
  const idx = projects.findIndex((p) => p.id === req.params.id);
  if (idx !== -1) {
    const [removed] = projects.splice(idx, 1);
    deleteUploadedImage(removed.image);
    saveProjects(projects);
  }
  res.redirect('/admin');
});

// --- Dropbox-Anbindung für /choerle ---

let cachedToken = null;
let tokenExpiresAt = 0;

async function getDropboxAccessToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: process.env.DROPBOX_REFRESH_TOKEN,
      client_id: process.env.DROPBOX_APP_KEY,
      client_secret: process.env.DROPBOX_APP_SECRET,
    }),
  });

  if (!res.ok) {
    throw new Error(`Dropbox token refresh fehlgeschlagen: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;
  return cachedToken;
}

function slugifyChoerle(str) {
  return slugify(str);
}

// In Dropbox liegt pro Lied ein eigener Ordner (Ordnername = Liedtitel),
// darin die PDF-Noten und die MP3-Übe-Tracks.
// Dropbox-Ordnerinhalt, 30 Sekunden zwischengespeichert: Ein Audio-Player stellt beim Abspielen
// und Spulen viele Range-Anfragen, die sonst jedes Mal zwei Dropbox-Abfragen auslösen würden.
const DROPBOX_LIST_TTL_MS = 30 * 1000;
const dropboxListCache = new Map();
function listDropboxFolder(folderPath) {
  const hit = dropboxListCache.get(folderPath);
  if (hit && hit.until > Date.now()) return hit.entries;
  const entries = (async () => {
    const token = await getDropboxAccessToken();
    const listRes = await fetch('https://api.dropboxapi.com/2/files/list_folder', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ path: folderPath, recursive: false }),
    });
    if (!listRes.ok) {
      throw new Error(`Dropbox list_folder fehlgeschlagen: ${listRes.status} ${await listRes.text()}`);
    }
    return (await listRes.json()).entries;
  })();
  dropboxListCache.set(folderPath, { entries, until: Date.now() + DROPBOX_LIST_TTL_MS });
  entries.catch(() => dropboxListCache.delete(folderPath));
  return entries;
}

async function listChoerleSongFolders() {
  const entries = await listDropboxFolder(process.env.DROPBOX_FOLDER_PATH || '');
  const folders = entries
    .filter((entry) => entry['.tag'] === 'folder')
    .map((f) => ({ title: f.name, path_lower: f.path_lower, slug: slugifyChoerle(f.name) }));

  folders.sort((a, b) => a.title.localeCompare(b.title, 'de'));
  return folders;
}

// Listet die Dateien in einem Lied-Ordner. Statt Dropbox-Temp-Links (die von
// Dropbox mit "Content-Disposition: attachment" ausgeliefert werden und sich
// deshalb nicht in einem <iframe> anzeigen lassen) liefern wir hier nur die
// Dateinamen zurück – der eigentliche Datei-Inhalt läuft über die eigene
// Proxy-Route /choerle/:slug/file/:filename weiter unten.
async function getSongFiles(folderPathLower) {
  const files = (await listDropboxFolder(folderPathLower)).filter((entry) => entry['.tag'] === 'file');

  const pdf = files.find((f) => /\.pdf$/i.test(f.name)) || null;
  const audio = files
    .filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  return {
    pdf: pdf ? { name: pdf.name } : null,
    audio: audio.map((a) => ({ name: a.name })),
  };
}

async function findSongFile(folderPathLower, filename) {
  return (await listDropboxFolder(folderPathLower)).find((e) => e['.tag'] === 'file' && e.name === filename) || null;
}

// Dropbox verlangt für HTTP-Header (Dropbox-API-Arg) reines ASCII. Nicht-ASCII-
// Zeichen (Umlaute etc.) werden als \uXXXX escaped, wie von der Dropbox-API gefordert.
function asciiSafeJson(obj) {
  return JSON.stringify(obj).replace(/[-￿]/g, (c) => '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4));
}

const CHOERLE_MIME_TYPES = {
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
};

// Sortiert Übe-Tracks: SATB/SAB (Gesamtaufnahme) ganz oben, dann einzelne
// Stimmen in der Reihenfolge Sopran-Alt-Tenor-Bariton-Bass, unerkannte
// Tracks danach, Playback ganz unten.
function classifyChoerleTrack(name) {
  const n = name.toLowerCase();
  if (/\b(satb|sab)\b/.test(n)) return 0;
  if (/\bsopran/.test(n)) return 1;
  if (/\balt\b/.test(n)) return 2;
  if (/\btenor/.test(n)) return 3;
  if (/\bbariton/.test(n)) return 4;
  if (/\bbass\b/.test(n)) return 5;
  if (/\bplayback\b/.test(n)) return 7;
  return 6;
}

function sortChoerleTracks(files) {
  return [...files].sort((a, b) => {
    const ra = classifyChoerleTrack(a.name);
    const rb = classifyChoerleTrack(b.name);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, 'de');
  });
}

const COOKIE_BANNER_BLOCK = `
  <div class="cookie-banner" id="cookie-banner">
    <p>Diese Website verwendet ausschließlich technisch notwendige Funktionen – keine Cookies zu Tracking- oder Marketingzwecken. Mehr dazu in der <a href="/datenschutz.html">Datenschutzerklärung</a>.</p>
    <button id="cookie-banner-ok">Verstanden</button>
  </div>
  <script>
    (function () {
      var KEY = 'cookie_notice_ack_v1';
      var banner = document.getElementById('cookie-banner');
      if (banner && !localStorage.getItem(KEY)) {
        banner.style.display = 'flex';
      }
      var btn = document.getElementById('cookie-banner-ok');
      if (btn) {
        btn.addEventListener('click', function () {
          try { localStorage.setItem(KEY, '1'); } catch (e) {}
          banner.style.display = 'none';
        });
      }
    })();
  </script>`;

const LEGAL_FOOTER_BLOCK = `
  <div class="legal-footer">
    <a href="/impressum.html">Impressum</a>
    <a href="/datenschutz.html">Datenschutz</a>
    <a href="/kontakt">Kontakt</a>
  </div>
  <script src="/links.js" defer></script>
  <script src="/ticker.js" defer></script>`;

// --- Frühstücks-Chörle: Passwortschutz für Übe-Tracks & Noten ---
// Ein gemeinsames Passwort für alle Mitsingenden. Groß-/Kleinschreibung egal,
// "ö" darf auch als "oe" geschrieben werden (chörle = Chörle = choerle).
const CHOERLE_COOKIE = 'choerle_auth';
const CHOERLE_COOKIE_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;

function normalizeChoerlePassword(pw) {
  return String(pw || '')
    .trim()
    .toLowerCase()
    .normalize('NFC')
    .replace(/ö/g, 'oe')
    .replace(/ä/g, 'ae')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

const CHOERLE_PASSWORD = normalizeChoerlePassword(process.env.CHOERLE_PASSWORD || 'choerle');
// Das Cookie hängt am Passwort: wird es geändert, müssen alle das neue eingeben.
const CHOERLE_TOKEN = crypto
  .createHash('sha256')
  .update(`choerle-v1:${CHOERLE_PASSWORD}:${process.env.CHOERLE_SECRET || ''}`)
  .digest('hex');

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function hasChoerleAccess(req) {
  const value = readCookie(req, CHOERLE_COOKIE);
  if (!value || value.length !== CHOERLE_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(CHOERLE_TOKEN));
}

function requireChoerleAccess(req, res, next) {
  if (hasChoerleAccess(req)) return next();
  res.status(401).json({ ok: false, needsPassword: true });
}

// Schutz gegen Durchprobieren: max. 10 Fehlversuche pro IP in 10 Minuten.
const choerleFailedLogins = new Map();
const CHOERLE_LOGIN_WINDOW_MS = 10 * 60 * 1000;

app.post('/api/choerle/login', (req, res) => {
  // Hinter Cloudflare/Railway ist req.ip nur die Proxy-Adresse.
  const ip = besucherIp(req);
  const now = Date.now();
  const attempts = (choerleFailedLogins.get(ip) || []).filter((t) => now - t < CHOERLE_LOGIN_WINDOW_MS);
  if (attempts.length >= 10) {
    return res.status(429).json({ ok: false, error: 'Zu viele Versuche. Bitte in ein paar Minuten erneut probieren.' });
  }
  if (normalizeChoerlePassword((req.body || {}).password) !== CHOERLE_PASSWORD) {
    attempts.push(now);
    choerleFailedLogins.set(ip, attempts);
    return res.status(401).json({ ok: false, error: 'Das Passwort stimmt leider nicht.' });
  }
  choerleFailedLogins.delete(ip);
  res.cookie(CHOERLE_COOKIE, CHOERLE_TOKEN, {
    maxAge: CHOERLE_COOKIE_MAX_AGE_MS,
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
    path: '/',
  });
  res.json({ ok: true });
});

app.get('/api/choerle/songs', requireChoerleAccess, async (req, res) => {
  try {
    const folders = await listChoerleSongFolders();
    res.json({ ok: true, songs: folders.map((f) => ({ slug: f.slug, title: f.title })) });
  } catch (err) {
    console.error(err);
    res.status(502).json({ ok: false, error: 'Die Lieder konnten gerade nicht geladen werden. Bitte später erneut versuchen.' });
  }
});

app.get('/api/choerle/songs/:slug', requireChoerleAccess, async (req, res) => {
  try {
    const folders = await listChoerleSongFolders();
    const folder = folders.find((f) => f.slug === req.params.slug);
    if (!folder) return res.status(404).json({ ok: false, error: 'Dieses Lied wurde nicht gefunden.' });
    const { pdf, audio } = await getSongFiles(folder.path_lower);
    const fileUrl = (name) => `/choerle/${folder.slug}/file/${encodeURIComponent(name)}`;
    res.json({
      ok: true,
      song: {
        slug: folder.slug,
        title: folder.title,
        pdf: pdf ? { name: pdf.name, url: fileUrl(pdf.name) } : null,
        audio: sortChoerleTracks(audio).map((a) => ({ name: a.name, url: fileUrl(a.name) })),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(502).json({ ok: false, error: 'Das Lied konnte gerade nicht geladen werden. Bitte später erneut versuchen.' });
  }
});

// --- Geräte-Sync für Cues/Loops im Übe-Player (3-Wort-Code wie im Playback-Tool) ---
// Gespeichert wird nur der Hash des Codes und je Track-Adresse die Zeitpunkte.
const CHOERLE_SYNC_FILE = path.join(DATA_DIR, 'choerle-sync.json');
const CHOERLE_WORDS = require('./words');
let choerleSync = { users: {} };
try {
  if (fs.existsSync(CHOERLE_SYNC_FILE)) choerleSync = JSON.parse(fs.readFileSync(CHOERLE_SYNC_FILE, 'utf8'));
} catch (err) {
  console.error('choerle-sync.json konnte nicht gelesen werden:', err);
}
let choerleSyncTimer = null;
function saveChoerleSync() {
  clearTimeout(choerleSyncTimer);
  choerleSyncTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = CHOERLE_SYNC_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(choerleSync));
    fs.renameSync(tmp, CHOERLE_SYNC_FILE);
  }, 300);
}

const normChoerleCode = (c) => String(c || '').toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .split(/[^a-z0-9]+/).filter(Boolean).join('-');
const choerleCodeKey = (c) => crypto.createHash('sha256').update('choerle-sync:' + normChoerleCode(c)).digest('hex');

function cleanChoerleMarks(rec) {
  const time = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v) * 100) / 100));
  // Cues: { t: Zeitpunkt, n: Name } – ältere Stände speichern nur den Zeitpunkt als Zahl
  const cues = new Map();
  for (const c of (Array.isArray(rec && rec.cues) ? rec.cues : []).slice(0, 100)) {
    const t = time(c && typeof c === 'object' ? c.t : c);
    if (t === null || cues.has(t)) continue;
    const n = c && typeof c === 'object' ? String(c.n || '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    cues.set(t, { t, n });
  }
  return {
    cues: [...cues.values()].sort((x, y) => x.t - y.t),
    a: time(rec && rec.a),
    b: time(rec && rec.b),
    loop: !!(rec && rec.loop),
    updatedAt: Math.min(Date.now() + 60000, Number(rec && rec.updatedAt) || 0),
  };
}

function mergeChoerleMarks(target, incoming) {
  for (const [url, rec] of Object.entries(incoming || {}).slice(0, 2000)) {
    if (!/^\/choerle\/[^\s]{1,400}$/.test(url)) continue;
    const clean = cleanChoerleMarks(rec);
    if (!target[url] || clean.updatedAt > (target[url].updatedAt || 0)) target[url] = clean;
  }
  return target;
}

// Bremse gegen Durchprobieren von Codes und gegen Spam
const choerleSyncLimits = new Map();
function choerleLimited(key, max, windowMs) {
  const now = Date.now();
  const e = choerleSyncLimits.get(key);
  if (!e || e.reset < now) {
    choerleSyncLimits.set(key, { n: 0, reset: now + windowMs });
    return false;
  }
  return e.n >= max;
}
function choerleHit(key) {
  const e = choerleSyncLimits.get(key);
  if (e) e.n++;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, e] of choerleSyncLimits) if (e.reset < now) choerleSyncLimits.delete(k);
}, 10 * 60 * 1000).unref();

app.post('/api/choerle/sync/new', requireChoerleAccess, (req, res) => {
  const key = 'new:' + besucherIp(req);
  if (choerleLimited(key, 20, 60 * 60 * 1000)) return res.status(429).json({ ok: false, error: 'Zu viele Anfragen, bitte später erneut versuchen.' });
  choerleHit(key);
  let code;
  do {
    code = Array.from({ length: 3 }, () => CHOERLE_WORDS[crypto.randomInt(CHOERLE_WORDS.length)]).join('-');
  } while (choerleSync.users[choerleCodeKey(code)]);
  const user = { marks: mergeChoerleMarks({}, (req.body || {}).marks), createdAt: Date.now(), updatedAt: Date.now() };
  choerleSync.users[choerleCodeKey(code)] = user;
  saveChoerleSync();
  res.json({ ok: true, code, marks: user.marks });
});

// Abgleich: Server übernimmt neuere Einträge und liefert den zusammengeführten Stand zurück
app.post('/api/choerle/sync', requireChoerleAccess, (req, res) => {
  const key = 'code:' + besucherIp(req);
  if (choerleLimited(key, 10, 15 * 60 * 1000)) return res.status(429).json({ ok: false, error: 'Zu viele falsche Codes. Bitte in 15 Minuten erneut versuchen.' });
  const user = choerleSync.users[choerleCodeKey((req.body || {}).code)];
  if (!user) {
    choerleHit(key);
    return res.status(404).json({ ok: false, error: 'Diesen Sync-Code gibt es nicht.' });
  }
  mergeChoerleMarks(user.marks, req.body.marks);
  user.updatedAt = Date.now();
  saveChoerleSync();
  res.json({ ok: true, code: normChoerleCode(req.body.code), marks: user.marks });
});

// Auftrittstermine abfragen: Zu-/Absage, Register, Zusatzfragen (siehe choerle-termine.js)
require('./choerle-termine')(app, { DATA_DIR, requireChoerleAccess, requireAdminAuth, escapeHtml });

// Vollbild: Noten und Übe-Tracks auf einer eigenen Seite (Liederauswahl bzw. ein Lied)
function sendChoerleFullPage(req, res) {
  res.set('X-Robots-Tag', 'noindex');
  res.sendFile(path.join(__dirname, 'public', 'choerle-vollbild.html'));
}
app.get('/choerle/vollbild', sendChoerleFullPage);
app.get('/choerle/:slug/vollbild', sendChoerleFullPage);

// PDF.js (Noten-Anzeige auf der Vollbild-Seite) – lokal ausgeliefert, kein externer Dienst
app.use('/vendor/pdfjs', express.static(path.join(__dirname, 'node_modules', 'pdfjs-dist', 'legacy', 'build'), { maxAge: '30d' }));

// /choerle und /choerle/<lied> bleiben als Direktlinks erhalten: Sie liefern die
// Startseite aus, die dort automatisch die Übe-Tracks über dem Chörle-Foto öffnet.
function sendHomePage(req, res) {
  res.set('X-Robots-Tag', 'noindex');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
}
app.get('/choerle', sendHomePage);
app.get('/choerle/:slug', sendHomePage);

// Proxy: liefert PDF/MP3-Inhalte direkt von Dropbox aus, mit korrektem
// Content-Type und "inline" (Ansehen/Abspielen) oder "attachment" (?download=1)
// als Content-Disposition. Unterstützt HTTP-Range-Requests fürs Vor-/Zurückspulen
// bei Audiodateien.
app.get('/choerle/:slug/file/:filename', async (req, res) => {
  if (!hasChoerleAccess(req)) return res.status(401).send('Bitte zuerst unter /choerle das Passwort eingeben.');
  try {
    const folders = await listChoerleSongFolders();
    const folder = folders.find((f) => f.slug === req.params.slug);
    if (!folder) return res.status(404).send('Lied nicht gefunden.');

    const file = await findSongFile(folder.path_lower, req.params.filename);
    if (!file) return res.status(404).send('Datei nicht gefunden.');

    const token = await getDropboxAccessToken();
    const dropboxHeaders = {
      Authorization: `Bearer ${token}`,
      // Der Dropbox-API-Arg-Header muss reines ASCII sein; Umlaute & Sonderzeichen
      // in Dateinamen (z. B. "Über sieben Brücken") müssen als \uXXXX escaped werden,
      // sonst antwortet Dropbox mit "path/not_found".
      'Dropbox-API-Arg': asciiSafeJson({ path: file.path_lower }),
    };
    // Browser-Cache: Dateiversion als ETag – unveränderte Dateien werden nicht erneut aus Dropbox geladen
    const etag = file.content_hash ? `"${file.content_hash}"` : null;
    if (etag) {
      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      if (req.headers['if-none-match'] === etag) return res.status(304).end();
    }
    const ifRange = req.headers['if-range'];
    if (req.headers.range && (!ifRange || ifRange === etag)) dropboxHeaders.Range = req.headers.range;

    const dropboxRes = await fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: dropboxHeaders,
    });

    if (!dropboxRes.ok && dropboxRes.status !== 206) {
      console.error('Dropbox download fehlgeschlagen:', dropboxRes.status, await dropboxRes.text());
      return res.status(502).send('Fehler beim Laden der Datei.');
    }

    const ext = path.extname(file.name).toLowerCase();
    const mime = CHOERLE_MIME_TYPES[ext] || 'application/octet-stream';
    const disposition = req.query.download ? 'attachment' : 'inline';
    const safeName = file.name.replace(/[^\w.\- ]/g, '_');

    res.status(dropboxRes.status);
    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    const contentRange = dropboxRes.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);
    const contentLength = dropboxRes.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    Readable.fromWeb(dropboxRes.body).pipe(res);
  } catch (err) {
    console.error(err);
    res.status(500).send('Fehler beim Laden der Datei.');
  }
});

// --- Wellenform der Übe-Tracks ---
// Wird pro Datei-Version (Dropbox content_hash) einmal berechnet und in DATA_DIR
// zwischengespeichert. Die Datei wird dabei gestreamt, nicht komplett in den Speicher geladen.
const CHOERLE_PEAKS_DIR = path.join(DATA_DIR, 'choerle-peaks');
const CHOERLE_PEAK_COUNT = 800;
const choerlePeaksMemo = new Map();
let choerlePeaksQueue = Promise.resolve();

// Sammelt den lautesten Wert je Block; am Ende auf CHOERLE_PEAK_COUNT Werte (0–100) verdichtet.
function createPeakCollector() {
  const BLOCK = 1024;
  const blocks = [];
  let cur = 0;
  let n = 0;
  let samples = 0;
  let sampleRate = 0;
  return {
    add(channels, count, rate) {
      sampleRate = rate;
      samples += count;
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < channels.length; c++) {
          const v = Math.abs(channels[c][i]);
          if (v > cur) cur = v;
        }
        if (++n === BLOCK) {
          blocks.push(cur);
          cur = 0;
          n = 0;
        }
      }
    },
    result() {
      if (n) blocks.push(cur);
      if (!blocks.length || !sampleRate) return null;
      const count = Math.min(CHOERLE_PEAK_COUNT, blocks.length);
      const out = new Array(count).fill(0);
      blocks.forEach((v, i) => {
        const k = Math.min(count - 1, Math.floor((i * count) / blocks.length));
        if (v > out[k]) out[k] = v;
      });
      const max = Math.max(...out) || 1;
      return { duration: Math.round((samples / sampleRate) * 1000) / 1000, peaks: out.map((v) => Math.round((v / max) * 100)) };
    },
  };
}

async function mp3Peaks(chunks) {
  const { MPEGDecoder } = await import('mpg123-decoder');
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const peaks = createPeakCollector();
  try {
    for await (const chunk of chunks) {
      for (let off = 0; off < chunk.length; off += 65536) {
        const r = decoder.decode(chunk.subarray(off, off + 65536));
        if (r.samplesDecoded) peaks.add(r.channelData, r.samplesDecoded, r.sampleRate);
      }
    }
  } finally {
    decoder.free();
  }
  return peaks.result();
}

// WAV: PCM 16/24/32 Bit oder Float32
async function wavPeaks(chunks) {
  const peaks = createPeakCollector();
  let head = Buffer.alloc(0);
  let fmt = null;
  let rest = Buffer.alloc(0);
  let remaining = 0; // Bytes im data-Abschnitt (danach folgen evtl. Metadaten)
  for await (const chunk of chunks) {
    let buf = Buffer.from(chunk);
    if (!fmt) {
      head = Buffer.concat([head, buf]);
      if (head.length < 12) continue;
      if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') return null;
      let pos = 12;
      let info = null;
      let dataStart = -1;
      while (pos + 8 <= head.length) {
        const id = head.toString('ascii', pos, pos + 4);
        const size = head.readUInt32LE(pos + 4);
        if (id === 'fmt ' && pos + 8 + 16 <= head.length) {
          const format = head.readUInt16LE(pos + 8);
          info = {
            float: format === 3 || (format === 0xfffe && head.readUInt16LE(pos + 32) === 3),
            channels: head.readUInt16LE(pos + 10),
            rate: head.readUInt32LE(pos + 12),
            bits: head.readUInt16LE(pos + 22),
          };
        }
        if (id === 'data') {
          dataStart = pos + 8;
          remaining = size;
          break;
        }
        pos += 8 + size + (size % 2);
      }
      if (dataStart < 0) {
        if (head.length > 1024 * 1024) return null;
        continue;
      }
      if (!info || !info.channels || ![16, 24, 32].includes(info.bits)) return null;
      fmt = info;
      buf = head.subarray(dataStart);
    }
    if (remaining <= 0) break;
    if (buf.length > remaining) buf = buf.subarray(0, remaining);
    remaining -= buf.length;
    buf = rest.length ? Buffer.concat([rest, buf]) : buf;
    const bytes = fmt.bits / 8;
    const frame = bytes * fmt.channels;
    const frames = Math.floor(buf.length / frame);
    const channels = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < fmt.channels; c++) {
        const o = i * frame + c * bytes;
        let v;
        if (fmt.float) v = buf.readFloatLE(o);
        else if (fmt.bits === 16) v = buf.readInt16LE(o) / 32768;
        else if (fmt.bits === 24) v = buf.readIntLE(o, 3) / 8388608;
        else v = buf.readInt32LE(o) / 2147483648;
        channels[c][i] = v;
      }
    }
    peaks.add(channels, frames, fmt.rate);
    rest = Buffer.from(buf.subarray(frames * frame));
  }
  return peaks.result();
}

async function computeChoerlePeaks(file) {
  const ext = path.extname(file.name).toLowerCase();
  const calc = ext === '.mp3' ? mp3Peaks : ext === '.wav' ? wavPeaks : null;
  if (!calc) return null;
  const token = await getDropboxAccessToken();
  const dropboxRes = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Dropbox-API-Arg': asciiSafeJson({ path: file.path_lower }) },
  });
  if (!dropboxRes.ok) throw new Error(`Dropbox download fehlgeschlagen: ${dropboxRes.status}`);
  return calc(Readable.fromWeb(dropboxRes.body));
}

function getChoerlePeaks(file) {
  const key = crypto.createHash('sha256').update(file.path_lower + ':' + (file.content_hash || file.rev || '')).digest('hex').slice(0, 32);
  if (choerlePeaksMemo.has(key)) return choerlePeaksMemo.get(key);
  const cacheFile = path.join(CHOERLE_PEAKS_DIR, key + '.json');
  // Immer nur eine Datei gleichzeitig berechnen (Speicher/CPU schonen)
  const job = choerlePeaksQueue.then(async () => {
    try {
      return JSON.parse(await fs.promises.readFile(cacheFile, 'utf8'));
    } catch (e) {}
    const result = await computeChoerlePeaks(file);
    if (result) {
      await fs.promises.mkdir(CHOERLE_PEAKS_DIR, { recursive: true });
      await fs.promises.writeFile(cacheFile, JSON.stringify(result));
    }
    return result;
  });
  choerlePeaksQueue = job.catch(() => {});
  choerlePeaksMemo.set(key, job);
  job.catch(() => choerlePeaksMemo.delete(key));
  return job;
}

app.get('/choerle/:slug/peaks/:filename', async (req, res) => {
  if (!hasChoerleAccess(req)) return res.status(401).json({ ok: false });
  try {
    const folders = await listChoerleSongFolders();
    const folder = folders.find((f) => f.slug === req.params.slug);
    const file = folder && (await findSongFile(folder.path_lower, req.params.filename));
    if (!file) return res.status(404).json({ ok: false });
    const result = await getChoerlePeaks(file);
    if (!result) return res.status(415).json({ ok: false });
    res.set('Cache-Control', 'private, max-age=3600');
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Wellenform fehlgeschlagen:', err);
    res.status(500).json({ ok: false });
  }
});

// Die Formulare (Anfrage Veranstaltungstechnik, Kontakt) liegen als Overlay auf der
// Startseite – die alten Unterseiten leiten dorthin weiter.
app.get('/vt', (req, res) => {
  res.redirect(302, '/?p=veranstaltungstechnik&form=anfrage');
});

app.get('/api/captcha', (req, res) => {
  const { question, token } = createCaptcha();
  res.json({ question, token });
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.post('/api/vt-anfrage', async (req, res) => {
  const {
    name,
    email,
    phone,
    eventDate,
    eventType,
    material,
    message,
    captchaAnswer,
    captchaToken,
    website, // Honeypot
  } = req.body || {};

  // Honeypot: Bots ausfüllen dieses versteckte Feld. Wir tun so, als wäre alles ok.
  if (website) {
    return res.json({ ok: true });
  }

  if (!name || !email || !eventDate || !eventType) {
    return res.status(400).json({ ok: false, error: 'Bitte fülle alle Pflichtfelder aus.' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
  }
  if (!verifyCaptcha(captchaToken, captchaAnswer)) {
    return res.status(400).json({ ok: false, error: 'Die Rechenaufgabe wurde nicht richtig gelöst (oder ist abgelaufen). Bitte erneut versuchen.', captchaExpired: true });
  }

  const transporter = getMailTransporter();
  if (!transporter) {
    console.error('Materialanfrage: Mailversand ist nicht konfiguriert (SMTP_HOST/SMTP_USER/SMTP_PASS fehlen).');
    return res.status(503).json({ ok: false, error: 'Der Versand ist aktuell nicht konfiguriert. Bitte schreib mir direkt eine E-Mail.' });
  }

  const settings = loadSettings();
  const materialText = material && String(material).trim() ? material : '– (nicht angegeben)';

  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: process.env.CONTACT_TO || settings.email,
      replyTo: email,
      subject: `Anfrage Veranstaltungstechnik über martinrenner.de von ${name}`,
      text: `Neue Anfrage Veranstaltungstechnik über martinrenner.de\n\n` +
        `Name: ${name}\n` +
        `E-Mail: ${email}\n` +
        `${phone ? `Telefon: ${phone}\n` : ''}` +
        `Veranstaltungsdatum: ${eventDate}\n` +
        `Veranstaltungsart: ${eventType}\n` +
        `\nGewünschtes Material:\n${materialText}\n` +
        `${message ? `\nWeitere Anmerkungen:\n${message}\n` : ''}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Materialanfrage: Mailversand fehlgeschlagen:', err);
    res.status(502).json({ ok: false, error: `Beim Versand ist ein Fehler aufgetreten. Bitte schreib mir direkt an ${settings.email}.` });
  }
});

app.post('/api/kontakt', async (req, res) => {
  const { name, email, message, captchaAnswer, captchaToken, website, source } = req.body || {};

  // Honeypot: Ein verstecktes Feld, das nur Bots ausfüllen. Wird es befüllt,
  // tun wir so, als hätte alles geklappt, ohne wirklich etwas zu versenden.
  if (website) {
    return res.json({ ok: true });
  }

  if (!name || !email || !message || !String(message).trim()) {
    return res.status(400).json({ ok: false, error: 'Bitte fülle alle Felder aus.' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: 'Bitte eine gültige E-Mail-Adresse eingeben.' });
  }
  if (!verifyCaptcha(captchaToken, captchaAnswer)) {
    return res.status(400).json({ ok: false, error: 'Die Rechenaufgabe wurde nicht richtig gelöst (oder ist abgelaufen). Bitte erneut versuchen.', captchaExpired: true });
  }

  const settings = loadSettings();
  const transporter = getMailTransporter();
  if (!transporter) {
    console.error('Kontaktformular: Mailversand ist nicht konfiguriert (SMTP_HOST/SMTP_USER/SMTP_PASS fehlen).');
    return res.status(503).json({ ok: false, error: `Der Mailversand ist aktuell nicht konfiguriert. Bitte schreib mir direkt an ${settings.email}.` });
  }

  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: process.env.CONTACT_TO || settings.email,
      replyTo: email,
      subject: `Kontaktanfrage von ${name} über ${source === 'voctails' ? 'die Voctails-Seite' : 'martinrenner.de'}`,
      text: `Name: ${name}\nE-Mail: ${email}\n\nNachricht:\n${message}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Kontaktformular: Mailversand fehlgeschlagen:', err);
    res.status(502).json({ ok: false, error: `Beim Versand ist ein Fehler aufgetreten. Bitte schreib mir direkt an ${settings.email}.` });
  }
});

// --- Eventticker (unten auf allen Seiten): nächste Termine von Kreatief + Voctails ---
const KREATIEF_API_URL = 'https://api.kreatief-neckarsulm.de/frontend/veranstaltung/list-items';
const KREATIEF_EVENT_URL = 'https://www.kreatief-neckarsulm.de/veranstaltungen/';
const KREATIEF_ORGANIZER_ID = 1; // nur Kreatief-eigene Termine, keine Fremdveranstalter
const KONZERTMEISTER_URL = process.env.KONZERTMEISTER_URL ||
  'https://rest.konzertmeister.app/api/v3/org/OALS_61f21604-97b8-4e79-bd31-f16cc0332b78/upcomingappointments?types=2&showDescription=false&onlyPublicsite=false&limit=30&display=light&lang=de&hash=454c4cfbeb43c2de3d4263cf0d5bbf14f0e6b5cf8879aae8ca970088140fa104';
// Konzertmeister verlinkt je Termin nur eine iCal-Datei – Klick führt daher zur Konzertseite der Voctails.
const VOCTAILS_EVENTS_URL = 'https://www.martinrenner.de/voctails/#konzerte';
const TICKER_CACHE_TTL_MS = 30 * 60 * 1000;
// Alle kommenden Termine für die aufklappbare Übersicht; der Ticker selbst zeigt nur die ersten 10.
const TICKER_MAX_ITEMS = 100;
const tickerCache = { kreatief: null, voctails: null, fetchedAt: 0, pending: null };

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'martinrenner.de Eventticker' } });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    return res;
  } finally {
    clearTimeout(t);
  }
}

async function fetchKreatiefEvents() {
  const res = await fetchWithTimeout(KREATIEF_API_URL, 10000);
  const list = await res.json();
  if (!Array.isArray(list)) return [];
  return list
    .filter((e) => e && e.showEvent !== false && !e.cancelledReason && e.organizer === KREATIEF_ORGANIZER_ID && e.date)
    .map((e) => ({
      source: 'kreatief',
      title: String(e.name || '').trim(),
      start: e.date,
      location: e.locationTextname || '',
      url: KREATIEF_EVENT_URL + encodeURIComponent(e.id),
      // Zusatzangaben für die Konzertliste der Voctails-Seite (Einlass, Preise, Restkarten)
      doors: e.doors || null,
      priceNormal: e.priceNormal,
      priceReduced: e.priceReduced,
      pricePresale: e.pricePresale,
      pricePresaleReduced: e.pricePresaleReduced,
      remainingTickets: e.remainingTickets,
    }));
}

function decodeEntities(str) {
  return String(str)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&([aou])uml;/gi, (m, c) => ({ a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' }[c]))
    .replace(/&szlig;/g, 'ß')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(parseInt(n, 10)));
}

function kmText(html, cls) {
  const m = html.match(new RegExp(`class="(?:[^"]*\\s)?${cls}(?:\\s[^"]*)?"[^>]*>([\\s\\S]*?)</`, 'i'));
  return m ? decodeEntities(m[1].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
}

const KM_MONTHS = { jan: 0, feb: 1, mär: 2, mae: 2, mar: 2, apr: 3, mai: 4, jun: 5, jul: 6, aug: 7, sep: 8, okt: 9, nov: 10, dez: 11 };

// Wandelt eine Uhrzeit in Europe/Berlin in einen UTC-Zeitpunkt um (berücksichtigt Sommer-/Winterzeit).
function berlinToIso(year, month, day, hour, minute) {
  const guess = Date.UTC(year, month, day, hour, minute);
  const berlin = new Date(new Date(guess).toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
  const utc = new Date(new Date(guess).toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess - (berlin - utc)).toISOString();
}

// Konzertmeister liefert kein JSON, sondern ein HTML-Widget – daraus die Termine auslesen.
async function fetchVoctailsEvents() {
  const res = await fetchWithTimeout(KONZERTMEISTER_URL, 10000);
  const html = await res.text();
  const parts = html.split(/(?=<div[^>]*class="(?:[^"]*\s)?km-list-item(?:\s[^"]*)?")/i).slice(1);
  const now = new Date();
  const events = [];
  const seen = new Set();
  for (const part of parts) {
    const title = kmText(part, 'km-appointment-name');
    const day = parseInt(kmText(part, 'km-date'), 10);
    const monthKey = kmText(part, 'km-month').toLowerCase().replace('.', '').slice(0, 3);
    const month = KM_MONTHS[monthKey];
    if (!title || !Number.isFinite(day) || month === undefined) continue;
    if (/class="(?:[^"]*\s)?km-app-date\s(?:[^"]*\s)?cancelled[\s"]/i.test(part)) continue;
    const timeMatch = kmText(part, 'km-time').match(/(\d{1,2})[:.](\d{2})/);
    const yearMatch = kmText(part, 'km-year').match(/\d{4}/);
    let year = yearMatch ? parseInt(yearMatch[0], 10) : now.getFullYear();
    if (!yearMatch && new Date(year, month, day + 1) < now) year += 1;
    const start = berlinToIso(year, month, day, timeMatch ? +timeMatch[1] : 0, timeMatch ? +timeMatch[2] : 0);
    const url = VOCTAILS_EVENTS_URL;
    const key = title + start;
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({ source: 'voctails', title, start, location: kmText(part, 'km-location'), url, allDay: !timeMatch });
  }
  return events;
}

async function refreshTicker() {
  const [kreatief, voctails] = await Promise.allSettled([fetchKreatiefEvents(), fetchVoctailsEvents()]);
  // Bei einem Fehler den letzten erfolgreichen Stand der jeweiligen Quelle weiterverwenden.
  if (kreatief.status === 'fulfilled') tickerCache.kreatief = kreatief.value;
  else console.error('Eventticker: Kreatief-Abruf fehlgeschlagen:', kreatief.reason && kreatief.reason.message);
  if (voctails.status === 'fulfilled') tickerCache.voctails = voctails.value;
  else console.error('Eventticker: Konzertmeister-Abruf fehlgeschlagen:', voctails.reason && voctails.reason.message);
  tickerCache.fetchedAt = Date.now();
}

// Im Admin ausgeblendete Termine (Schlüssel aus Quelle, Beginn und Titel).
function eventKey(e) {
  return `${e.source}|${e.start}|${e.title}`;
}

function loadHiddenEvents() {
  try {
    const list = JSON.parse(fs.readFileSync(HIDDEN_EVENTS_FILE, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveHiddenEvents(list) {
  // Vergangene Termine aufräumen, damit die Liste nicht endlos wächst.
  const cutoff = Date.now() - 2 * 24 * 60 * 60 * 1000;
  const keep = list.filter((k) => {
    const t = new Date(String(k).split('|')[1]).getTime();
    return !Number.isFinite(t) || t >= cutoff;
  });
  fs.writeFileSync(HIDDEN_EVENTS_FILE, JSON.stringify(keep, null, 2));
}

function formatEventDate(e) {
  const opts = { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' };
  if (!e.allDay) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
  return new Date(e.start).toLocaleString('de-DE', opts);
}

async function getAllTickerEvents() {
  if (Date.now() - tickerCache.fetchedAt > TICKER_CACHE_TTL_MS) {
    if (!tickerCache.pending) {
      tickerCache.pending = refreshTicker().finally(() => {
        tickerCache.pending = null;
      });
    }
    await tickerCache.pending;
  }
  const cutoff = Date.now() - 2 * 60 * 60 * 1000; // laufende Veranstaltungen noch kurz anzeigen
  return [...(tickerCache.kreatief || []), ...(tickerCache.voctails || [])]
    .filter((e) => new Date(e.start).getTime() >= cutoff)
    .sort((a, b) => new Date(a.start) - new Date(b.start))
    .slice(0, TICKER_MAX_ITEMS);
}

async function getTickerEvents() {
  const hidden = new Set(loadHiddenEvents());
  return (await getAllTickerEvents()).filter((e) => !hidden.has(eventKey(e)));
}

// Konzertliste der Voctails-Seite: die Voctails-Konzerte aus dem Kreatief-Ticketshop
// (www.kreatief-neckarsulm.de) mit Einlass, Preisen und Ticket-Link. Konzertmeister
// liefert nur interne Termine ohne Ticketing und wird hier nicht mehr verwendet.
app.get('/api/voctails-events', async (req, res) => {
  try {
    const items = (await getTickerEvents()).filter((e) => e.source === 'kreatief' && /voctails/i.test(e.title));
    res.set('Cache-Control', 'public, max-age=60');
    // Ticketshop noch nie erreicht → die Seite zeigt ihre fest eingetragenen Konzerte.
    res.json({ items, fallback: tickerCache.kreatief === null });
  } catch (err) {
    console.error('Voctails-Termine:', err);
    res.json({ items: [], fallback: true });
  }
});

app.get('/api/events-ticker', async (req, res) => {
  try {
    // Nur die Felder, die der Ticker braucht – Preise und Restkarten bleiben der Voctails-Seite vorbehalten.
    const items = (await getTickerEvents()).map(({ source, title, start, location, url, allDay }) => ({ source, title, start, location, url, allDay }));
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ items });
  } catch (err) {
    console.error('Eventticker:', err);
    res.json({ items: [] });
  }
});

require('./signatur')(app, { getTickerEvents });

const httpServer = app.listen(PORT, () => {
  console.log(`Server läuft auf Port ${PORT}`);
  ensureAllImageVariants();
});
// Große Uploads (Chor X Ablage bis 95 MB) über langsame Leitungen: Node-Standard wären 5 Minuten
httpServer.requestTimeout = 30 * 60000;

// WebSocket-Weiterleitung für das Licht-Tool (/licht/ = Bedienung, /licht/bruecke = Brücke im Kreatief)
httpServer.on('upgrade', (req, socket, head) => {
  // Fehler am Client-Socket immer abfangen (Node nimmt beim Upgrade seinen Handler weg → sonst Absturz der Homepage)
  let up = null;
  socket.on('error', () => { if (up) up.destroy(); socket.destroy(); });
  if (!LICHT_URL || !/^\/licht(\/|\?|$)/.test(req.url)) return socket.destroy();
  const target = new URL(LICHT_URL + (req.url.replace(/^\/licht/, '') || '/'));
  const headers = lichtKopf(req);
  for (const name of ['connection', 'upgrade', 'sec-websocket-key', 'sec-websocket-version', 'sec-websocket-extensions', 'sec-websocket-protocol', 'x-bruecke-token']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  const client = target.protocol === 'https:' ? require('https') : require('http');
  up = client.request(target, { method: 'GET', headers, timeout: 15000 });
  socket.on('close', () => { if (up && !up.upgradeFertig) up.destroy(); });
  up.on('timeout', () => up.destroy(new Error('Zeitüberschreitung')));
  up.on('upgrade', (res, upSocket, upHead) => {
    up.upgradeFertig = true;
    upSocket.on('error', () => {});
    if (socket.destroyed) return upSocket.destroy();
    let antwort = `HTTP/1.1 ${res.statusCode} ${res.statusMessage}\r\n`;
    for (let i = 0; i < res.rawHeaders.length; i += 2) antwort += `${res.rawHeaders[i]}: ${res.rawHeaders[i + 1]}\r\n`;
    socket.write(antwort + '\r\n');
    if (upHead && upHead.length) socket.write(upHead);
    if (head && head.length) upSocket.write(head);
    socket.setNoDelay(true); upSocket.setNoDelay(true);
    upSocket.pipe(socket); socket.pipe(upSocket);
    const zu = () => { socket.destroy(); upSocket.destroy(); };
    socket.on('error', zu); upSocket.on('error', zu); socket.on('close', zu); upSocket.on('close', zu);
  });
  up.on('response', (res) => { socket.end(`HTTP/1.1 ${res.statusCode} ${res.statusMessage}\r\n\r\n`); res.resume(); });
  up.on('error', (e) => { console.error('[licht ws]', e.message); socket.destroy(); });
  up.end();
});
