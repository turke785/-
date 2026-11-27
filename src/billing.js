// الاشتراكات عبر Moyasar
// - أول دفعة: نموذج Moyasar في المتصفح مع حفظ البطاقة (save_card)
// - التجديد الشهري: الخادم يخصم من البطاقة المحفوظة (source.type = token) بالمفتاح السري
const S = require('./settings');
const tenants = require('./tenants');
const { PLANS, GRACE_DAYS } = require('./plans');
const { db, now, parse } = require('./db');

const API = () => process.env.MOYASAR_API_BASE || 'https://api.moyasar.com/v1';
const available = () => !!(S.platform('MOYASAR_PUBLISHABLE_KEY') && S.platform('MOYASAR_SECRET_KEY'));
const publicUrl = () => (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const halalas = plan => PLANS[plan].price * 100;

async function moyasar(path, { method = 'GET', body } = {}) {
  const r = await fetch(API() + path, {
    method,
    headers: { Authorization: 'Basic ' + Buffer.from(S.platform('MOYASAR_SECRET_KEY') + ':').toString('base64'), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `خطأ من بوابة الدفع (${r.status})`);
  return d;
}

// بيانات نموذج الدفع للمتصفح (المبلغ يحدده الخادم، مو المتصفح)
function checkoutConfig(tenant, plan) {
  if (!available()) throw new Error('الدفع غير مفعّل في المنصة بعد');
  if (!PLANS[plan]) throw new Error('باقة غير معروفة');
  return {
    amount: halalas(plan), currency: 'SAR', plan,
    description: `اشتراك ${S.platform('PLATFORM_NAME')} - باقة ${PLANS[plan].name} - ${tenant.name}`,
    publishable_api_key: S.platform('MOYASAR_PUBLISHABLE_KEY'),
    callback_url: publicUrl() + '/billing/callback',
    metadata: { tenant_id: String(tenant.id), plan },
  };
}

// يسجل الدفعة قبل تحويل 3DS عشان نعرف لأي نشاط وأي باقة
function recordPending(tenantId, moyasarId, plan) {
  if (!PLANS[plan] || !moyasarId) throw new Error('بيانات الدفعة ناقصة');
  db.prepare(`INSERT INTO payments (tenant_id,moyasar_id,plan,amount,kind,status) VALUES (?,?,?,?,?,?)
    ON CONFLICT(moyasar_id) DO NOTHING`).run(tenantId, String(moyasarId), plan, halalas(plan), 'initial', 'pending');
}

// التحقق من الدفعة من سيرفر Moyasar مباشرة (لا نعتمد على ما يرسله المتصفح)
async function verifyAndApply(moyasarId) {
  const rec = db.prepare('SELECT * FROM payments WHERE moyasar_id=?').get(String(moyasarId));
  if (!rec) throw new Error('دفعة غير معروفة');
  if (rec.status === 'paid') return { ok: true, tenantId: rec.tenant_id, already: true };
  const p = await moyasar('/payments/' + encodeURIComponent(moyasarId));
  const metaTid = +(p.metadata?.tenant_id || rec.tenant_id);
  const valid = p.status === 'paid' && p.amount === rec.amount && p.currency === 'SAR' && metaTid === rec.tenant_id;
  if (!valid) {
    db.prepare(`UPDATE payments SET status='failed', message=? WHERE id=?`).run(p.source?.message || p.status, rec.id);
    return { ok: false, tenantId: rec.tenant_id, message: p.source?.message || 'لم تكتمل عملية الدفع' };
  }
  db.prepare(`UPDATE payments SET status='paid', message=NULL WHERE id=?`).run(rec.id);
  const src = p.source || {};
  tenants.activate(rec.tenant_id, rec.plan, src.token ? { token: src.token, brand: src.company, last4: String(src.number || '').slice(-4) } : null);
  return { ok: true, tenantId: rec.tenant_id };
}

// التجديد التلقائي: يشتغل كل ساعة
async function renewDue() {
  if (!available()) return;
  const due = db.prepare(`SELECT * FROM tenants WHERE status IN ('active','past_due') AND period_end <= ? AND cancel_at_period_end=0 AND card_token IS NOT NULL`).all(now());
  for (const t of due) {
    // محاولة وحدة كل ٢٤ ساعة، وبحد أقصى عدد أيام المهلة
    if (t.last_renewal_attempt && Date.now() - parse(t.last_renewal_attempt) < 23 * 3600 * 1000) continue;
    if (t.renewal_attempts >= GRACE_DAYS) { db.prepare(`UPDATE tenants SET status='past_due' WHERE id=?`).run(t.id); continue; }
    db.prepare(`UPDATE tenants SET renewal_attempts=renewal_attempts+1, last_renewal_attempt=? WHERE id=?`).run(now(), t.id);
    try {
      const p = await moyasar('/payments', {
        method: 'POST',
        body: {
          amount: halalas(t.plan), currency: 'SAR', description: `تجديد اشتراك ${S.platform('PLATFORM_NAME')} - ${t.name}`,
          callback_url: publicUrl() + '/billing/callback', source: { type: 'token', token: t.card_token },
          metadata: { tenant_id: String(t.id), plan: t.plan },
        },
      });
      db.prepare(`INSERT INTO payments (tenant_id,moyasar_id,plan,amount,kind,status) VALUES (?,?,?,?,?,?)`)
        .run(t.id, p.id, t.plan, halalas(t.plan), 'renewal', p.status === 'paid' ? 'paid' : 'pending');
      if (p.status === 'paid') tenants.activate(t.id, t.plan, null);
      else {
        // يحتاج تحقق 3DS من صاحب البطاقة: نعرض له رابط إكمال الدفع
        db.prepare(`UPDATE tenants SET status='past_due', pending_payment_url=? WHERE id=?`).run(p.source?.transaction_url || null, t.id);
      }
    } catch (e) {
      console.error(`[billing:${t.id}] renew`, e.message);
      db.prepare(`UPDATE tenants SET status='past_due' WHERE id=?`).run(t.id);
    }
  }
  // انتهاء فترات الإلغاء
  db.prepare(`UPDATE tenants SET status='canceled' WHERE status='active' AND cancel_at_period_end=1 AND period_end <= ?`).run(now());
}

function cancel(tid, yes = true) { db.prepare('UPDATE tenants SET cancel_at_period_end=? WHERE id=?').run(yes ? 1 : 0, tid); }

function start() { setTimeout(renewDue, 10000); setInterval(renewDue, 60 * 60 * 1000); }

module.exports = { available, checkoutConfig, recordPending, verifyAndApply, renewDue, cancel, start };
