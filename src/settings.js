// الإعدادات
// - إعدادات المنصة (مفاتيح Meta و Google و Moyasar و Anthropic): من ملف .env فقط
// - إعدادات كل نشاط تجاري: في جدول settings مع tenant_id
const { db } = require('./db');

const PLATFORM_DEFAULTS = { GRAPH_VERSION: 'v27.0', WA_VERIFY_TOKEN: 'multaqa-verify', PLATFORM_NAME: 'ملتقى' };
const platform = key => process.env[key] || PLATFORM_DEFAULTS[key] || '';

// الحقول اللي يعدلها صاحب النشاط من صفحة القنوات
const FIELDS = {
  whatsapp: {   // للربط اليدوي (متقدم) + القالب
    wa_token: { secret: true }, wa_phone_number_id: {}, wa_app_secret: { secret: true },
    wa_template_name: {}, wa_template_lang: {},
  },
  email: {
    imap_host: {}, imap_port: {}, imap_secure: {}, imap_user: {}, imap_pass: { secret: true },
    smtp_host: {}, smtp_port: {}, smtp_secure: {}, smtp_user: {}, smtp_pass: { secret: true },
    mail_from_name: {}, mail_from_address: {},
  },
  ai: { business_info: {} },
};
const DEFAULTS = { wa_template_lang: 'ar', imap_port: '993', imap_secure: 'true', smtp_port: '465', smtp_secure: 'true' };

function get(tenantId, key) {
  const row = db.prepare('SELECT value FROM settings WHERE tenant_id=? AND key=?').get(tenantId, key);
  if (row && row.value !== null && row.value !== '') return row.value;
  return DEFAULTS[key] ?? '';
}
function set(tenantId, key, value) {
  db.prepare('INSERT INTO settings(tenant_id,key,value) VALUES(?,?,?) ON CONFLICT(tenant_id,key) DO UPDATE SET value=excluded.value')
    .run(tenantId, key, value == null ? '' : String(value));
}
function setMany(tenantId, obj) { for (const [k, v] of Object.entries(obj)) set(tenantId, k, v); }

function publicGroup(tenantId, group) {
  const out = {};
  for (const [k, f] of Object.entries(FIELDS[group])) {
    const v = get(tenantId, k);
    out[k] = f.secret ? (v ? '••••' + v.slice(-4) : '') : v;
  }
  return out;
}
function saveGroup(tenantId, group, data) {
  for (const [k, f] of Object.entries(FIELDS[group] || {})) {
    if (!(k in data)) continue;
    const v = String(data[k] ?? '').trim();
    if (f.secret && v.startsWith('••••')) continue;
    set(tenantId, k, v);
  }
}

// أي نشاط مربوط برقم واتساب معيّن (لتوجيه رسائل الـ Webhook)
function tenantByPhoneId(phoneNumberId) {
  return db.prepare(`SELECT tenant_id FROM settings WHERE key='wa_phone_number_id' AND value=?`).get(String(phoneNumberId))?.tenant_id;
}
function tenantsWith(key) {
  return db.prepare(`SELECT tenant_id FROM settings WHERE key=? AND value IS NOT NULL AND value!=''`).all(key).map(r => r.tenant_id);
}

module.exports = { platform, get, set, setMany, FIELDS, publicGroup, saveGroup, tenantByPhoneId, tenantsWith };
