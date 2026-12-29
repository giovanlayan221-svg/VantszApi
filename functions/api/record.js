// Cloudflare Pages Function: penghubung ke server perekam (Railway). Env: RECORD_URL, RECORD_KEY
import { loggedIn, privateHost, assertPublicDns } from '../_shared.js';
const H = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
async function call(url, opt, key) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 9000);
  try { const r = await fetch(url, { ...opt, signal: ac.signal, headers: { 'content-type': 'application/json', 'x-key': key } }); return await r.json(); }
  finally { clearTimeout(t); }
}
export async function onRequest({ request, env }) {
  const base = (env.RECORD_URL || '').replace(/\/+$/, ''), key = env.RECORD_KEY || '';
  if (!base) return J({ ok: false, error: 'Server perekam belum diatur. Isi RECORD_URL dan RECORD_KEY di Cloudflare.' });
  try {
    if (request.method === 'POST') {
      if (!(await loggedIn(request))) return J({ ok: false, error: 'Masuk dulu untuk memakai fitur ini.' });
      const b = await request.json().catch(() => ({}));
      const url = String(b.url || '').trim();
      if (!/^https?:\/\/[^\s]{3,1500}$/i.test(url)) return J({ ok: false, error: 'Masukkan alamat lengkap diawali https://' });
      try { const h = new URL(url).hostname; if (privateHost(h)) throw new Error('Alamat tidak diizinkan'); await assertPublicDns(h); }
      catch (e) { return J({ ok: false, error: e.message }); }
      const j = await call(base + '/record', { method: 'POST', body: JSON.stringify({ url, device: b.device === 'mobile' ? 'mobile' : 'desktop', seconds: Math.max(5, Math.min(30, parseInt(b.seconds, 10) || 12)) }) }, key);
      return J(j.ok ? { ok: true, job: j.job } : { ok: false, error: j.error || 'Gagal memulai perekaman' });
    }
    const id = new URL(request.url).searchParams.get('id') || '';
    if (!/^[a-f0-9]{16}$/.test(id)) return J({ ok: false, error: 'ID tidak valid' });
    const j = await call(base + '/job/' + id, { method: 'GET' }, key);
    return J({ ok: j.status !== 'error' && j.ok !== false, status: j.status, pos: j.pos || 0, url: j.url ? base + j.url : null, size: j.size || null, error: j.error || null });
  } catch (e) { return J({ ok: false, error: e && e.name === 'AbortError' ? 'Server perekam tidak merespons' : 'Gagal' }); }
}
