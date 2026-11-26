'use strict';

const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const bcrypt = require('bcryptjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const app = express();
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
let DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const TZ = 'Europe/Istanbul';
const ADMIN_USER = process.env.ADMIN_USER || 'sametozyunsel';
// Existing PHP panel's bcrypt digest, shared to keep login credentials compatible.
const ADMIN_HASH = process.env.ADMIN_HASH || '$2a$10$63wWcxZ54TjgN3wJAPvsYehtDGiqL1g3F.1EkKldc7MCAyyPSQZDG';

try {
  fs.mkdirSync(DATA, { recursive: true, mode: 0o750 });
} catch (err) {
  const requested = DATA;
  DATA = path.join(os.tmpdir(), 'odyoloji-org-data');
  try {
    fs.mkdirSync(DATA, { recursive: true, mode: 0o750 });
    console.warn(`Veri dizini yazılamıyor (${requested}); geçici dizin kullanılacak: ${DATA}`);
  } catch (fallbackError) {
    console.error(`Veri dizini oluşturulamadı: ${err.message}; geçici dizin de oluşturulamadı: ${fallbackError.message}`);
    throw fallbackError;
  }
}
app.disable('x-powered-by');
app.set('trust proxy', 1);

function sessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) return process.env.SESSION_SECRET;
  const file = path.join(DATA, '.session-secret');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch (_) {}
  const created = crypto.randomBytes(48).toString('hex');
  try { fs.writeFileSync(file, created, { flag: 'wx', mode: 0o600 }); return created; }
  catch (_) { try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return created; } }
}
app.use(session({
  name: 'odyadm',
  secret: sessionSecret(),
  store: new FileStore({ path: path.join(DATA, 'sessions'), ttl: 8 * 60 * 60, retries: 0, logFn: () => {} }),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', secure: 'auto', maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.urlencoded({ extended: false, limit: '8kb' }));
app.use(express.text({ type: ['text/plain', 'application/json'], limit: '2kb' }));

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function localDate(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function addDays(date, amount) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + amount)).toISOString().slice(0, 10);
}
function privateHeaders(res) {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" });
}
function csrf(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  return req.session.csrf;
}
function loginPage(error, token) {
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Yönetim Girişi</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B2239;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0B2239;padding:20px}.box{background:#fff;border-radius:18px;padding:32px;width:100%;max-width:380px;box-shadow:0 20px 50px -15px #000}h1{margin:0 0 4px;font-size:1.4rem}p{margin:0 0 20px;color:#4A6072;font-size:.92rem}label{display:block;font-weight:600;font-size:.88rem;margin:14px 0 6px}input{width:100%;padding:12px 14px;border:1px solid #D6E4EA;border-radius:10px;font-size:1rem}input:focus{outline:2px solid #10A6B8;border-color:#10A6B8}button{width:100%;margin-top:22px;padding:13px;border:0;border-radius:10px;background:linear-gradient(135deg,#10A6B8,#5B5BD6);color:#fff;font-weight:700;font-size:1rem;cursor:pointer}.err{background:#FDECEC;color:#B42318;padding:10px 12px;border-radius:10px;font-size:.9rem;margin-bottom:6px}</style></head><body><form class="box" method="post" action="/wordaf" autocomplete="off"><h1>odyoloji.org Yönetim</h1><p>Devam etmek için giriş yapın.</p>${error ? `<div class="err">${esc(error)}</div>` : ''}<input type="hidden" name="csrf" value="${esc(token)}"><label for="u">Kullanıcı adı</label><input id="u" name="u" required autofocus autocapitalize="off"><label for="p">Şifre</label><input id="p" name="p" type="password" required><button type="submit">Giriş yap</button></form></body></html>`;
}
function failureFile(req) {
  const ip = req.ip || req.socket.remoteAddress || '';
  return path.join(DATA, `.fail_${crypto.createHash('md5').update(ip).digest('hex')}`);
}
function failures(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return { n: 0, t: 0 }; }
}
function loginResponse(req, res, error = '') {
  privateHeaders(res);
  res.status(error ? 401 : 200).type('html').send(loginPage(error, csrf(req)));
}

