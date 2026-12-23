// VantszAPI - fungsi server untuk kategori Tools (Vercel, Node 18+)
// Env (opsional): GROQ_API_KEY (audio ke teks), KODEPOS_URL (alamat API kode pos sendiri)
const dns = require('dns').promises;
const net = require('net');
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const MAX = 4 * 1024 * 1024;

const hits = new Map();
function limited(ip, n) {
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000); a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear(); return a.length > n;
}
function privateIp(ip) {
  if (net.isIPv6(ip)) return /^(::1|fc|fd|fe80)/i.test(ip) || /^::ffff:(127|10|192\.168|0)\./.test(ip);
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
// ambil URL; setiap loncatan redirect dicek keamanannya; batas ukuran 4 MB
async function fetchRaw(u, ref) {
  let cur = u;
  for (let i = 0; i < 6; i++) {
    const x = await safeUrl(cur), ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
    let r;
    try { r = await fetch(x, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': UA, accept: '*/*', 'accept-language': 'id,en;q=0.8', ...(ref ? { referer: ref } : {}) } }); }
    finally { clearTimeout(t); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { cur = new URL(r.headers.get('location'), cur).href; continue; }
    const len = +r.headers.get('content-length') || 0;
    if (len > MAX) throw new Error('File terlalu besar (maks 4 MB per file)');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX) throw new Error('File terlalu besar (maks 4 MB per file)');
    return { buf, type: r.headers.get('content-type') || 'application/octet-stream', url: cur, status: r.status };
  }
  throw new Error('Terlalu banyak pengalihan');
}
async function kodepos(q) {
  q = String(q || '').trim(); if (q.length < 3) throw new Error('Ketik minimal 3 huruf nama wilayah');
  const bases = [process.env.KODEPOS_URL, 'https://kodepos.vercel.app', 'https://kodepos.onrender.com'].filter(Boolean);
  let err;
  for (const b of bases) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
      const r = await fetch(b.replace(/\/+$/, '') + '/search/?q=' + encodeURIComponent(q), { signal: ac.signal, headers: { accept: 'application/json' } }); clearTimeout(t);
      const j = await r.json(); if (Array.isArray(j.data)) return j.data.slice(0, 60).map(d => ({ code: d.code, village: d.village, district: d.district, regency: d.regency, province: d.province }));
    } catch (e) { err = e; }
  }
  throw new Error('Layanan kode pos sedang tidak bisa dihubungi');
}
async function stt(buf, lang) {
  const key = process.env.GROQ_API_KEY; if (!key) throw new Error('Audio ke teks belum diatur. Isi GROQ_API_KEY di Vercel.');
  if (!buf || !buf.length) throw new Error('Audio kosong'); if (buf.length > 4.4 * 1024 * 1024) throw new Error('Potongan audio terlalu besar');
  const f = new FormData(); f.append('file', new Blob([buf], { type: 'audio/wav' }), 'a.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('response_format', 'json');
  if (/^[a-z]{2}$/.test(lang || '')) f.append('language', lang);
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 50000);
  let r; try { r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: f, signal: ac.signal }); } finally { clearTimeout(t); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Gagal: ' + ((j.error && j.error.message) || r.status));
  return { text: j.text || '' };
}
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const op = String((req.query && req.query.op) || '');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Gunakan POST' });
  const ip = ((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
  if (limited(ip, op === 'raw' ? 150 : 40)) return res.status(429).json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  try {
    if (op === 'stt') return res.status(200).json({ ok: true, ...(await stt(Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || ''), req.query.lang)) });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (op === 'raw') {
      const r = await fetchRaw(String(b.url || ''), b.ref ? String(b.ref) : '');
      res.setHeader('content-type', r.type); res.setHeader('x-final-url', r.url); res.setHeader('x-status', String(r.status));
      return res.status(200).send(r.buf);
    }
    if (op === 'kodepos') return res.status(200).json({ ok: true, data: await kodepos(b.q) });
    throw new Error('Operasi tidak dikenal');
  } catch (e) {
    res.status(200).json({ ok: false, error: e && e.name === 'AbortError' ? 'Waktu habis, coba lagi' : (e && e.message) || 'Gagal' });
  }
};
