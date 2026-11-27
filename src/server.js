require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { db, now } = require('./db');
const auth = require('./auth');
const S = require('./settings');
const events = require('./events');
const inbox = require('./inbox');
const tenants = require('./tenants');
const billing = require('./billing');
const ai = require('./ai');
const { PLANS, TRIAL_DAYS } = require('./plans');
const wa = require('./channels/whatsapp');
const email = require('./channels/email');
const google = require('./channels/google');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ---------- Webhook واتساب (Webhook واحد لكل المشتركين) ----------
app.get('/webhooks/whatsapp', wa.verifyWebhook);
app.post('/webhooks/whatsapp', express.raw({ type: '*/*', limit: '2mb' }), wa.receiveWebhook);

app.use(express.json({ limit: '1mb' }));

// ---------- عام ----------
app.post('/api/login', auth.login);
app.post('/api/signup', auth.signup);
app.post('/api/logout', auth.logout);
app.get('/api/plans', (req, res) => res.json({ plans: Object.values(PLANS), trialDays: TRIAL_DAYS, platformName: S.platform('PLATFORM_NAME') }));

// ---------- رجوع من بوابة الدفع (بعد 3DS) ----------
app.get('/billing/callback', async (req, res) => {
  try {
    const r = await billing.verifyAndApply(String(req.query.id || ''));
    res.redirect('/#billing?' + (r.ok ? 'paid=1' : 'failed=' + encodeURIComponent(r.message || '')));
  } catch (e) {
    res.redirect('/#billing?failed=' + encodeURIComponent(e.message));
  }
});

// ---------- ربط قوقل ----------
app.get('/oauth/google/start', auth.requireUser, auth.requireAdmin, (req, res) => {
  if (!tenants.access(req.tenant).active) return res.redirect('/#billing');
  res.redirect(google.authUrl(req.tid));
});
app.get('/oauth/google/callback', async (req, res) => {
  const tid = google.consumeState(String(req.query.state || ''));
  if (!tid) return res.redirect('/#connect?google=' + encodeURIComponent('انتهت صلاحية طلب الربط، حاول مرة ثانية'));
  if (req.query.error) return res.redirect('/#connect?google=' + encodeURIComponent('تم إلغاء الربط'));
  try {
    await google.handleCallback(tid, String(req.query.code || ''));
    google.pollTenant(tid);
    res.redirect('/#connect?google=ok');
  } catch (e) { res.redirect('/#connect?google=' + encodeURIComponent(e.message)); }
});

// ================= API المشترك =================
const api = express.Router();
api.use((req, res, next) => (req.path.startsWith('/admin/') ? next('router') : next())); // مسارات مدير المنصة لها راوتر خاص
api.use(auth.requireUser);

function meInfo(req) {
  const t = req.tenant, acc = tenants.access(t), lim = tenants.limits(t);
  return {
    id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role,
    tenant: { id: t.id, name: t.name, status: t.status, plan: t.plan, planName: PLANS[t.plan]?.name, trialEndsAt: t.trial_ends_at, periodEnd: t.period_end,
      cancelAtPeriodEnd: !!t.cancel_at_period_end, card: t.card_last4 ? { brand: t.card_brand, last4: t.card_last4 } : null, pendingPaymentUrl: t.pending_payment_url },
    access: acc, limits: lim, aiEnabled: ai.enabledFor(t),
  };
}
api.get('/me', (req, res) => res.json(meInfo(req)));
api.get('/events', events.stream);

const CONV_SELECT = `SELECT c.*, u.name AS assignee_name FROM conversations c LEFT JOIN users u ON u.id=c.assignee_id`;
const shapeConv = c => c && ({ ...c, tags: JSON.parse(c.tags || '[]'), meta: JSON.parse(c.meta || '{}'), unread: !!c.unread, simulated: !!c.simulated, windowOpen: c.channel === 'wa' ? wa.windowOpen(c) : undefined });
const ownConv = (req, id) => db.prepare('SELECT * FROM conversations WHERE id=? AND tenant_id=?').get(id, req.tid);

