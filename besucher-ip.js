// Echte Besucher-IP für alle Bremsen (Login-Versuche usw.) – Sicherheitscheck 03.12.2026.
// Auf Railway setzt die Edge X-Real-IP selbst; www.martinrenner.de steht dort NICHT hinter Cloudflare,
// CF-Connecting-IP könnte also jeder Besucher frei setzen.
// Notbetrieb (Cloudflare-Tunnel zum Mac mini, ohne RAILWAY_ENVIRONMENT): dann setzt Cloudflare CF-Connecting-IP,
// und X-Real-IP wäre fälschbar.
function besucherIp(req) {
  const kopf = process.env.RAILWAY_ENVIRONMENT ? 'x-real-ip' : 'cf-connecting-ip';
  const wert = String(req.headers[kopf] || '').split(',')[0].trim();
  return wert || req.socket?.remoteAddress || req.ip || 'unbekannt';
}
module.exports = { besucherIp };
