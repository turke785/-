// حالة اشتراك كل نشاط تجاري وحدوده
const { db, now, addDays, parse, seedTemplates } = require('./db');
const { PLANS, TRIAL_DAYS, TRIAL_PLAN, GRACE_DAYS } = require('./plans');

const get = id => db.prepare('SELECT * FROM tenants WHERE id=?').get(id);

function create(name) {
  const id = db.prepare('INSERT INTO tenants (name,status,plan,trial_ends_at) VALUES (?,?,?,?)')
    .run(name, 'trialing', TRIAL_PLAN, addDays(null, TRIAL_DAYS)).lastInsertRowid;
  seedTemplates(id);
  return id;
}

// هل الخدمة شغالة لهذا النشاط؟ ولماذا لا؟
function access(t) {
  if (!t) return { active: false, reason: 'missing' };
  const n = new Date();
  if (t.status === 'suspended') return { active: false, reason: 'suspended' };
  if (t.status === 'trialing') {
    const end = parse(t.trial_ends_at);
    return end > n ? { active: true, reason: 'trial', until: t.trial_ends_at } : { active: false, reason: 'trial_ended' };
  }
  const end = parse(t.period_end);
  if (t.status === 'active') {
    if (end && end > n) return { active: true, reason: 'active', until: t.period_end };
    // انتهت المدة وما تجدد بعد: مهلة قصيرة لين يمر التجديد
    if (end && n - end < GRACE_DAYS * 86400000) return { active: true, reason: 'renewing', until: t.period_end };
    return { active: false, reason: 'expired' };
  }
  if (t.status === 'past_due') {
    if (end && n - end < GRACE_DAYS * 86400000) return { active: true, reason: 'past_due', until: addDays(t.period_end, GRACE_DAYS) };
    return { active: false, reason: 'past_due_expired' };
  }
  if (t.status === 'canceled') {
    return end && end > n ? { active: true, reason: 'canceled_until', until: t.period_end } : { active: false, reason: 'canceled' };
  }
  return { active: false, reason: 'unknown' };
}

function limits(t) {
  return PLANS[t.status === 'trialing' ? TRIAL_PLAN : t.plan] || PLANS[TRIAL_PLAN];
}

// تفعيل/تمديد بعد دفعة ناجحة
function activate(tenantId, plan, card) {
  const t = get(tenantId);
  const start = t.status === 'active' && parse(t.period_end) > new Date() && t.plan === plan ? t.period_end : now();
  db.prepare(`UPDATE tenants SET status='active', plan=?, period_end=?, cancel_at_period_end=0, renewal_attempts=0,
    pending_payment_url=NULL ${card?.token ? ', card_token=?, card_brand=?, card_last4=?' : ''} WHERE id=?`)
    .run(...[plan, addDays(start, 30), ...(card?.token ? [card.token, card.brand || null, card.last4 || null] : []), tenantId]);
}

function activeTenantIds() {
  return db.prepare('SELECT * FROM tenants').all().filter(t => access(t).active).map(t => t.id);
}

module.exports = { get, create, access, limits, activate, activeTenantIds };
