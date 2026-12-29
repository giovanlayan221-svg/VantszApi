// Cloudflare Pages Function: token sementara untuk server konversi (RECORD_KEY tidak dikirim ke browser).
import { loggedIn } from '../_shared.js';
export async function onRequestGet({ request, env }) {
  const base = (env.RECORD_URL || '').replace(/\/+$/, ''), key = env.RECORD_KEY || '';
  const H = { 'content-type': 'application/json', 'cache-control': 'no-store' };
  if (!base || !key) return new Response(JSON.stringify({ ok: false, error: 'Server konversi belum diatur. Isi RECORD_URL dan RECORD_KEY di Cloudflare.' }), { headers: H });
  if (!(await loggedIn(request))) return new Response(JSON.stringify({ ok: false, error: 'Masuk dulu untuk memakai fitur ini.' }), { headers: H });
  const exp = Math.floor(Date.now() / 1000) + 600;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('convert:' + exp)));
  const hex = [...sig].map(b => b.toString(16).padStart(2, '0')).join('');
  return new Response(JSON.stringify({ ok: true, url: base, token: exp + '.' + hex }), { headers: H });
}
