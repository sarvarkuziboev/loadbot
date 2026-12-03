// Doimiy saqlash: My Drivers ro'yxati va sozlamalar.
// Vercel'da Upstash Redis (Vercel Marketplace → Upstash → Redis, bepul) ulanganda
// KV_REST_API_URL / KV_REST_API_TOKEN (yoki UPSTASH_REDIS_REST_URL / _TOKEN) avtomatik qo'shiladi.
// Ular bo'lmasa, xotirada saqlanadi (sinov uchun; Vercel'da qayta ishga tushganda yo'qoladi).

const mem = new Map();

function creds() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

const persistent = () => !!creds();

async function redis(cmd) {
  const c = creds();
  const res = await fetch(c.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const data = await res.json().catch(() => ({}));
  if (data.error) throw new Error('Redis xatosi: ' + data.error);
  return data.result;
}

async function get(key) {
  if (!persistent()) return mem.has(key) ? JSON.parse(mem.get(key)) : null;
  const v = await redis(['GET', key]);
  return v ? JSON.parse(v) : null;
}

async function set(key, value) {
  const s = JSON.stringify(value);
  if (!persistent()) { mem.set(key, s); return; }
  await redis(['SET', key, s]);
}

// Har bir Telegram foydalanuvchining o'z sozlamalari
const DEFAULTS = { drivers: [], grossBy: 'delivered', weekStart: 1 };

async function getUser(userId) {
  const v = await get(`user:${userId}`);
  return { ...DEFAULTS, ...(v || {}), drivers: (v && v.drivers) || [] };
}

async function saveUser(userId, data) {
  await set(`user:${userId}`, data);
}

module.exports = { getUser, saveUser, persistent };
