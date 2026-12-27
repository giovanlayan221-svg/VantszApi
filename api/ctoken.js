// VantszAPI - token sementara untuk server konversi. Kunci RECORD_KEY tidak pernah dikirim ke browser.
const crypto = require('crypto');
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const base = (process.env.RECORD_URL || '').replace(/\/+$/, ''), key = process.env.RECORD_KEY || '';
  if (!base || !key) return res.status(200).json({ ok: false, error: 'Server konversi belum diatur. Isi RECORD_URL dan RECORD_KEY di Vercel.' });
  const exp = Math.floor(Date.now() / 1000) + 600;
  const mac = crypto.createHmac('sha256', key).update('convert:' + exp).digest('hex');
  res.status(200).json({ ok: true, url: base, token: exp + '.' + mac });
};
