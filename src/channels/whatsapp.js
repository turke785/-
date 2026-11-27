// واتساب: WhatsApp Business Platform (Cloud API)
// المنصة مسجلة كـ Tech Provider عند Meta، وكل نشاط تجاري يربط رقمه عبر Embedded Signup.
// كل الأرقام تستخدم Webhook واحد: /webhooks/whatsapp، والتوجيه للنشاط الصحيح حسب phone_number_id.
const crypto = require('crypto');
const S = require('../settings');
const inbox = require('../inbox');
const { db } = require('../db');

const GRAPH = () => process.env.WA_API_BASE || 'https://graph.facebook.com';
const V = () => S.platform('GRAPH_VERSION');
const WINDOW_MS = 24 * 60 * 60 * 1000;

function verifyWebhook(req, res) {
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === S.platform('WA_VERIFY_TOKEN')) {
    return res.status(200).send(String(req.query['hub.challenge'] || ''));
  }
  res.sendStatus(403);
}

function sigOk(raw, header, secret) {
  if (!secret) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(header || ''), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function describe(m) {
  switch (m.type) {
    case 'text': return m.text?.body || '';
    case 'image': return '📷 صورة' + (m.image?.caption ? ': ' + m.image.caption : '');
    case 'video': return '🎬 فيديو' + (m.video?.caption ? ': ' + m.video.caption : '');
    case 'audio': return '🎤 رسالة صوتية';
    case 'document': return '📄 ملف: ' + (m.document?.filename || '');
    case 'sticker': return 'ملصق';
    case 'location': return `📍 موقع: ${m.location?.name || ''} (${m.location?.latitude}, ${m.location?.longitude})`;
    case 'button': return m.button?.text || 'ضغط زر';
    case 'interactive': return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || 'رد تفاعلي';
    case 'reaction': return 'تفاعل: ' + (m.reaction?.emoji || '');
    default: return `[رسالة من نوع ${m.type}]`;
  }
}
const RANK = { sending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

function receiveWebhook(req, res) {
  let payload;
  try { payload = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
  const sig = req.get('x-hub-signature-256');
  // التوقيع: بسر تطبيق المنصة، أو بسر التطبيق الخاص للنشاط (في حالة الربط اليدوي)
  const firstPid = payload.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
  const tid0 = firstPid && S.tenantByPhoneId(firstPid);
  const ok = sigOk(req.body, sig, S.platform('META_APP_SECRET')) || (tid0 && sigOk(req.body, sig, S.get(tid0, 'wa_app_secret')));
  if (!ok) return res.sendStatus(401);
  res.sendStatus(200);

  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const v = change.value || {};
      const tid = v.metadata?.phone_number_id && S.tenantByPhoneId(v.metadata.phone_number_id);
      if (!tid) continue;
      const names = Object.fromEntries((v.contacts || []).map(c => [c.wa_id, c.profile?.name]));
      for (const m of v.messages || []) {
        const conv = inbox.upsertConversation(tid, 'wa', m.from, { name: names[m.from] || '+' + m.from, handle: '+' + m.from });
        const at = m.timestamp ? new Date(+m.timestamp * 1000).toISOString().replace('T', ' ').slice(0, 19) : undefined;
        inbox.addInbound(conv, { body: describe(m), externalId: m.id, at, meta: { type: m.type } });
      }
      for (const st of v.statuses || []) {
        const msg = db.prepare(`SELECT m.id, m.status FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.tenant_id=? AND m.external_id=?`).get(tid, st.id);
        if (!msg || (RANK[st.status] ?? -1) <= (RANK[msg.status] ?? -1)) continue;
        const err = st.errors?.[0] ? `${st.errors[0].code}: ${st.errors[0].title || st.errors[0].message}` : null;
        inbox.updateMessage(msg.id, err ? { status: st.status, error: err } : { status: st.status });
      }
    }
  }
}

async function graph(path, { token, body, method = 'POST', query } = {}) {
  const url = `${GRAPH()}/${V()}/${path}${query ? '?' + new URLSearchParams(query) : ''}`;
  const r = await fetch(url, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error?.error_user_msg || d.error?.message || `خطأ من واتساب (${r.status})`);
  return d;
}

// ===== Embedded Signup: إكمال الربط بعد ما يضغط العميل "Finish" =====
async function completeEmbeddedSignup(tid, { code, phone_number_id, waba_id }) {
  const appId = S.platform('META_APP_ID'), secret = S.platform('META_APP_SECRET');
  if (!appId || !secret) throw new Error('المنصة غير مهيأة لربط واتساب (META_APP_ID / META_APP_SECRET)');
  if (!code || !phone_number_id || !waba_id) throw new Error('بيانات الربط ناقصة، أعد المحاولة');
  // 1) تبديل الكود بتوكن النشاط
  const tok = await graph('oauth/access_token', { method: 'GET', query: { client_id: appId, client_secret: secret, code } });
  const token = tok.access_token;
  // 2) اشتراك تطبيق المنصة في Webhooks حساب النشاط
  await graph(`${waba_id}/subscribed_apps`, { token });
  // 3) تسجيل الرقم في Cloud API (رقم PIN للتحقق بخطوتين)
  const pin = String(crypto.randomInt(100000, 999999));
  let registerNote = '';
  try { await graph(`${phone_number_id}/register`, { token, body: { messaging_product: 'whatsapp', pin } }); }
  catch (e) { registerNote = e.message; } // يحصل إذا الرقم مسجل مسبقاً، وغالباً ما يمنع الإرسال
  // 4) بيانات الرقم للعرض
  let info = {};
  try { info = await graph(phone_number_id, { method: 'GET', token, query: { fields: 'display_phone_number,verified_name' } }); } catch {}
  // رقم واحد لنشاط واحد فقط
  db.prepare(`DELETE FROM settings WHERE key='wa_phone_number_id' AND value=? AND tenant_id!=?`).run(String(phone_number_id), tid);
  S.setMany(tid, {
    wa_token: token, wa_phone_number_id: phone_number_id, wa_waba_id: waba_id, wa_pin: registerNote ? '' : pin,
    wa_display_number: info.display_phone_number || '', wa_verified_name: info.verified_name || '',
    wa_mode: 'embedded', wa_app_secret: '',
  });
  return { display: info.display_phone_number, name: info.verified_name, registerNote };
}

// ربط يدوي (متقدم): لمن عنده تطبيق Meta خاص
function saveManual(tid, data) {
  S.saveGroup(tid, 'whatsapp', data);
  const pid = S.get(tid, 'wa_phone_number_id');
  if (pid) db.prepare(`DELETE FROM settings WHERE key='wa_phone_number_id' AND value=? AND tenant_id!=?`).run(pid, tid);
  S.set(tid, 'wa_mode', 'manual');
}

function disconnect(tid) {
  for (const k of ['wa_token', 'wa_phone_number_id', 'wa_waba_id', 'wa_pin', 'wa_display_number', 'wa_verified_name', 'wa_mode', 'wa_app_secret']) S.set(tid, k, '');
}

function windowOpen(conv) {
  if (!conv.last_inbound_at) return false;
  return Date.now() - new Date(conv.last_inbound_at.replace(' ', 'T') + 'Z').getTime() < WINDOW_MS;
}

async function send(conv, text) {
  const tid = conv.tenant_id, token = S.get(tid, 'wa_token'), pid = S.get(tid, 'wa_phone_number_id');
  if (!token || !pid) throw new Error('واتساب غير مربوط. اربطه من صفحة القنوات');
  if (windowOpen(conv)) {
    const d = await graph(`${pid}/messages`, { token, body: { messaging_product: 'whatsapp', recipient_type: 'individual', to: conv.external_id, type: 'text', text: { preview_url: true, body: text } } });
    return { externalId: d.messages?.[0]?.id };
  }
  const name = S.get(tid, 'wa_template_name');
  if (!name) throw new Error('انتهت نافذة الـ٢٤ ساعة. حدد اسم قالب معتمد في إعدادات واتساب');
  const d = await graph(`${pid}/messages`, { token, body: { messaging_product: 'whatsapp', to: conv.external_id, type: 'template', template: { name, language: { code: S.get(tid, 'wa_template_lang') || 'ar' } } } });
  return { externalId: d.messages?.[0]?.id, template: name };
}

async function test(tid) {
  const token = S.get(tid, 'wa_token'), pid = S.get(tid, 'wa_phone_number_id');
  if (!token || !pid) throw new Error('واتساب غير مربوط');
  const d = await graph(pid, { method: 'GET', token, query: { fields: 'display_phone_number,verified_name,quality_rating' } });
  return `متصل: ${d.verified_name || ''} ${d.display_phone_number || ''}`.trim();
}

function status(tid) {
  return {
    connected: !!(S.get(tid, 'wa_token') && S.get(tid, 'wa_phone_number_id')),
    mode: S.get(tid, 'wa_mode'), display: S.get(tid, 'wa_display_number'), name: S.get(tid, 'wa_verified_name'),
    embeddedAvailable: !!(S.platform('META_APP_ID') && S.platform('META_CONFIG_ID')),
    appId: S.platform('META_APP_ID'), configId: S.platform('META_CONFIG_ID'), graphVersion: V(),
  };
}

module.exports = { verifyWebhook, receiveWebhook, completeEmbeddedSignup, saveManual, disconnect, send, test, status, windowOpen };