app.all(['/wordaf', '/wordaf/'], async (req, res) => {
  privateHeaders(res);
  if (req.method === 'GET' && req.query.logout === '1') {
    if (req.session.csrf && safeEqual(req.session.csrf, req.query.t || '')) {
      req.session.destroy(() => res.redirect(303, '/wordaf'));
    } else res.redirect(303, '/wordaf');
    return;
  }
  if (!req.session.auth && req.method === 'POST') {
    const file = failureFile(req), failed = failures(file), now = Date.now() / 1000;
    if (failed.n >= 5 && now - failed.t < 900) return loginResponse(req, res, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.');
    if (!req.session.csrf || !safeEqual(req.session.csrf, req.body.csrf || '')) return loginResponse(req, res, 'Oturum süresi doldu, sayfayı yenileyin.');
    const userOk = safeEqual(req.body.u || '', ADMIN_USER);
    let passOk = false;
    try { passOk = await bcrypt.compare(String(req.body.p || ''), ADMIN_HASH.replace(/^\$2y\$/, '$2b$')); } catch (_) {}
    if (userOk && passOk) {
      try { fs.unlinkSync(file); } catch (_) {}
      req.session.regenerate(err => {
        if (err) return res.status(500).send('Oturum başlatılamadı.');
        req.session.auth = true;
        req.session.csrf = crypto.randomBytes(24).toString('hex');
        req.session.save(() => res.redirect(303, '/wordaf'));
      });
      return;
    }
    const next = { n: (failed.t && now - failed.t >= 900) ? 1 : Number(failed.n || 0) + 1, t: now };
    try { fs.writeFileSync(file, JSON.stringify(next), { mode: 0o600 }); } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 600));
    return loginResponse(req, res, 'Kullanıcı adı veya şifre hatalı.');
  }
  if (!req.session.auth) return loginResponse(req, res);
  if (req.method !== 'GET') return res.sendStatus(405);
  return res.type('html').send(renderDashboard(req.query.d, req.session.csrf));
});
app.all('/admin.php', (_req, res) => res.redirect(302, '/wordaf'));