api.get('/conversations', (req, res) => {
  const where = ['c.tenant_id=?'], args = [req.tid];
  if (['wa', 'mail', 'gmb'].includes(req.query.channel)) { where.push('c.channel=?'); args.push(req.query.channel); }
  const st = req.query.status;
  if (st === 'active') where.push(`c.status!='done'`);
  else if (['open', 'pending', 'done'].includes(st)) { where.push('c.status=?'); args.push(st); }
  if (req.query.mine === '1') { where.push('c.assignee_id=?'); args.push(req.user.id); }
  if (req.query.q) {
    where.push(`(c.name LIKE ? OR c.handle LIKE ? OR c.subject LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.body LIKE ?))`);
    const q = `%${req.query.q}%`; args.push(q, q, q, q);
  }
  res.json(db.prepare(`${CONV_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.last_message_at DESC LIMIT 300`).all(...args).map(shapeConv));
});

api.get('/conversations/:id', (req, res) => {
  const c = db.prepare(`${CONV_SELECT} WHERE c.id=? AND c.tenant_id=?`).get(req.params.id, req.tid);
  if (!c) return res.status(404).json({ error: 'المحادثة غير موجودة' });
  if (c.unread) { db.prepare('UPDATE conversations SET unread=0 WHERE id=?').run(c.id); c.unread = 0; events.emit(req.tid, { type: 'conversation', conversationId: c.id }); }
  const messages = db.prepare(`SELECT m.*, u.name AS author_name FROM messages m LEFT JOIN users u ON u.id=m.author_id WHERE conversation_id=? ORDER BY m.created_at, m.id`).all(c.id).map(m => ({ ...m, meta: JSON.parse(m.meta || '{}') }));
  res.json({ conversation: shapeConv(c), messages });
});

api.patch('/conversations/:id', (req, res) => {
  const c = ownConv(req, req.params.id);
  if (!c) return res.status(404).json({ error: 'المحادثة غير موجودة' });
  const b = req.body || {};
  if (b.status && ['open', 'pending', 'done'].includes(b.status)) db.prepare('UPDATE conversations SET status=? WHERE id=?').run(b.status, c.id);
  if ('assignee_id' in b) {
    const ok = !b.assignee_id || db.prepare('SELECT 1 FROM users WHERE id=? AND tenant_id=?').get(b.assignee_id, req.tid);
    if (ok) db.prepare('UPDATE conversations SET assignee_id=? WHERE id=?').run(b.assignee_id || null, c.id);
  }
  if (Array.isArray(b.tags)) db.prepare('UPDATE conversations SET tags=? WHERE id=?').run(JSON.stringify(b.tags.map(String).slice(0, 10)), c.id);
  events.emit(req.tid, { type: 'conversation', conversationId: c.id });
  res.json(shapeConv(db.prepare(`${CONV_SELECT} WHERE c.id=?`).get(c.id)));
});

const SENDERS = { wa: (c, t) => wa.send(c, t), mail: (c, t, o) => email.send(c, t, o), gmb: (c, t) => google.send(c, t) };

api.post('/conversations/:id/reply', async (req, res) => {
  const c = ownConv(req, req.params.id);
  if (!c) return res.status(404).json({ error: 'المحادثة غير موجودة' });
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: 'اكتب نص الرد' });
  if (req.body.note) { inbox.addOutbound(c, { body: text, authorId: req.user.id, direction: 'note', status: 'sent' }); return res.json({ ok: true }); }
  if (!tenants.access(req.tenant).active) return res.status(402).json({ error: 'اشتراكك منتهي. جدده من صفحة الاشتراك عشان تقدر ترسل', billing: true });
  if (c.channel === 'gmb' && text.length > 4096) return res.status(400).json({ error: 'رد قوقل لازم يكون أقل من 4096 حرف' });
  const msgId = inbox.addOutbound(c, { body: text, authorId: req.user.id, status: 'sending' });
  try {
    const result = c.simulated ? { externalId: 'sim-' + msgId, simulated: true } : await SENDERS[c.channel](c, text, { subject: req.body.subject, cc: req.body.cc });
    inbox.updateMessage(msgId, { status: 'sent', external_id: result.externalId || null, meta: JSON.stringify(result.template ? { template: result.template } : {}) });
    db.prepare(`UPDATE conversations SET status=?, unread=0 WHERE id=?`).run(c.channel === 'gmb' ? 'done' : 'pending', c.id);
    events.emit(req.tid, { type: 'conversation', conversationId: c.id });
    res.json({ ok: true, simulated: !!result.simulated, template: result.template });
  } catch (e) {
    inbox.updateMessage(msgId, { status: 'failed', error: e.message });
    res.status(502).json({ error: e.message });
  }
});

