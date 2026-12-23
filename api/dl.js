// VantszAPI - fungsi server untuk kategori Bypass dan Downloader (Vercel, Node 18+)
// Env (Vercel > Settings > Environment Variables):
//   COBALT_URL  = alamat instance Cobalt milik sendiri (contoh https://cobalt-kamu.up.railway.app)
//   COBALT_KEY  = API key Cobalt (kosongkan jika instance tanpa autentikasi)
const dns = require('dns').promises;
const net = require('net');

const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const SOSMED = ['tiktok.com', 'instagram.com', 'facebook.com', 'fb.watch', 'fb.com', 'youtube.com', 'youtu.be', 'twitter.com', 'x.com',
  'pinterest.com', 'pin.it', 'soundcloud.com', 'reddit.com', 'vimeo.com', 'twitch.tv', 'bilibili.com', 'snapchat.com', 'tumblr.com',
  'threads.net', 'threads.com', 'bsky.app', 'dailymotion.com', 'streamable.com', 'loom.com', 'rutube.ru', 'ok.ru', 'vk.com', 'newgrounds.com'];

const hits = new Map();
function limited(ip) {
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear();
  return a.length > 20;
}
function hostIs(h, list) { h = h.toLowerCase(); return list.some(d => h === d || h.endsWith('.' + d)); }
function privateIp(ip) {
  if (net.isIPv6(ip)) return /^(::1|fc|fd|fe80)/i.test(ip) || ip.startsWith('::ffff:127.') || ip.startsWith('::ffff:10.') || ip.startsWith('::ffff:192.168.');
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168);
}
async function safeUrl(u) {
  let x; try { x = new URL(u); } catch { throw new Error('Link tidak valid'); }
  if (!/^https?:$/.test(x.protocol)) throw new Error('Hanya link http atau https');
  if (x.port && !['80', '443'].includes(x.port)) throw new Error('Port tidak diizinkan');
  if (net.isIP(x.hostname)) { if (privateIp(x.hostname)) throw new Error('Alamat tidak diizinkan'); return x; }
  const r = await dns.lookup(x.hostname, { all: true });
  if (!r.length || r.some(a => privateIp(a.address))) throw new Error('Alamat tidak diizinkan');
  return x;
}
async function get(u, opt = {}) {
  const x = await safeUrl(u), ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
  try {
    return await fetch(x, { redirect: 'manual', signal: ac.signal, ...opt, headers: { 'user-agent': UA, 'accept-language': 'id,en;q=0.8', ...(opt.headers || {}) } });
  } finally { clearTimeout(t); }
}
// ikuti redirect satu per satu (setiap loncatan dicek keamanannya), simpan cookie
async function page(u, ref, jar = {}) {
  let cur = u;
  for (let i = 0; i < 8; i++) {
    const h = {}; if (ref) h.referer = ref;
    const ck = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; '); if (ck) h.cookie = ck;
    const r = await get(cur, { headers: h });
    (r.headers.getSetCookie ? r.headers.getSetCookie() : []).forEach(c => { const m = /^([^=]+)=([^;]*)/.exec(c); if (m) jar[m[1]] = m[2]; });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { ref = cur; cur = new URL(r.headers.get('location'), cur).href; continue; }
    const ct = r.headers.get('content-type') || '';
    if (!/text|html|json|xml/i.test(ct)) return { url: cur, html: '', file: true, ct, len: r.headers.get('content-length') };
    return { url: cur, html: (await r.text()).slice(0, 1500000), jar };
  }
  throw new Error('Terlalu banyak pengalihan');
}
const dec = s => s.replace(/&amp;/g, '&').replace(/&#x2F;/g, '/').replace(/&quot;/g, '"');
const title = h => { const m = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i.exec(h) || /<title>([^<]+)/i.exec(h); return m ? dec(m[1]).trim() : ''; };
const fmtSize = n => { n = +n; if (!n) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return n.toFixed(i ? 1 : 0) + ' ' + u[i]; };

// ---------- BYPASS ----------
async function mediafire(u) {
  const p = await page(u); const h = p.html;
  let d = /data-scrambled-url=["']([^"']+)/i.exec(h);
  if (d) { try { d = Buffer.from(d[1], 'base64').toString(); } catch { d = null; } }
  if (!d) { const m = /href=["'](https?:\/\/download[0-9]*\.mediafire\.com\/[^"']+)/i.exec(h) || /["'](https?:\/\/download[0-9]*\.mediafire\.com\/[^"'\s]+)/i.exec(h); d = m && dec(m[1]); }
  if (!d) throw new Error('Link unduhan MediaFire tidak ditemukan (file dihapus atau halaman berubah)');
  const name = (/class=["']filename["'][^>]*>([^<]+)/i.exec(h) || [])[1] || title(h);
  const size = (/<span>\(?([0-9.,]+ ?[KMGT]?B)\)?<\/span>/i.exec(h) || /class=["']details["'][\s\S]{0,300}?<span>([^<]+)<\/span>/i.exec(h) || [])[1] || '';
  return { title: (name || '').trim(), items: [{ url: d, label: 'Unduh file', size }] };
}
async function sfile(u) {
  let p = await page(u), jar = p.jar || {}, ref = u;
  for (let i = 0; i < 4; i++) {
    const h = p.html;
    const direct = /["'](https?:\/\/[a-z0-9.-]*\.sfile\.mobi\/(?:dl|download)[^"'\s<>]*)/i.exec(h);
    let nxt = /id=["']download["'][^>]*href=["']([^"']+)/i.exec(h) || /href=["']([^"']+)["'][^>]*id=["']download["']/i.exec(h)
      || /href=["'](https?:\/\/sfile\.mobi\/[^"']*download[^"']*)/i.exec(h) || /(?:location\.href|window\.location)\s*=\s*["']([^"']+)/i.exec(h);
    if (direct && !/^https?:\/\/sfile\.mobi\//i.test(direct[1])) return { title: title(h), items: [{ url: dec(direct[1]), label: 'Unduh file' }] };
    if (!nxt) break;
    const to = new URL(dec(nxt[1]), p.url).href;
    p = await page(to, ref, jar); ref = to;
    if (p.file) return { title: '', items: [{ url: p.url, label: 'Unduh file', size: fmtSize(p.len) }] };
  }
  throw new Error('Link unduhan sfile.mobi tidak ditemukan (halaman mungkin berubah)');
}
function gdrive(u) {
  const x = new URL(u); const id = (/\/d\/([\w-]+)/.exec(x.pathname) || [])[1] || x.searchParams.get('id');
  if (!id) throw new Error('ID Google Drive tidak ditemukan');
  return { title: '', items: [{ url: 'https://drive.usercontent.google.com/download?id=' + id + '&export=download&confirm=t', label: 'Unduh file' }] };
}
function dropbox(u) { const x = new URL(u); x.searchParams.delete('dl'); x.searchParams.set('dl', '1'); return { title: '', items: [{ url: x.href, label: 'Unduh file' }] }; }
async function pixeldrain(u) {
  const id = (/\/(?:u|l)\/(\w+)/.exec(new URL(u).pathname) || [])[1]; if (!id) throw new Error('ID Pixeldrain tidak ditemukan');
  return { title: '', items: [{ url: 'https://pixeldrain.com/api/file/' + id + '?download', label: 'Unduh file' }] };
}
async function krakenfiles(u) {
  const p = await page(u), h = p.html;
  const tok = /name=["']token["'][^>]*value=["']([^"']+)/i.exec(h) || /value=["']([^"']+)["'][^>]*name=["']token["']/i.exec(h);
  const act = /<form[^>]+id=["']dl-form["'][^>]+action=["']([^"']+)/i.exec(h) || /<form[^>]+action=["']([^"']*\/download[^"']*)/i.exec(h);
  if (!tok || !act) throw new Error('Link unduhan Krakenfiles tidak ditemukan');
  const to = new URL(dec(act[1]), p.url).href;
  const r = await get(to, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', referer: u, cookie: Object.entries(p.jar || {}).map(([k, v]) => k + '=' + v).join('; ') }, body: 'token=' + encodeURIComponent(tok[1]) });
  const j = await r.json().catch(() => ({}));
  if (!j.url) throw new Error('Krakenfiles tidak memberi link unduhan');
  return { title: title(h), items: [{ url: j.url, label: 'Unduh file' }] };
}
// safelink gaya blogger/shortlink Indonesia: tujuan sering disimpan sebagai base64 di parameter, atau lewat redirect biasa
function b64url(x) {
  for (const s of [x, decodeURIComponent(x)]) {
    try { const t = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); if (/^https?:\/\/[^\s]+$/.test(t)) return t; } catch { }
  }
  return null;
}
async function safelink(u) {
  const x = new URL(u);
  for (const [, v] of x.searchParams) { const t = b64url(v); if (t) return { title: '', items: [{ url: t, label: 'Tujuan link' }] }; if (/^https?:\/\//.test(v)) return { title: '', items: [{ url: v, label: 'Tujuan link' }] }; }
  if (x.hash.length > 8) { const t = b64url(x.hash.slice(1)); if (t) return { title: '', items: [{ url: t, label: 'Tujuan link' }] }; }
  const p = await page(u);
  if (p.url !== u && new URL(p.url).hostname !== x.hostname) return { title: '', items: [{ url: p.url, label: 'Tujuan link' }] };
  const h = p.html;
  const m = /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"']+)/i.exec(h)
    || /id=["'](?:go-link|link|btn-main|download|get-link)["'][^>]*href=["'](https?:[^"']+)/i.exec(h)
    || /(?:window\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)/i.exec(h)
    || /atob\(["']([A-Za-z0-9+\/=_-]{20,})["']\)/i.exec(h);
  if (m) { const t = /^https?:/.test(m[1]) ? dec(m[1]) : b64url(m[1]); if (t) return { title: '', items: [{ url: t, label: 'Tujuan link' }] }; }
  throw new Error('Link tujuan tidak ditemukan. Safelink ini butuh langkah khusus (captcha atau hitung mundur di server mereka).');
}
const BYPASS = [
  [['mediafire.com'], mediafire], [['sfile.mobi', 'sfile.co'], sfile], [['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'], gdrive],
  [['dropbox.com'], dropbox], [['pixeldrain.com'], pixeldrain], [['krakenfiles.com'], krakenfiles],
];
async function bypass(u) {
  const h = new URL(u).hostname;
  for (const [d, fn] of BYPASS) if (hostIs(h, d)) return fn(u);
  return safelink(u);
}
// ---------- DOWNLOADER SOSMED (lewat Cobalt milik sendiri) ----------
async function sosmed(u, q) {
  const base = (process.env.COBALT_URL || '').replace(/\/+$/, '');
  if (!base) throw new Error('Server downloader belum diatur. Isi COBALT_URL di Vercel.');
  if (!hostIs(new URL(u).hostname, SOSMED)) throw new Error('Platform ini belum didukung');
  const mode = q === 'audio' ? 'audio' : 'auto';
  const h = { accept: 'application/json', 'content-type': 'application/json' };
  if (process.env.COBALT_KEY) h.authorization = 'Api-Key ' + process.env.COBALT_KEY;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 25000);
  let j; try { const r = await fetch(base + '/', { method: 'POST', headers: h, signal: ac.signal, body: JSON.stringify({ url: u, downloadMode: mode, videoQuality: '1080', filenameStyle: 'pretty' }) }); j = await r.json(); } finally { clearTimeout(t); }
  if (j.status === 'error') throw new Error('Gagal: ' + ((j.error && j.error.code) || 'tidak diketahui'));
  if (j.status === 'tunnel' || j.status === 'redirect') return { title: j.filename || '', items: [{ url: j.url, label: mode === 'audio' ? 'Unduh audio' : 'Unduh', size: '' }] };
  if (j.status === 'picker') {
    const it = (j.picker || []).map((p, i) => ({ url: p.url, label: (p.type === 'video' ? 'Video ' : p.type === 'gif' ? 'GIF ' : 'Foto ') + (i + 1), size: '' }));
    if (j.audio) it.push({ url: j.audio, label: 'Audio', size: '' });
    return { title: '', items: it };
  }
  throw new Error('Respons server tidak dikenali');
}

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Gunakan POST' });
  const ip = ((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
  if (limited(ip)) return res.status(429).json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const url = String(b.url || '').trim(); if (!url || url.length > 1500) throw new Error('Masukkan link dulu');
    await safeUrl(url);
    const out = b.mode === 'downloader' ? await sosmed(url, b.q) : await bypass(url);
    res.status(200).json({ ok: true, ...out });
  } catch (e) {
    res.status(200).json({ ok: false, error: e && e.name === 'AbortError' ? 'Waktu habis, coba lagi' : (e && e.message) || 'Gagal' });
  }
};
module.exports._t = { mediafire, sfile, gdrive, safelink, sosmed, b64url };