function cleanId(value, max = 40) { return String(value || '').replace(/[^a-z0-9]/gi, '').slice(0, max); }
function dailySalt() {
  const file = path.join(DATA, '.salt');
  try { const value = fs.readFileSync(file, 'utf8').trim(); if (value) return value; } catch (_) {}
  const value = crypto.randomBytes(16).toString('hex');
  try { fs.writeFileSync(file, value, { flag: 'wx', mode: 0o600 }); return value; }
  catch (_) { try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return value; } }
}
app.post(['/track.php', '/track'], async (req, res) => {
  res.type('text/plain').set('Cache-Control', 'no-store').status(204);
  let data;
  try { data = JSON.parse(typeof req.body === 'string' ? req.body : ''); } catch (_) { return res.end(); }
  if (!data || !['in', 'out'].includes(data.t) || !data.sid) return res.end();
  const ua = String(req.get('user-agent') || '');
  if (!ua || /bot|crawl|spider|slurp|bing|facebookexternalhit|preview|monitor|curl|wget|python|headless/i.test(ua)) return res.end();
  const sid = cleanId(data.sid);
  if (!sid) return res.end();
  const today = localDate();
  let rec;
  if (data.t === 'in') {
    const ip = req.ip || req.socket.remoteAddress || '';
    const ipHash = crypto.createHash('sha256').update(ip + dailySalt() + today).digest('hex').slice(0, 12);
    let refHost = '';
    try { if (data.r) refHost = new URL(String(data.r)).hostname; } catch (_) {}
    const ownHost = String(req.get('host') || '').replace(/^www\./i, '');
    if (refHost.replace(/^www\./i, '').toLowerCase() === ownHost.toLowerCase()) refHost = '';
    rec = { e: 'in', sid, vid: cleanId(data.vid), ip: ipHash, ts: Math.floor(Date.now() / 1000), p: String(data.p || '/').slice(0, 100), ref: refHost.slice(0, 80), dev: /Mobi|Android|iPhone|iPad/i.test(ua) ? 'Mobil' : 'Masaüstü' };
  } else {
    rec = { e: 'out', sid, ts: Math.floor(Date.now() / 1000), d: Math.min(86400, Math.max(0, Number.parseInt(data.d || 0, 10) || 0)) };
  }
  try { await fs.promises.appendFile(path.join(DATA, `${today}.log`), JSON.stringify(rec) + '\n', { mode: 0o640 }); }
  catch (err) { console.error('İstatistik kaydı yazılamadı:', err.message); }
  return res.end();
});
app.get(['/track.php', '/track'], (_req, res) => res.status(204).end());

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const [y, m, d] = value.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? value : null;
}
function loadDay(date) {
  const map = new Map();
  let lines;
  try { lines = fs.readFileSync(path.join(DATA, `${date}.log`), 'utf8').split(/\r?\n/); } catch (_) { return map; }
  for (const line of lines) {
    if (!line) continue;
    let r; try { r = JSON.parse(line); } catch (_) { continue; }
    if (!r || !r.sid) continue;
    if (r.e === 'in' && !map.has(r.sid)) map.set(r.sid, { ...r, out: null, d: null });
    else if (r.e === 'out' && map.has(r.sid)) { const s = map.get(r.sid); s.out = r.ts; s.d = r.d; }
  }
  return map;
}
function uniqueCount(map) {
  const ids = new Set();
  for (const x of map.values()) ids.add(x.vid || x.ip);
  return ids.size;
}
function duration(value) {
  if (value === null || value === undefined) return '—';
  const sec = Math.max(0, Number(value) || 0);
  if (sec < 60) return `${sec} sn`;
  const m = Math.floor(sec / 60);
  return m < 60 ? `${m} dk ${sec % 60} sn` : `${Math.floor(m / 60)} sa ${m % 60} dk`;
}
function renderDashboard(requested, csrfToken) {
  const today = localDate(), selected = validDate(requested) || today;
  const selectedMap = loadDay(selected);
  const records = [...selectedMap.values()].sort((a, b) => Number(b.ts) - Number(a.ts));
  const days = []; let sum7 = 0, sum30 = 0, visits30 = 0;
  for (let i = 29; i >= 0; i--) {
    const d = addDays(today, -i), map = d === selected ? selectedMap : loadDay(d);
    const u = uniqueCount(map), v = map.size;
    days.push({ d, u, v }); sum30 += u; visits30 += v; if (i < 7) sum7 += u;
  }
  const durs = records.map(x => x.d).filter(x => x !== null && x !== undefined).map(Number);
  const avg = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : null;
  const online = selected === today ? records.filter(x => x.out === null && Date.now() / 1000 - x.ts < 300).length : '—';
  const max = Math.max(1, ...days.map(x => x.u)), W = 900, H = 220, pl = 30, pb = 28, bw = (W - pl) / 30;
  let bars = `<line x1="${pl}" y1="${H - pb}" x2="${W}" y2="${H - pb}" stroke="#9DB3C2" stroke-opacity=".5"/><text x="0" y="14" font-size="11" fill="#9DB3C2">${max}</text>`;
  days.forEach((x, i) => {
    const h = x.u / max * (H - pb - 22), bx = pl + i * bw + 3, by = H - pb - h, col = x.d === selected ? '#5B5BD6' : '#10A6B8';
    bars += `<a href="?d=${esc(x.d)}"><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${col}"><title>${esc(x.d)}: ${x.u} kişi, ${x.v} ziyaret</title></rect></a>`;
    if (x.u > 0) bars += `<text x="${(bx + (bw - 6) / 2).toFixed(1)}" y="${(by - 4).toFixed(1)}" font-size="10" text-anchor="middle" fill="#9DB3C2">${x.u}</text>`;
    if (i % 5 === 0 || i === 29) bars += `<text x="${(bx + (bw - 6) / 2).toFixed(1)}" y="${H - 10}" font-size="10" text-anchor="middle" fill="#9DB3C2">${esc(x.d.slice(5).replace('-', '.'))}</text>`;
  });
  const rows = records.slice(0, 500).map(x => {
    const live = x.out === null && selected === today && Date.now() / 1000 - x.ts < 300;
    const out = x.out !== null ? new Date(x.out * 1000).toLocaleTimeString('tr-TR', { timeZone: TZ }) : (live ? '<span class="live">● sitede</span>' : '—');
    const visitor = x.vid || x.ip || '';
    const source = x.ref || 'Doğrudan';
    return `<tr><td>${new Date(x.ts * 1000).toLocaleTimeString('tr-TR', { timeZone: TZ })}</td><td>${out}</td><td>${esc(duration(x.d))}</td><td>${esc(x.dev || '')}</td><td>${esc(source)}</td><td>${esc(visitor.slice(0, 6))}</td></tr>`;
  }).join('');
  const dateLabel = new Date(`${selected}T12:00:00Z`).toLocaleDateString('tr-TR', { timeZone: TZ });
  const prev = addDays(selected, -1), next = addDays(selected, 1);
  const css = `:root{--bg:#EEF6F8;--ink:#0B2239;--mut:#4A6072;--card:#fff;--line:#D6E4EA;--a:#10A6B8;--b:#5B5BD6}@media(prefers-color-scheme:dark){:root{--bg:#071827;--ink:#E7F1F6;--mut:#9DB3C2;--card:#0E2438;--line:#1B3A52}}*{box-sizing:border-box;margin:0}body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.5;padding-bottom:40px}.wrap{max-width:1100px;margin:auto;padding:0 16px}header{background:#0B2239;color:#fff;padding:14px 0;margin-bottom:22px}header .wrap{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}header b{font-size:1.1rem}header a{color:#fff;text-decoration:none;border:1px solid rgba(255,255,255,.35);padding:7px 14px;border-radius:99px;font-size:.9rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:22px}.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px}.card small{color:var(--mut);display:block;font-size:.82rem}.card strong{font-size:2rem;line-height:1.2;display:block;margin-top:4px}.card em{font-style:normal;color:var(--mut);font-size:.8rem}h2{font-size:1.1rem;margin:0 0 12px}.nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px}.nav a,.nav input,.nav button{background:var(--card);color:var(--ink);border:1px solid var(--line);padding:8px 14px;border-radius:10px;font-size:.9rem;text-decoration:none;cursor:pointer;font-family:inherit}.chart{overflow-x:auto}.chart svg{min-width:640px;width:100%;height:auto;display:block}.tw{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.9rem;min-width:620px}th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);white-space:nowrap}th{color:var(--mut);font-weight:600;font-size:.8rem;text-transform:uppercase;letter-spacing:.04em}.live{color:#12B76A;font-weight:600}.empty{padding:26px;text-align:center;color:var(--mut)}.sec{margin-bottom:22px}`;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Yönetim Paneli | odyoloji.org</title><style>${css}</style></head><body><header><div class="wrap"><b>📊 odyoloji.org · Yönetim Paneli</b><a href="/wordaf?logout=1&amp;t=${esc(csrfToken)}">Çıkış yap</a></div></header><div class="wrap"><div class="grid"><div class="card"><small>Bugün tekil ziyaretçi</small><strong>${days.at(-1).u}</strong><em>Dün: ${days.at(-2).u}</em></div><div class="card"><small>Son 7 gün (günlük tekil toplam)</small><strong>${sum7}</strong></div><div class="card"><small>Son 30 gün (günlük tekil toplam)</small><strong>${sum30}</strong><em>Toplam ziyaret: ${visits30}</em></div><div class="card"><small>Şu an sitede (yaklaşık)</small><strong class="live">${online}</strong><em>Son 5 dk içinde giren</em></div></div><div class="card sec"><h2>Son 30 gün – günlük tekil ziyaretçi</h2><div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Günlük ziyaretçi grafiği">${bars}</svg></div></div><div class="card sec"><h2>${esc(dateLabel)} – giriş / çıkış kayıtları</h2><div class="nav"><a href="/wordaf?d=${esc(prev)}">← Önceki gün</a><form method="get" action="/wordaf" style="display:flex;gap:8px"><input type="date" name="d" value="${esc(selected)}" max="${esc(today)}"><button type="submit">Göster</button></form>${selected < today ? `<a href="/wordaf?d=${esc(next)}">Sonraki gün →</a><a href="/wordaf">Bugün</a>` : ''}</div><p style="color:var(--mut);font-size:.9rem;margin-bottom:12px">Tekil ziyaretçi: <b>${uniqueCount(selectedMap)}</b> · Toplam ziyaret: <b>${selectedMap.size}</b> · Ortalama kalış: <b>${esc(duration(avg))}</b></p><div class="tw">${records.length ? `<table><thead><tr><th>Giriş</th><th>Çıkış</th><th>Süre</th><th>Cihaz</th><th>Kaynak</th><th>Ziyaretçi</th></tr></thead><tbody>${rows}</tbody></table>${records.length > 500 ? '<div class="empty">İlk 500 kayıt gösteriliyor.</div>' : ''}` : '<div class="empty">Bu gün için kayıt yok.</div>'}</div></div></div></body></html>`;
}

app.use(express.static(PUBLIC, { dotfiles: 'deny', index: 'index.html', maxAge: '1h' }));
app.get('/health', (_req, res) => res.status(200).type('text/plain').send('ok'));
app.use((_req, res) => res.status(404).type('text/plain').send('Bulunamadı'));
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`odyoloji.org Node.js sunucusu ${port} portunda çalışıyor.`));
