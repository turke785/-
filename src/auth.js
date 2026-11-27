// الدخول والتسجيل والجلسات
const crypto = require('crypto');
const { db } = require('./db');
const tenants = require('./tenants');

const COOKIE = 'mq_session';
const TTL_MS = 1000 * 60 * 60 * 24 * 14;

function hash(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
}
function verify(pw, stored) {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createUser({ tenantId, name, email, password, role = 'agent' }) {
  return db.prepare('INSERT INTO users (tenant_id,name,email,pass_hash,role) VALUES (?,?,?,?,?)')
    .run(tenantId ?? null, name, String(email).trim(), hash(password), role).lastInsertRowid;
}

// مدير المنصة (أنت): يُنشأ من .env
function ensureSuperAdmin() {
  const email = process.env.SUPERADMIN_EMAIL;
  if (!email) {
    if (!db.prepare(`SELECT 1 FROM users WHERE role='super'`).get()) console.log('تنبيه: حدد SUPERADMIN_EMAIL و SUPERADMIN_PASSWORD في .env لإنشاء حساب مدير المنصة');
    return;
  }
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return;
  const password = process.env.SUPERADMIN_PASSWORD || crypto.randomBytes(8).toString('base64url');
  createUser({ tenantId: null, name: 'مدير المنصة', email, password, role: 'super' });
  console.log(`\nحساب مدير المنصة: ${email}  كلمة المرور: ${process.env.SUPERADMIN_PASSWORD ? '(من .env)' : password}\n`);
}

// حماية بسيطة من محاولات التخمين
const attempts = new Map();
function limited(key, max = 10, windowMs = 15 * 60 * 1000) {
  const n = Date.now(), a = (attempts.get(key) || []).filter(t => n - t < windowMs);
  a.push(n); attempts.set(key, a);
  return a.length > max;
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,?)').run(token, userId, Date.now() + TTL_MS);
  const secure = (process.env.PUBLIC_URL || '').startsWith('https') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${TTL_MS / 1000}${secure}`);
}

function login(req, res) {
  if (limited('login:' + req.ip)) return res.status(429).json({ error: 'محاولات كثيرة، حاول بعد ربع ساعة' });
  const { email, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(email || '').trim());
  if (!u || !verify(String(password || ''), u.pass_hash)) return res.status(401).json({ error: 'البريد أو كلمة المرور غير صحيحة' });
  startSession(res, u.id);
  res.json({ ok: true, role: u.role });
}

// تسجيل نشاط تجاري جديد: ينشئ المشترك وحساب المالك ويبدأ الفترة التجريبية
function signup(req, res) {
  if (limited('signup:' + req.ip, 5, 60 * 60 * 1000)) return res.status(429).json({ error: 'محاولات كثيرة، حاول لاحقاً' });
  const { business, name, email, password } = req.body || {};
  if (!business || !name || !email || String(password || '').length < 8) return res.status(400).json({ error: 'أكمل كل الحقول، وكلمة المرور ٨ خانات على الأقل' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email).trim())) return res.status(400).json({ error: 'البريد الإلكتروني غير صحيح' });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(String(email).trim())) return res.status(400).json({ error: 'هذا البريد مسجل مسبقاً، سجّل دخول' });
  const uid = db.transaction(() => {
    const tid = tenants.create(String(business).slice(0, 80));
    return createUser({ tenantId: tid, name: String(name).slice(0, 60), email, password, role: 'owner' });
  })();
  startSession(res, uid);
  res.json({ ok: true });
}

function logout(req, res) {
  const t = parseCookies(req)[COOKIE];
  if (t) db.prepare('DELETE FROM sessions WHERE token=?').run(t);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`);
  res.json({ ok: true });
}

function currentUser(req) {
  const t = parseCookies(req)[COOKIE];
  if (!t) return null;
  const row = db.prepare(`SELECT u.id,u.tenant_id,u.name,u.email,u.role,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?`).get(t);
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}

// يتطلب مستخدم داخل نشاط تجاري (ويرفق req.tenant)
function requireUser(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'سجّل الدخول أولاً' });
  if (u.role === 'super') return res.status(403).json({ error: 'حساب مدير المنصة يستخدم لوحة الإدارة', redirect: '/admin.html' });
  req.user = u; req.tid = u.tenant_id; req.tenant = tenants.get(u.tenant_id);
  next();
}
const isAdmin = u => ['owner', 'admin'].includes(u?.role);
function requireAdmin(req, res, next) { if (!isAdmin(req.user)) return res.status(403).json({ error: 'هذه العملية لمدير الحساب فقط' }); next(); }
function requireOwner(req, res, next) { if (req.user?.role !== 'owner') return res.status(403).json({ error: 'هذه العملية لمالك الحساب فقط' }); next(); }
// يمنع الإرسال والمزامنة إذا الاشتراك منتهي
function requireActive(req, res, next) {
  if (!tenants.access(req.tenant).active) return res.status(402).json({ error: 'اشتراكك منتهي. جدده من صفحة الاشتراك عشان تقدر ترسل', billing: true });
  next();
}
function requireSuper(req, res, next) {
  const u = currentUser(req);
  if (!u || u.role !== 'super') return res.status(u ? 403 : 401).json({ error: 'لمدير المنصة فقط' });
  req.user = u; next();
}

module.exports = { ensureSuperAdmin, login, signup, logout, currentUser, requireUser, requireAdmin, requireOwner, requireActive, requireSuper, createUser, hash, isAdmin };
