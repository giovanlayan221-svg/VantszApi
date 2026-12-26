// VantszAPI - penghubung ke server perekam (Railway). Env: RECORD_URL, RECORD_KEY
const hits = new Map();
function limited(ip) {
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000); a.push(now); hits.set(ip, a);
  if (hits.size > 5000) hits.clear(); return a.length > 60;
}
async function call(url, opt, key) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 9000);
  try { const r = await fetch(url, { ...opt, signal: ac.signal, headers: { 'content-type': 'application/json', 'x-key': key } }); return await r.json(); }
  finally { clearTimeout(t); }
}
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const base = (process.env.RECORD_URL || '').replace(/\/+$/, ''), key = process.env.RECORD_KEY || '';
  if (!base) return res.status(200).json({ ok: false, error: 'Server perekam belum diatur. Isi RECORD_URL dan RECORD_KEY di Vercel.' });
  const ip = ((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
  if (limited(ip)) return res.status(429).json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const url = String(b.url || '').trim(); if (!/^https?:\/\/[^\s]{3,1500}$/i.test(url)) throw new Error('Masukkan alamat lengkap diawali https://');
      const j = await call(base + '/record', { method: 'POST', body: JSON.stringify({ url, device: b.device === 'mobile' ? 'mobile' : 'desktop', seconds: Math.max(5, Math.min(30, parseInt(b.seconds, 10) || 12)) }) }, key);
      return res.status(200).json(j.ok ? { ok: true, job: j.job } : { ok: false, error: j.error || 'Gagal memulai perekaman' });
    }
    if (req.method === 'GET') {
      const id = String((req.query && req.query.id) || ''); if (!/^[a-f0-9]{16}$/.test(id)) throw new Error('ID tidak valid');
      const j = await call(base + '/job/' + id, { method: 'GET' }, key);
      return res.status(200).json({ ok: j.status !== 'error' && j.ok !== false, status: j.status, pos: j.pos || 0, url: j.url ? base + j.url : null, size: j.size || null, error: j.error || (j.ok === false && !j.status ? 'Pekerjaan tidak ditemukan' : null) });
    }
    res.status(405).json({ ok: false, error: 'Metode tidak didukung' });
  } catch (e) {
    res.status(200).json({ ok: false, error: e && e.name === 'AbortError' ? 'Server perekam tidak merespons' : (e && e.message) || 'Gagal' });
  }
};