api.post('/conversations/:id/suggest', auth.requireActive, async (req, res) => {
  const c = ownConv(req, req.params.id);
  if (!c) return res.status(404).json({ error: 'المحادثة غير موجودة' });
  try { res.json({ text: await ai.suggest(req.tenant, c) }); } catch (e) { res.status(400).json({ error: e.message }); }
});

api.get('/stats', (req, res) => {
  const t = req.tid;
  const one = (sql, ...a) => db.prepare(sql).get(t, ...a);
  const rating = one(`SELECT AVG(rating) a, COUNT(*) n FROM conversations WHERE tenant_id=? AND channel='gmb' AND rating IS NOT NULL`);
  const frt = one(`SELECT AVG((julianday(o.created_at)-julianday(i.created_at))*1440) m FROM conversations c
    JOIN messages i ON i.id=(SELECT id FROM messages WHERE conversation_id=c.id AND direction='in' ORDER BY id LIMIT 1)
    JOIN messages o ON o.id=(SELECT id FROM messages WHERE conversation_id=c.id AND direction='out' AND id>i.id ORDER BY id LIMIT 1)
    WHERE c.tenant_id=? AND i.created_at > datetime('now','-30 days')`).m;
  res.json({
    open: one(`SELECT COUNT(*) n FROM conversations WHERE tenant_id=? AND status='open'`).n,
    unassigned: one(`SELECT COUNT(*) n FROM conversations WHERE tenant_id=? AND status!='done' AND assignee_id IS NULL`).n,
    avgRating: rating.a, ratingCount: rating.n, firstResponseMin: frt,
    byChannel: Object.fromEntries(db.prepare(`SELECT channel, COUNT(*) n FROM conversations WHERE tenant_id=? AND status!='done' GROUP BY channel`).all(t).map(r => [r.channel, r.n])),
  });
});

// ---------- الردود الجاهزة ----------
api.get('/templates', (req, res) => res.json(db.prepare('SELECT * FROM templates WHERE tenant_id=? ORDER BY channel, id').all(req.tid)));
api.post('/templates', auth.requireAdmin, (req, res) => {
  const { channel, title, body } = req.body || {};
  if (!['wa', 'mail', 'gmb', 'all'].includes(channel) || !title || !body) return res.status(400).json({ error: 'أكمل بيانات الرد الجاهز' });
  res.json({ id: db.prepare('INSERT INTO templates (tenant_id,channel,title,body) VALUES (?,?,?,?)').run(req.tid, channel, String(title).slice(0, 60), String(body)).lastInsertRowid });
});
api.delete('/templates/:id', auth.requireAdmin, (req, res) => { db.prepare('DELETE FROM templates WHERE id=? AND tenant_id=?').run(req.params.id, req.tid); res.json({ ok: true }); });

// ---------- الفريق ----------
api.get('/users', (req, res) => res.json(db.prepare('SELECT id,name,email,role FROM users WHERE tenant_id=? ORDER BY id').all(req.tid)));
api.post('/users', auth.requireAdmin, (req, res) => {
  const { name, email: em, password, role } = req.body || {};
  if (!name || !em || String(password || '').length < 8) return res.status(400).json({ error: 'الاسم والبريد مطلوبة، وكلمة المرور ٨ خانات على الأقل' });
  const count = db.prepare('SELECT COUNT(*) n FROM users WHERE tenant_id=?').get(req.tid).n;
  const max = tenants.limits(req.tenant).users;
  if (count >= max) return res.status(402).json({ error: `باقتك تسمح بـ ${max} مستخدمين. رقّ الباقة لإضافة المزيد`, billing: true });
  try { res.json({ id: auth.createUser({ tenantId: req.tid, name, email: em, password, role: role === 'admin' ? 'admin' : 'agent' }) }); }
  catch { res.status(400).json({ error: 'هذا البريد مسجل مسبقاً' }); }
});
api.delete('/users/:id', auth.requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=? AND tenant_id=?').get(req.params.id, req.tid);
  if (!u) return res.status(404).json({ error: 'المستخدم غير موجود' });
  if (u.id === req.user.id || u.role === 'owner') return res.status(400).json({ error: 'ما تقدر تحذف هذا الحساب' });
  db.prepare('DELETE FROM users WHERE id=?').run(u.id); res.json({ ok: true });
});
api.post('/me/password', (req, res) => {
  const pw = String(req.body?.password || '');
  if (pw.length < 8) return res.status(400).json({ error: 'كلمة المرور ٨ خانات على الأقل' });
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(auth.hash(pw), req.user.id); res.json({ ok: true });
});
api.patch('/tenant', auth.requireOwner, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name) db.prepare('UPDATE tenants SET name=? WHERE id=?').run(name.slice(0, 80), req.tid);
  res.json({ ok: true });
});

