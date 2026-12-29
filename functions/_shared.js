// Dipakai bersama oleh fungsi server.
const SB_URL = 'https://uycblvbtncuxbbqxrojm.supabase.co';
const SB_KEY = 'sb_publishable_BpEIuf9fnzZDlpPp3V4tYg_1OH3Xcyf'; // kunci publik, sama dengan di index.html

export async function loggedIn(request) {
  const auth = request.headers.get('authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return false;
  try {
    const r = await fetch(SB_URL + '/auth/v1/user', { headers: { apikey: SB_KEY, authorization: auth } });
    return r.ok;
  } catch { return false; }
}

export function privateIp(ip) {
  ip = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (ip.includes(':')) return /^(::|fc|fd|fe[89ab]|64:ff9b)/.test(ip);
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (!m) return false;
  const [a, b] = m.slice(1).map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function privateHost(h) {
  h = h.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  return privateIp(h);
}

// Cek hasil DNS supaya domain yang mengarah ke alamat internal ikut ditolak.
const seen = new Map();
export async function assertPublicDns(host) {
  host = host.toLowerCase();
  if (host.includes(':') || /^[\d.]+$/.test(host) || (seen.get(host) || 0) > Date.now()) return;
  let ips;
  try {
    const all = await Promise.all(['A', 'AAAA'].map(async type => {
      const r = await fetch('https://cloudflare-dns.com/dns-query?type=' + type + '&name=' + encodeURIComponent(host), { headers: { accept: 'application/dns-json' } });
      if (!r.ok) throw new Error();
      return ((await r.json()).Answer || []).filter(a => a.type === 1 || a.type === 28).map(a => a.data);
    }));
    ips = all.flat();
  } catch { throw new Error('Alamat tidak bisa diperiksa, coba lagi'); }
  if (!ips.length) throw new Error('Domain tidak ditemukan');
  if (ips.some(privateIp)) throw new Error('Alamat tidak diizinkan');
  if (seen.size > 500) seen.clear();
  seen.set(host, Date.now() + 60000);
}
