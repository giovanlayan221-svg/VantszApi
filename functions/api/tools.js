// Cloudflare Pages Function: operasi Tools (ambil file mentah, kode pos, audio ke teks).
// Env: GROQ_API_KEY (opsional), KODEPOS_URL (opsional)
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const MAX = 4 * 1024 * 1024;
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export function privateHost(h) {
  h = h.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(::1|fc|fd|fe80)/.test(h)) return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return false;
  const p = m.slice(1).map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168);
}
export function checkUrl(u) {
  let x; try { x = new URL(u); } catch { throw new Error('Link tidak valid'); }
  if (!/^https?:$/.test(x.protocol)) throw new Error('Hanya link http atau https');
  if (x.port && !['80', '443'].includes(x.port)) throw new Error('Port tidak diizinkan');
  if (privateHost(x.hostname)) throw new Error('Alamat tidak diizinkan');
  return x;
}
async function fetchRaw(u, ref) {
  let cur = u;
  for (let i = 0; i < 6; i++) {
    const x = checkUrl(cur), ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
    let r;
    try { r = await fetch(x, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': UA, accept: '*/*', ...(ref ? { referer: ref } : {}) } }); }
    finally { clearTimeout(t); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { cur = new URL(r.headers.get('location'), cur).href; continue; }
    if (+r.headers.get('content-length') > MAX) throw new Error('File terlalu besar (maks 4 MB per file)');
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX) throw new Error('File terlalu besar (maks 4 MB per file)');
    return { buf, type: r.headers.get('content-type') || 'application/octet-stream', url: cur, status: r.status };
  }
  throw new Error('Terlalu banyak pengalihan');
}
async function kodepos(q, env) {
  q = String(q || '').trim(); if (q.length < 3) throw new Error('Ketik minimal 3 huruf nama wilayah');
  const bases = [env.KODEPOS_URL, 'https://kodepos.vercel.app', 'https://kodepos.onrender.com'].filter(Boolean);
  for (const b of bases) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
      const r = await fetch(b.replace(/\/+$/, '') + '/search/?q=' + encodeURIComponent(q), { signal: ac.signal, headers: { accept: 'application/json' } }); clearTimeout(t);
      const j = await r.json(); if (Array.isArray(j.data)) return j.data.slice(0, 60).map(d => ({ code: d.code, village: d.village, district: d.district, regency: d.regency, province: d.province }));
    } catch (e) { }
  }
  throw new Error('Layanan kode pos sedang tidak bisa dihubungi');
}
async function stt(buf, lang, env) {
  if (!env.GROQ_API_KEY) throw new Error('Audio ke teks belum diatur. Isi GROQ_API_KEY di Cloudflare.');
  if (!buf || !buf.byteLength) throw new Error('Audio kosong');
  if (buf.byteLength > 4.4 * 1024 * 1024) throw new Error('Potongan audio terlalu besar');
  const f = new FormData(); f.append('file', new Blob([buf], { type: 'audio/wav' }), 'a.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('response_format', 'json');
  if (/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(lang || '')) f.append('language', lang.split('-')[0]);
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 50000);
  let r; try { r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + env.GROQ_API_KEY }, body: f, signal: ac.signal }); } finally { clearTimeout(t); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Gagal: ' + ((j.error && j.error.message) || r.status));
  return { text: j.text || '' };
}
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return J({ ok: false, error: 'Gunakan POST' }, 405);
  const url = new URL(request.url), op = url.searchParams.get('op') || '';
  try {
    if (op === 'stt') return J({ ok: true, ...(await stt(await request.arrayBuffer(), url.searchParams.get('lang') || '', env)) });
    const b = await request.json().catch(() => ({}));
    if (op === 'raw') {
      const r = await fetchRaw(String(b.url || ''), b.ref ? String(b.ref) : '');
      return new Response(r.buf, { headers: { 'content-type': r.type, 'x-final-url': r.url, 'x-status': String(r.status), 'cache-control': 'no-store', 'access-control-expose-headers': 'x-final-url,x-status' } });
    }
    if (op === 'kodepos') return J({ ok: true, data: await kodepos(b.q, env) });
    throw new Error('Operasi tidak dikenal');
  } catch (e) { return J({ ok: false, error: (e && e.message) || 'Gagal' }); }
}
