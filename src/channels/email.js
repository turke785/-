// البريد لكل نشاط تجاري: IMAP للاستقبال (فحص دوري) و SMTP للإرسال داخل نفس السلسلة
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const S = require('../settings');
const inbox = require('../inbox');
const tenants = require('../tenants');
const { db } = require('../db');

const POLL_MS = (+process.env.EMAIL_POLL_SECONDS || 60) * 1000;
const CONCURRENCY = 5;
const bool = v => String(v).toLowerCase() !== 'false' && v !== '0';
const state = new Map(); // tid -> {lastError,lastCheck,running}
const st = tid => state.get(tid) || state.set(tid, {}).get(tid);

const configured = tid => !!(S.get(tid, 'imap_host') && S.get(tid, 'imap_user') && S.get(tid, 'imap_pass'));
const imapClient = tid => new ImapFlow({
  host: S.get(tid, 'imap_host'), port: +S.get(tid, 'imap_port') || 993, secure: bool(S.get(tid, 'imap_secure')),
  auth: { user: S.get(tid, 'imap_user'), pass: S.get(tid, 'imap_pass') }, logger: false,
});
const transport = tid => nodemailer.createTransport({
  host: S.get(tid, 'smtp_host') || S.get(tid, 'imap_host').replace(/^imap\./, 'smtp.'),
  port: +S.get(tid, 'smtp_port') || 465, secure: bool(S.get(tid, 'smtp_secure')),
  auth: { user: S.get(tid, 'smtp_user') || S.get(tid, 'imap_user'), pass: S.get(tid, 'smtp_pass') || S.get(tid, 'imap_pass') },
});
const ownAddress = tid => (S.get(tid, 'mail_from_address') || S.get(tid, 'smtp_user') || S.get(tid, 'imap_user')).toLowerCase();

function stripQuoted(text) {
  const out = [];
  for (const l of String(text || '').replace(/\r/g, '').split('\n')) {
    if (/^\s*(On .+wrote:|في .+(كتب|كتبت).*:|-{2,}\s*Original Message|From: .+@)/i.test(l)) break;
    if (/^\s*>/.test(l)) continue;
    out.push(l);
  }
  return out.join('\n').trim() || String(text || '').trim();
}

function threadKeyFor(tid, p) {
  const refs = [].concat(p.references || [], p.inReplyTo || []).filter(Boolean);
  for (const r of refs) {
    const m = db.prepare(`SELECT c.external_id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.tenant_id=? AND c.channel='mail' AND m.external_id=?`).get(tid, r);
    if (m) return m.external_id;
    if (inbox.findConversation(tid, 'mail', r)) return r;
  }
  return refs[0] || p.messageId;
}

async function handleRaw(tid, source) {
  const p = await simpleParser(source);
  const from = p.from?.value?.[0];
  if (!from?.address || from.address.toLowerCase() === ownAddress(tid)) return;
  const msgId = p.messageId || `local-${Date.now()}-${Math.random()}`;
  if (inbox.messageExists(tid, msgId)) return;
  const key = threadKeyFor(tid, { ...p, messageId: msgId });
  const subject = (p.subject || '(بدون موضوع)').replace(/^(re|fwd?|رد)\s*:\s*/i, '');
  const conv = inbox.upsertConversation(tid, 'mail', key, { name: from.name || from.address, handle: from.address, subject });
  const text = p.text || (p.html ? String(p.html).replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '');
  const atts = (p.attachments || []).map(a => a.filename).filter(Boolean);
  inbox.addInbound(conv, {
    body: stripQuoted(text) + (atts.length ? `\n\n📎 مرفقات: ${atts.join('، ')}` : ''),
    externalId: msgId, at: (p.date || new Date()).toISOString().replace('T', ' ').slice(0, 19),
    meta: { references: [].concat(p.references || []), subject: p.subject },
  });
}

async function pollTenant(tid) {
  const s = st(tid);
  if (s.running || !configured(tid)) return;
  s.running = true;
  const client = imapClient(tid);
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uidValidity = String(client.mailbox.uidValidity);
      let last = +S.get(tid, 'email_last_uid') || 0;
      if (S.get(tid, 'email_uidvalidity') !== uidValidity) last = 0;
      let range;
      if (!last) range = ((await client.search({ since: new Date(Date.now() - 3 * 86400000) }, { uid: true })) || []).slice(-30);
      else range = `${last + 1}:*`;
      if (range.length !== 0) {
        for await (const msg of client.fetch(range, { uid: true, source: true }, { uid: true })) {
          if (msg.uid <= last) continue;
          try { await handleRaw(tid, msg.source); } catch (e) { console.error(`[email:${tid}] parse`, e.message); }
          last = Math.max(last, msg.uid);
        }
      }
      if (!last) last = (client.mailbox.uidNext || 1) - 1;
      S.setMany(tid, { email_last_uid: last, email_uidvalidity: uidValidity });
    } finally { lock.release(); }
    await client.logout();
    s.lastError = null;
  } catch (e) {
    s.lastError = e.message;
    try { client.close(); } catch {}
  } finally {
    s.running = false; s.lastCheck = new Date().toISOString();
  }
}

async function pollAll() {
  const active = new Set(tenants.activeTenantIds());
  const ids = S.tenantsWith('imap_host').filter(t => active.has(t));
  for (let i = 0; i < ids.length; i += CONCURRENCY) await Promise.all(ids.slice(i, i + CONCURRENCY).map(pollTenant));
}

async function send(conv, text, { subject, cc } = {}) {
  const tid = conv.tenant_id;
  if (!configured(tid)) throw new Error('البريد غير مربوط. اربطه من صفحة القنوات');
  const lastIn = db.prepare(`SELECT external_id, meta FROM messages WHERE conversation_id=? AND direction='in' AND external_id IS NOT NULL ORDER BY id DESC LIMIT 1`).get(conv.id);
  const refs = lastIn ? [...(JSON.parse(lastIn.meta || '{}').references || []), lastIn.external_id] : [];
  const info = await transport(tid).sendMail({
    from: { name: S.get(tid, 'mail_from_name') || '', address: S.get(tid, 'mail_from_address') || S.get(tid, 'smtp_user') || S.get(tid, 'imap_user') },
    to: conv.handle, cc: cc || undefined, subject: subject || 'Re: ' + (conv.subject || ''), text,
    inReplyTo: lastIn?.external_id, references: refs.length ? refs : undefined,
  });
  return { externalId: info.messageId };
}

async function test(tid) {
  if (!configured(tid)) throw new Error('أكمل بيانات IMAP أولاً');
  const c = imapClient(tid);
  await c.connect();
  const s = await c.status('INBOX', { messages: true, unseen: true });
  await c.logout();
  await transport(tid).verify();
  return `IMAP و SMTP متصلين. في الوارد ${s.messages} رسالة (${s.unseen} غير مقروءة)`;
}

function resetCursor(tid) { S.setMany(tid, { email_last_uid: '', email_uidvalidity: '' }); }
function start() { setTimeout(pollAll, 3000); setInterval(pollAll, POLL_MS); }
const status = tid => ({ configured: configured(tid), lastError: st(tid).lastError || null, lastCheck: st(tid).lastCheck || null });

module.exports = { handleRaw, start, pollTenant, send, test, status, resetCursor };
