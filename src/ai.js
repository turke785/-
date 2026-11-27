// اقتراح رد بالذكاء الاصطناعي: مفتاح واحد للمنصة، ومتاح حسب الباقة
const S = require('./settings');
const tenants = require('./tenants');
const { db } = require('./db');

const CHANNEL = { wa: 'رسالة واتساب', mail: 'رسالة بريد إلكتروني', gmb: 'رد علني على تقييم في قوقل' };
let client = null;

function getClient() {
  if (!S.platform('ANTHROPIC_API_KEY')) return null;
  if (!client) {
    const Anthropic = require('@anthropic-ai/sdk');
    client = new (Anthropic.default || Anthropic)({ apiKey: S.platform('ANTHROPIC_API_KEY') });
  }
  return client;
}

const available = () => !!S.platform('ANTHROPIC_API_KEY');
const enabledFor = tenant => available() && !!tenants.limits(tenant).ai;

async function suggest(tenant, conv) {
  if (!available()) throw new Error('اقتراح الرد غير مفعّل في المنصة');
  if (!tenants.limits(tenant).ai) throw new Error('اقتراح الرد متاح في الباقة الاحترافية وأعلى');
  const msgs = db.prepare(`SELECT direction, body FROM messages WHERE conversation_id=? AND direction!='note' ORDER BY id DESC LIMIT 20`).all(conv.id).reverse();
  const transcript = msgs.map(m => `${m.direction === 'in' ? 'العميل' : 'فريقنا'}: ${m.body}`).join('\n\n');
  const extra = conv.channel === 'gmb' ? `\nتقييم العميل: ${conv.rating} من 5. الفرع: ${conv.location || ''}.` : '';
  const system = `أنت موظف خدمة عملاء في "${tenant.name}". اكتب رداً واحداً جاهزاً للإرسال بلهجة سعودية مهذبة وواضحة، قصير ومباشر.
لا تخترع أسعاراً أو مواعيد أو سياسات غير مذكورة. إذا احتجت معلومة غير متوفرة، اكتب مكانها [ ... ] ليكملها الموظف.
${conv.channel === 'gmb' ? 'الرد سيظهر للعامة: لا تذكر بيانات شخصية أو أرقام طلبات.' : ''}
${conv.channel === 'mail' ? 'اكتب بصيغة بريد رسمية مع تحية وختام.' : ''}
معلومات عن النشاط: ${S.get(tenant.id, 'business_info') || 'لا يوجد'}
أعد نص الرد فقط بدون أي مقدمة أو شرح.`;

  const response = await getClient().beta.messages.create({
    model: process.env.AI_MODEL || 'claude-opus-5-5',
    max_tokens: 4000,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content: `نوع الرد: ${CHANNEL[conv.channel]}${extra}\n\nالمحادثة:\n${transcript}` }],
  });
  if (response.stop_reason === 'refusal') throw new Error('تعذر اقتراح رد لهذه المحادثة');
  return response.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
}

module.exports = { suggest, enabledFor, available };