// ---------- القنوات ----------
const baseUrl = req => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
api.get('/channels', (req, res) => {
  const admin = auth.isAdmin(req.user), t = req.tid;
  res.json({
    whatsapp: { ...wa.status(t), manual: admin ? S.publicGroup(t, 'whatsapp') : undefined, webhookUrl: baseUrl(req) + '/webhooks/whatsapp', verifyToken: admin ? S.platform('WA_VERIFY_TOKEN') : undefined },
    email: { ...email.status(t), settings: admin ? S.publicGroup(t, 'email') : undefined },
    google: { ...google.status(t), locationLimit: tenants.limits(req.tenant).locations },
    ai: { available: ai.available(), enabled: ai.enabledFor(req.tenant), settings: admin ? S.publicGroup(t, 'ai') : undefined },
  });
});
api.post('/channels/whatsapp/embedded', auth.requireAdmin, auth.requireActive, async (req, res) => {
  try {
    const r = await wa.completeEmbeddedSignup(req.tid, req.body || {});
    res.json({ ok: true, ...r });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
api.put('/channels/whatsapp', auth.requireAdmin, (req, res) => { wa.saveManual(req.tid, req.body || {}); res.json({ ok: true }); });
api.post('/channels/whatsapp/disconnect', auth.requireAdmin, (req, res) => { wa.disconnect(req.tid); res.json({ ok: true }); });
api.put('/channels/email', auth.requireAdmin, (req, res) => {
  S.saveGroup(req.tid, 'email', req.body || {}); email.resetCursor(req.tid);
  setTimeout(() => email.pollTenant(req.tid), 300); res.json({ ok: true });
});
api.put('/channels/ai', auth.requireAdmin, (req, res) => { S.saveGroup(req.tid, 'ai', req.body || {}); res.json({ ok: true }); });
const TESTS = { whatsapp: wa.test, email: email.test, google: google.test };
api.post('/channels/:group/test', auth.requireAdmin, async (req, res) => {
  const t = TESTS[req.params.group];
  if (!t) return res.status(404).json({ error: 'قناة غير معروفة' });
  try { res.json({ ok: true, message: await t(req.tid) }); } catch (e) { res.status(400).json({ error: e.message }); }
});
api.post('/channels/:group/sync', auth.requireActive, async (req, res) => {
  if (req.params.group === 'email') await email.pollTenant(req.tid);
  else if (req.params.group === 'google') await google.pollTenant(req.tid);
  res.json({ ok: true });
});
api.post('/channels/google/disconnect', auth.requireAdmin, (req, res) => { google.disconnect(req.tid); res.json({ ok: true }); });

// ---------- محاكاة رسالة (للتجربة) ----------
api.post('/simulate', auth.requireAdmin, (req, res) => {
  const b = req.body || {}, ch = b.channel;
  if (!['wa', 'mail', 'gmb'].includes(ch) || !b.text) return res.status(400).json({ error: 'اختر القناة واكتب نص الرسالة' });
  const handle = b.handle || (ch === 'wa' ? '+966500000000' : ch === 'mail' ? 'test@example.com' : 'الفرع الرئيسي');
  const conv = inbox.upsertConversation(req.tid, ch, 'sim:' + (ch === 'gmb' ? crypto.randomUUID() : handle), {
    name: b.name || 'عميل تجريبي', handle, simulated: true, subject: ch === 'mail' ? (b.subject || 'رسالة تجريبية') : null,
    rating: ch === 'gmb' ? Math.min(5, Math.max(1, +b.rating || 5)) : null, location: ch === 'gmb' ? handle : null,
  });
  inbox.addInbound(conv, { body: String(b.text), externalId: 'sim-in-' + crypto.randomUUID(), at: now() });
  res.json({ id: conv.id });
});

// ---------- الاشتراك ----------
api.get('/billing', (req, res) => {
  res.json({
    available: billing.available(), plans: Object.values(PLANS), ...meInfo(req),
    payments: db.prepare(`SELECT plan, amount, kind, status, message, created_at FROM payments WHERE tenant_id=? ORDER BY id DESC LIMIT 24`).all(req.tid),
  });
});
api.post('/billing/checkout', auth.requireOwner, (req, res) => {
  try { res.json(billing.checkoutConfig(req.tenant, req.body?.plan)); } catch (e) { res.status(400).json({ error: e.message }); }
});
api.post('/billing/pending', auth.requireOwner, (req, res) => {
  try { billing.recordPending(req.tid, req.body?.id, req.body?.plan); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); }
});
api.post('/billing/cancel', auth.requireOwner, (req, res) => { billing.cancel(req.tid, req.body?.cancel !== false); res.json({ ok: true }); });

app.use('/api', api);

// ================= لوحة مدير المنصة =================
const admin = express.Router();
admin.use(auth.requireSuper);
admin.get('/overview', (req, res) => {
  const rows = db.prepare(`SELECT t.*, (SELECT email FROM users WHERE tenant_id=t.id AND role='owner' LIMIT 1) owner_email,
    (SELECT COUNT(*) FROM users WHERE tenant_id=t.id) users, (SELECT COUNT(*) FROM conversations WHERE tenant_id=t.id) conversations,
    (SELECT value FROM settings WHERE tenant_id=t.id AND key='wa_display_number') wa_number
    FROM tenants t ORDER BY t.id DESC`).all().map(t => ({ ...t, access: tenants.access(t), card_token: undefined }));
  const paying = rows.filter(t => t.status === 'active' && t.access.active);
  res.json({
    tenants: rows,
    totals: { tenants: rows.length, trialing: rows.filter(t => t.status === 'trialing' && t.access.active).length, paying: paying.length,
      mrr: paying.reduce((a, t) => a + (PLANS[t.plan]?.price || 0), 0), pastDue: rows.filter(t => t.status === 'past_due').length },
    platform: { meta: !!(S.platform('META_APP_ID') && S.platform('META_APP_SECRET') && S.platform('META_CONFIG_ID')), google: !!S.platform('GOOGLE_CLIENT_ID'),
      moyasar: billing.available(), ai: ai.available(), publicUrl: process.env.PUBLIC_URL || '' },
    plans: PLANS,
  });
});
admin.post('/tenants/:id', (req, res) => {
  const t = tenants.get(req.params.id);
  if (!t) return res.status(404).json({ error: 'غير موجود' });
  const { action, plan, days } = req.body || {};
  if (action === 'extend') {
    const d = Math.max(1, Math.min(365, +days || 30));
    if (t.status === 'trialing') db.prepare(`UPDATE tenants SET trial_ends_at=datetime(MAX(COALESCE(trial_ends_at, datetime('now')), datetime('now')), ?) WHERE id=?`).run(`+${d} days`, t.id);
    else db.prepare(`UPDATE tenants SET status='active', period_end=datetime(MAX(COALESCE(period_end, datetime('now')), datetime('now')), ?) WHERE id=?`).run(`+${d} days`, t.id);
  } else if (action === 'suspend') db.prepare(`UPDATE tenants SET status='suspended' WHERE id=?`).run(t.id);
  else if (action === 'unsuspend') db.prepare(`UPDATE tenants SET status=CASE WHEN period_end > datetime('now') THEN 'active' ELSE 'trialing' END WHERE id=?`).run(t.id);
  else if (action === 'plan' && PLANS[plan]) db.prepare(`UPDATE tenants SET plan=? WHERE id=?`).run(plan, t.id);
  else return res.status(400).json({ error: 'إجراء غير معروف' });
  res.json({ ok: true });
});
app.use('/api/admin', admin);

// ---------- الواجهة ----------
const pub = path.join(__dirname, '..', 'public');
app.get('/', (req, res, next) => {
  const u = auth.currentUser(req);
  if (!u) return res.redirect('/login.html');
  if (u.role === 'super') return res.redirect('/admin.html');
  next();
});
app.use(express.static(pub, { extensions: ['html'] }));
app.get('/health', (req, res) => res.json({ ok: true }));

setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 3600 * 1000);

auth.ensureSuperAdmin();
const PORT = +process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`${S.platform('PLATFORM_NAME')} يعمل على http://localhost:${PORT}`);
  if (!process.env.PUBLIC_URL) console.log('تنبيه: حدد PUBLIC_URL (رابط HTTPS عام) في .env');
  email.start(); google.start(); billing.start();
});
