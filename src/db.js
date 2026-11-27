// قاعدة البيانات: SQLite. كل نشاط تجاري (tenant) بياناته معزولة بعمود tenant_id
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'multaqa.db');

// نسخة سابقة (قبل تعدد المشتركين): نحتفظ بها كنسخة احتياطية ونبدأ قاعدة جديدة
if (fs.existsSync(file)) {
  const old = new Database(file);
  const cols = old.prepare(`PRAGMA table_info(users)`).all().map(c => c.name);
  old.close();
  if (cols.length && !cols.includes('tenant_id')) {
    fs.renameSync(file, path.join(dir, `multaqa-v1-backup-${Date.now()}.db`));
    for (const ext of ['-wal', '-shm']) if (fs.existsSync(file + ext)) fs.unlinkSync(file + ext);
    console.log('تم حفظ قاعدة البيانات القديمة كنسخة احتياطية وإنشاء قاعدة جديدة');
  }
}

const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'trialing',     -- trialing | active | past_due | canceled | suspended
  plan TEXT NOT NULL DEFAULT 'pro',
  trial_ends_at TEXT,
  period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  card_token TEXT,
  card_brand TEXT,
  card_last4 TEXT,
  renewal_attempts INTEGER NOT NULL DEFAULT 0,
  last_renewal_attempt TEXT,
  pending_payment_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,   -- NULL = مدير المنصة
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'agent',          -- super | owner | admin | agent
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  tenant_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  PRIMARY KEY (tenant_id, key)
);
CREATE INDEX IF NOT EXISTS idx_settings_kv ON settings(key, value);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,                       -- wa | mail | gmb
  external_id TEXT NOT NULL,
  name TEXT, handle TEXT, subject TEXT, rating INTEGER, location TEXT,
  status TEXT NOT NULL DEFAULT 'open',         -- open | pending | done
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  unread INTEGER NOT NULL DEFAULT 1,
  tags TEXT NOT NULL DEFAULT '[]',
  simulated INTEGER NOT NULL DEFAULT 0,
  last_inbound_at TEXT,
  last_message_at TEXT NOT NULL DEFAULT (datetime('now')),
  preview TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  UNIQUE(tenant_id, channel, external_id)
);
CREATE INDEX IF NOT EXISTS idx_conv_tenant_last ON conversations(tenant_id, last_message_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,                     -- in | out | note
  body TEXT NOT NULL,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  external_id TEXT,
  status TEXT NOT NULL DEFAULT 'received',
  error TEXT,
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_msg_ext ON messages(external_id);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  moyasar_id TEXT UNIQUE,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL,                     -- بالهللة
  kind TEXT NOT NULL,                          -- initial | renewal
  status TEXT NOT NULL DEFAULT 'pending',      -- pending | paid | failed
  message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

const DEFAULT_TEMPLATES = [
  ['wa', 'ترحيب', 'يا هلا والله! كيف نقدر نخدمك؟'],
  ['wa', 'متابعة طلب', 'تم رفع طلبك للفريق المختص، وراح نرجع لك خلال ساعتين.'],
  ['wa', 'اعتذار', 'نعتذر منك على هالتجربة، وحقك علينا.'],
  ['mail', 'تحية رسمية', 'السلام عليكم ورحمة الله،\n\nشكراً على تواصلكم معنا.\n\n'],
  ['mail', 'ختام', '\n\nمع التحية،\nفريق خدمة العملاء'],
  ['gmb', 'شكر على التقييم', 'شكراً على تقييمك! يسعدنا إن تجربتك كانت حلوة، ننتظرك دايم.'],
  ['gmb', 'اعتذار علني', 'نعتذر لك عن هالتجربة، وملاحظتك وصلت للإدارة. نتمنى تتواصل معنا عشان نعوضك.'],
];
function seedTemplates(tenantId) {
  const ins = db.prepare('INSERT INTO templates (tenant_id,channel,title,body) VALUES (?,?,?,?)');
  DEFAULT_TEMPLATES.forEach(r => ins.run(tenantId, ...r));
}

// الوقت يُخزن بتوقيت UTC بصيغة "YYYY-MM-DD HH:MM:SS"
const iso = d => d.toISOString().replace('T', ' ').slice(0, 19);
const now = () => iso(new Date());
const addDays = (s, days) => { const d = s ? new Date(s.replace(' ', 'T') + 'Z') : new Date(); d.setUTCDate(d.getUTCDate() + days); return iso(d); };
const parse = s => (s ? new Date(s.replace(' ', 'T') + 'Z') : null);

module.exports = { db, now, iso, addDays, parse, seedTemplates };
